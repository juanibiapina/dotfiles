import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  fstatSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const PLACEHOLDER = "[secret]";

export const DETECTORS = [
  "Github",
  "Gitlab",
  "OpenAI",
  "Anthropic",
  "OpenRouter",
  "NpmToken",
  "Slack",
  "AWS",
  "PrivateKey",
  "TelegramBotToken",
  "SentryToken",
  "Postgres",
  "URI",
];

export const KEEPASS_SKIP = ["academyboard.parkourone.com#Password"];

const MIN_KEEPASS_LENGTH = 8;
const NEWLINE = 0x0a;

function hash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

function escape(value) {
  return JSON.stringify(value).slice(1, -1);
}

const unique = (values) => [...new Set(values)];
const byLengthDesc = (a, b) => b.length - a.length;

function run(command, args, { input = "", onLine }) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
    let rest = Buffer.alloc(0);
    child.stdout.on("data", (chunk) => {
      const buffer = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      let start = 0;
      for (let end = buffer.indexOf(NEWLINE); end !== -1; end = buffer.indexOf(NEWLINE, start)) {
        onLine(buffer.subarray(start, end));
        start = end + 1;
      }
      rest = Buffer.from(buffer.subarray(start));
    });
    child.on("error", (error) => fail(new Error(`cannot run ${command}: ${error.code}`)));
    child.on("close", (code) => {
      if (rest.length) onLine(rest);
      done(code);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

function findingStatus(finding) {
  if (finding.Verified === true) return "verified";
  if (finding.VerificationError) return "unknown";
  return "unverified";
}

function urlPassword(raw) {
  try {
    const password = new URL(raw).password;
    if (!password) return [];
    let decoded = password;
    try {
      decoded = decodeURIComponent(password);
    } catch {}
    return unique([password, decoded]).map((value) => ({ value, before: ":", after: "@" }));
  } catch {
    return [];
  }
}

function findingValues(finding) {
  const raw = finding.Raw ?? "";
  const rawV2 = finding.RawV2 ?? "";
  const plain = (...values) => values.map((value) => ({ value }));
  switch (finding.DetectorName) {
    case "AWS": {
      const colon = rawV2.indexOf(":");
      if (colon === -1) return plain(raw);
      return plain(raw, rawV2.slice(0, colon), rawV2.slice(colon + 1));
    }
    case "GitHubOauth2":
      return rawV2.startsWith(raw) ? plain(raw, rawV2.slice(raw.length)) : plain(raw);
    case "Postgres":
    case "URI":
      return [...plain(raw), ...urlPassword(raw)];
    default:
      return plain(raw);
  }
}

export async function trufflehogSecrets(root, { detectorList = DETECTORS } = {}) {
  const secrets = [];
  let unparsed = 0;
  const code = await run("trufflehog", ["filesystem", resolve(root), "--json"], {
    onLine: (line) => {
      const text = line.toString("utf8");
      if (!text.trim()) return;
      let finding;
      try {
        finding = JSON.parse(text);
      } catch {
        unparsed++;
        return;
      }
      secrets.push(...findingSecrets(finding, detectorList));
    },
  });
  if (code !== 0) throw new Error(`trufflehog exited with code ${code}`);
  if (unparsed > 0) process.stderr.write(`trufflehog: ignored ${unparsed} lines that are not JSON\n`);
  return secrets;
}

function findingSecrets(finding, detectorList) {
  const detector = String(finding.DetectorName ?? "");
  const status = findingStatus(finding);
  const location = finding.SourceMetadata?.Data?.Filesystem ?? {};
  const base = {
    source: "trufflehog",
    detector,
    status,
    selected: status === "verified" || detectorList.includes(detector),
    file: location.file ? resolve(location.file) : "",
    line: Number(location.line ?? 0),
    finding: hash(String(finding.Raw || finding.RawV2 || "")),
  };
  const values = new Map();
  for (const value of findingValues(finding)) {
    if (typeof value.value === "string" && value.value) values.set(itemKey(value), value);
  }
  if (values.size === 0) return [{ ...base, value: "" }];
  return [...values.values()].map((value) => ({ ...base, ...value }));
}

function unescapeXml(text) {
  return text.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, name) => {
    switch (name) {
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "amp":
        return "&";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default:
        return String.fromCodePoint(
          name[1] === "x" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10),
        );
    }
  });
}

function parseKeepassXml(xml) {
  const entries = [];
  const stack = [];
  const token = /<Entry>|<\/Entry>|<String>([\s\S]*?)<\/String>/g;
  for (const match of xml.matchAll(token)) {
    if (match[0] === "<Entry>") {
      stack.push({ fields: [], history: [] });
    } else if (match[0] === "</Entry>") {
      const entry = stack.pop();
      if (!entry) continue;
      const parent = stack.at(-1);
      if (parent) {
        parent.history.push(...entry.fields, ...entry.history);
      } else {
        const title = entry.fields.find((field) => field.key === "Title")?.value ?? "";
        entries.push({ title, fields: [...entry.fields, ...entry.history] });
      }
    } else if (stack.length > 0) {
      const body = match[1];
      const key = /<Key>([\s\S]*?)<\/Key>/.exec(body);
      const value = /<Value(\s[^>]*)?(?:\/>|>([\s\S]*?)<\/Value>)/.exec(body);
      if (!key || !value) continue;
      stack.at(-1).fields.push({
        key: unescapeXml(key[1]),
        value: unescapeXml(value[2] ?? ""),
        protected: /ProtectInMemory="True"/.test(value[1] ?? ""),
      });
    }
  }
  return entries;
}

export async function keepassSecrets({ db, password, skipEntries = KEEPASS_SKIP }) {
  const lines = [];
  const code = await run("keepassxc-cli", ["export", "-q", "-f", "xml", db], {
    input: `${password}\n`,
    onLine: (line) => lines.push(line.toString("utf8")),
  });
  if (code !== 0) throw new Error(`keepassxc-cli export exited with code ${code}; check KP_DB and the master password`);

  const secrets = [];
  const seen = new Set();
  for (const { title, fields } of parseKeepassXml(lines.join("\n"))) {
    if (skipEntries.includes(title)) continue;
    for (const field of fields) {
      if (field.key !== "Password" && !field.protected) continue;
      if ([...field.value].length < MIN_KEEPASS_LENGTH) continue;
      const entry = `${title}#${field.key}`;
      if (skipEntries.includes(entry)) continue;
      const id = `${entry}\0${field.value}`;
      if (seen.has(id)) continue;
      seen.add(id);
      secrets.push({ value: field.value, source: "keepass", entry });
    }
  }
  return secrets;
}

function itemKey({ value, before = "", after = "" }) {
  return `${before}\0${value}\0${after}`;
}

function makeItem({ value, before = "", after = "" }) {
  const levels = [[before, value, after]];
  for (let level = 1; level <= 3; level++) levels.push(levels[level - 1].map(escape));
  const form = ([b, v, a]) => ({ form: b + v + a, start: b.length, length: v.length });
  const bytes = ([b, v, a]) => ({
    form: Buffer.from(b + v + a),
    start: Buffer.byteLength(b),
    length: Buffer.byteLength(v),
  });
  const distinct = (forms) => [...new Map(forms.map((entry) => [entry.form.toString(), entry])).values()];
  const longestLine = (before + value + after).split(/[\r\n]/).sort(byLengthDesc)[0];
  return {
    value,
    sources: [],
    files: new Set(),
    text: distinct(levels.map(bytes)),
    json: distinct(levels.slice(0, 3).map(form)),
    line: distinct(levels.slice(1).map(bytes)),
    patterns: unique([longestLine, ...levels.slice(1).map((parts) => parts.join(""))]).filter(
      (pattern) => pattern && !pattern.includes("\0"),
    ),
  };
}

function overlaps(pattern, other) {
  if (pattern.includes(other)) return true;
  for (let i = pattern.indexOf(other[0], 1); i !== -1; i = pattern.indexOf(other[0], i + 1)) {
    if (other.startsWith(pattern.slice(i))) return true;
  }
  return false;
}

function partnersOf(item, items) {
  item.partners ??= items.filter(
    (other) => other !== item && item.patterns.some((pattern) => other.patterns.some((p) => overlaps(pattern, p))),
  );
  return item.partners;
}

async function candidateFiles(root, items) {
  const owners = new Map();
  for (const item of items) {
    for (const pattern of item.patterns) {
      if (!owners.has(pattern)) owners.set(pattern, new Set());
      owners.get(pattern).add(item);
    }
  }
  const patterns = [...owners.keys()].sort(byLengthDesc);
  const files = new Map();
  if (patterns.length === 0) return files;

  const args = [
    "--no-config",
    "--fixed-strings",
    "--file",
    "-",
    "--only-matching",
    "--with-filename",
    "--null",
    "--no-line-number",
    "--no-heading",
    "--color",
    "never",
    "--text",
    "--hidden",
    "--no-ignore",
    "--glob",
    "!*.png",
    "--glob",
    "!.syncthing.*",
    "--glob",
    "!.stfolder",
    "--",
    resolve(root),
  ];
  const code = await run("rg", args, {
    input: `${patterns.join("\n")}\n`,
    onLine: (line) => {
      const nul = line.indexOf(0);
      if (nul === -1) return;
      const file = line.subarray(0, nul).toString("utf8");
      const matched = owners.get(line.subarray(nul + 1).toString("utf8"));
      if (!matched) return;
      if (!files.has(file)) files.set(file, new Set());
      for (const item of matched) files.get(file).add(item);
    },
  });
  if (code === 2) process.stderr.write("rg: some files could not be read\n");
  else if (code !== 0 && code !== 1) throw new Error(`rg exited with code ${code}`);
  return files;
}

function replaceSpans(haystack, forms, found) {
  const spans = [];
  for (const { form, start, length, item } of forms) {
    for (let at = haystack.indexOf(form); at !== -1; at = haystack.indexOf(form, at + 1)) {
      spans.push([at + start, at + start + length, item]);
    }
  }
  if (spans.length === 0) return { output: haystack, count: 0 };
  spans.sort((a, b) => a[0] - b[0]);
  const cut = (from, to) => (typeof haystack === "string" ? haystack.slice(from, to) : haystack.subarray(from, to));
  const pieces = [];
  let cursor = 0;
  let count = 0;
  for (let i = 0; i < spans.length; ) {
    let [from, to] = spans[i];
    for (; i < spans.length && spans[i][0] < to; i++) {
      to = Math.max(to, spans[i][1]);
      found.add(spans[i][2]);
    }
    pieces.push(cut(cursor, from), PLACEHOLDER);
    cursor = to;
    count++;
  }
  pieces.push(cut(cursor));
  if (typeof haystack === "string") return { output: pieces.join(""), count };
  return { output: Buffer.concat(pieces.map((piece) => (typeof piece === "string" ? Buffer.from(piece) : piece))), count };
}

function formsOf(items, kind) {
  return items.flatMap((item) => item[kind].map((form) => ({ ...form, item })));
}

function walk(node, forms, result) {
  if (node.type === "image" && typeof node.data === "string") return false;
  let changed = false;
  let thinkingChanged = false;
  for (const key of Object.keys(node)) {
    if (key === "thinkingSignature") continue;
    const value = node[key];
    if (typeof value === "string") {
      const { output: next, count } = replaceSpans(value, forms, result.found);
      result.count += count;
      if (count > 0) {
        node[key] = next;
        changed = true;
        if (key === "thinking") thinkingChanged = true;
      }
    } else if (value && typeof value === "object") {
      changed = walk(value, forms, result) || changed;
    }
  }
  if (thinkingChanged && node.type === "thinking" && !node.redacted && "thinkingSignature" in node) {
    node.thinkingSignature = "";
  }
  return changed;
}

function replaceJsonl(buffer, items, result) {
  const parts = [];
  let start = 0;
  while (start < buffer.length) {
    let end = buffer.indexOf(NEWLINE, start);
    if (end === -1) end = buffer.length;
    const line = buffer.subarray(start, end);
    const present = items.filter((item) => item.line.some(({ form }) => line.indexOf(form) !== -1));
    let output = line;
    if (present.length > 0) {
      let event;
      try {
        event = JSON.parse(line.toString("utf8"));
      } catch {
        event = undefined;
      }
      if (event && typeof event === "object") {
        if (walk(event, formsOf(present, "json"), result)) output = Buffer.from(JSON.stringify(event));
      } else {
        const replaced = replaceSpans(line, formsOf(present, "line"), result.found);
        result.count += replaced.count;
        output = replaced.output;
      }
    }
    parts.push(output);
    if (end < buffer.length) parts.push(buffer.subarray(end, end + 1));
    start = end + 1;
  }
  return Buffer.concat(parts);
}

function readWhole(file) {
  const fd = openSync(file, "r");
  try {
    return { stat: fstatSync(fd), buffer: readFileSync(fd) };
  } finally {
    closeSync(fd);
  }
}

function vanished(error) {
  if (error.code === "ENOENT") return true;
  throw error;
}

function scrubFile(file, items, { apply, quietMs, now, beforeRename }) {
  let read;
  try {
    read = readWhole(file);
  } catch (error) {
    if (vanished(error)) return { file, replacements: 0, outcome: "skipped-raced" };
  }
  const { stat, buffer } = read;
  const result = { found: new Set(), count: 0 };
  let output;
  if (file.endsWith(".jsonl")) {
    output = replaceJsonl(buffer, items, result);
  } else {
    const replaced = replaceSpans(buffer, formsOf(items, "text"), result.found);
    result.count = replaced.count;
    output = replaced.output;
  }
  for (const item of result.found) item.files.add(file);
  const replacements = result.count;
  if (replacements === 0) return { file, replacements, outcome: "unchanged" };
  if (now - stat.mtimeMs < quietMs) return { file, replacements, outcome: "skipped-recent" };
  if (!apply) return { file, replacements, outcome: "changed" };

  const temporary = join(dirname(file), `.syncthing.${basename(file)}.pi-scrub.tmp`);
  writeFileSync(temporary, output, { mode: stat.mode & 0o777 });
  utimesSync(temporary, stat.atimeMs / 1000, (stat.mtimeMs + 1000) / 1000);
  beforeRename?.(file);
  let current;
  try {
    current = statSync(file);
  } catch (error) {
    if (vanished(error)) current = {};
  }
  if (current.size !== stat.size || current.mtimeMs !== stat.mtimeMs) {
    unlinkSync(temporary);
    return { file, replacements, outcome: "skipped-raced" };
  }
  renameSync(temporary, file);
  return { file, replacements, outcome: "changed" };
}

const byLocation = (a, b) =>
  a.detector.localeCompare(b.detector) || a.file.localeCompare(b.file) || a.line - b.line || a.hash.localeCompare(b.hash);

export async function scrubSessions({ root, secrets, apply = false, quietMinutes = 10, now = Date.now(), beforeRename }) {
  const items = new Map();
  for (const secret of secrets) {
    if (!secret.value) continue;
    const key = itemKey(secret);
    if (!items.has(key)) items.set(key, makeItem(secret));
    items.get(key).sources.push(secret);
  }
  const all = [...items.values()];

  const candidates = await candidateFiles(root, all);
  const options = { apply, quietMs: quietMinutes * 60_000, now, beforeRename };
  const files = [...candidates.keys()].sort().map((file) => {
    const found = candidates.get(file);
    const present = new Set([...found, ...[...found].flatMap((item) => partnersOf(item, all))]);
    return scrubFile(file, [...present], options);
  });

  const groups = new Map();
  for (const secret of secrets) {
    if (secret.source !== "trufflehog") continue;
    const key = [secret.detector, secret.status, secret.file, secret.line, secret.finding].join("\0");
    if (!groups.has(key)) {
      groups.set(key, {
        finding: { detector: secret.detector, status: secret.status, file: secret.file, line: secret.line, hash: secret.finding },
        files: new Set(),
        literal: false,
      });
    }
    const group = groups.get(key);
    if (!secret.value) continue;
    const item = items.get(itemKey(secret));
    for (const file of item.files) group.files.add(file);
    if (item.files.has(secret.file)) group.literal = true;
  }
  for (const group of groups.values()) group.finding.files = group.files.size;
  const groupList = [...groups.values()];

  const keepass = new Map();
  for (const item of items.values()) {
    if (item.files.size === 0) continue;
    for (const secret of item.sources) {
      if (secret.source !== "keepass") continue;
      const id = `${secret.entry}\0${hash(item.value)}`;
      keepass.set(id, { entry: secret.entry, hash: hash(item.value), files: item.files.size });
    }
  }

  return {
    files,
    findings: groupList.filter((group) => group.literal).map((group) => group.finding).sort(byLocation),
    notLiteral: groupList.filter((group) => !group.literal).map((group) => group.finding).sort(byLocation),
    keepass: [...keepass.values()].sort((a, b) => b.files - a.files || a.entry.localeCompare(b.entry)),
  };
}
