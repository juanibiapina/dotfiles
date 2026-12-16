import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  fstatSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const PLACEHOLDER = "[secret]";

export const DETECTORS = [
  "Github",
  "GitHubOauth2",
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

export const KEEPASS_SKIP = [];

const MIN_KEEPASS_LENGTH = 8;
const NEWLINE = 0x0a;

export function hash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

function escape(value) {
  return JSON.stringify(value).slice(1, -1);
}

const unique = (values) => [...new Set(values)];
const byLengthDesc = (a, b) => b.length - a.length;

function run(command, args, { input } = {}) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
    const chunks = [];
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", (error) => fail(new Error(`cannot run ${command}: ${error.code}`)));
    child.on("close", (code) => done({ code, stdout: Buffer.concat(chunks) }));
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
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
    return [`:${password}@`, `:${decoded}@`];
  } catch {
    return [];
  }
}

function findingValues(finding) {
  const raw = finding.Raw ?? "";
  const rawV2 = finding.RawV2 ?? "";
  switch (finding.DetectorName) {
    case "AWS": {
      const colon = rawV2.indexOf(":");
      if (colon === -1) return [raw];
      return [raw, rawV2.slice(0, colon), rawV2.slice(colon + 1)];
    }
    case "GitHubOauth2":
      return rawV2.startsWith(raw) ? [raw, rawV2.slice(raw.length)] : [raw];
    case "Postgres":
    case "URI":
      return [raw, ...urlPassword(raw)];
    default:
      return [raw];
  }
}

export async function trufflehogSecrets(root, { detectorList = DETECTORS } = {}) {
  const { code, stdout } = await run("trufflehog", ["filesystem", resolve(root), "--json"]);
  if (code !== 0) throw new Error(`trufflehog exited with code ${code}`);

  const secrets = [];
  let unparsed = 0;
  for (const line of stdout.toString("utf8").split("\n")) {
    if (!line.trim()) continue;
    let finding;
    try {
      finding = JSON.parse(line);
    } catch {
      unparsed++;
      continue;
    }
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
    const values = unique(findingValues(finding).filter((value) => typeof value === "string" && value));
    if (values.length === 0) secrets.push({ ...base, value: "" });
    for (const value of values) {
      const inUrl = value !== finding.Raw && value.startsWith(":") && value.endsWith("@");
      secrets.push(inUrl ? { ...base, value, replacement: `:${PLACEHOLDER}@` } : { ...base, value });
    }
  }
  if (unparsed > 0) process.stderr.write(`trufflehog: ignored ${unparsed} lines that are not JSON\n`);
  return secrets;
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

export function parseKeepassXml(xml) {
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
  const { code, stdout } = await run("keepassxc-cli", ["export", "-q", "-f", "xml", db], {
    input: `${password}\n`,
  });
  if (code !== 0) throw new Error(`keepassxc-cli export exited with code ${code}; check KP_DB and PASSWORD`);

  const secrets = [];
  const seen = new Set();
  for (const { title, fields } of parseKeepassXml(stdout.toString("utf8"))) {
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

function makeItem(value, replacement = PLACEHOLDER) {
  const level1 = escape(value);
  const level2 = escape(level1);
  const level3 = escape(level2);
  const longestLine = value.split(/[\r\n]/).sort(byLengthDesc)[0];
  return {
    value,
    replacement,
    replacementBytes: Buffer.from(replacement),
    sources: [],
    files: new Set(),
    text: unique([value, level1, level2, level3]).sort(byLengthDesc).map((form) => Buffer.from(form)),
    json: unique([value, level1, level2]).sort(byLengthDesc),
    line: unique([level1, level2, level3]).sort(byLengthDesc).map((form) => Buffer.from(form)),
    patterns: unique([longestLine, level1, level2, level3]).filter((p) => p && !p.includes("\0")),
  };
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
  const code = await new Promise((done, fail) => {
    const child = spawn("rg", args, { stdio: ["pipe", "pipe", "ignore"] });
    let rest = Buffer.alloc(0);
    const take = (line) => {
      const nul = line.indexOf(0);
      if (nul === -1) return;
      const file = line.subarray(0, nul).toString("utf8");
      const matched = owners.get(line.subarray(nul + 1).toString("utf8"));
      if (!matched) return;
      if (!files.has(file)) files.set(file, new Set());
      for (const item of matched) files.get(file).add(item);
    };
    child.stdout.on("data", (chunk) => {
      let buffer = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      let start = 0;
      let newline = buffer.indexOf(NEWLINE);
      while (newline !== -1) {
        take(buffer.subarray(start, newline));
        start = newline + 1;
        newline = buffer.indexOf(NEWLINE, start);
      }
      rest = Buffer.from(buffer.subarray(start));
    });
    child.on("error", (error) => fail(new Error(`cannot run rg: ${error.code}`)));
    child.on("close", (exit) => {
      if (rest.length) take(rest);
      done(exit);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(`${patterns.join("\n")}\n`);
  });
  if (code === 2) process.stderr.write("rg: some files could not be read\n");
  else if (code !== 0 && code !== 1) throw new Error(`rg exited with code ${code}`);
  return files;
}

function replaceBytes(buffer, needle, replacement) {
  let index = buffer.indexOf(needle);
  if (index === -1) return [buffer, 0];
  const parts = [];
  let start = 0;
  let count = 0;
  while (index !== -1) {
    parts.push(buffer.subarray(start, index), replacement);
    start = index + needle.length;
    count++;
    index = buffer.indexOf(needle, start);
  }
  parts.push(buffer.subarray(start));
  return [Buffer.concat(parts), count];
}

function formsOf(items, kind) {
  return items.flatMap((item) => item[kind].map((form) => ({ form, item }))).sort((a, b) => b.form.length - a.form.length);
}

function replaceText(buffer, items, counts, kind = "text") {
  let output = buffer;
  for (const { form, item } of formsOf(items, kind)) {
    const [next, count] = replaceBytes(output, form, item.replacementBytes);
    if (count) counts.set(item, (counts.get(item) ?? 0) + count);
    output = next;
  }
  return output;
}

function replaceString(text, forms, counts) {
  let output = text;
  for (const { form, item } of forms) {
    if (!output.includes(form)) continue;
    const parts = output.split(form);
    counts.set(item, (counts.get(item) ?? 0) + parts.length - 1);
    output = parts.join(item.replacement);
  }
  return output;
}

function walk(node, forms, counts) {
  let changed = false;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      if (typeof node[i] === "string") {
        const next = replaceString(node[i], forms, counts);
        if (next !== node[i]) {
          node[i] = next;
          changed = true;
        }
      } else if (node[i] && typeof node[i] === "object") {
        changed = walk(node[i], forms, counts) || changed;
      }
    }
    return changed;
  }
  if (node.type === "image" && typeof node.data === "string") return false;
  let thinkingChanged = false;
  for (const key of Object.keys(node)) {
    if (key === "thinkingSignature") continue;
    const value = node[key];
    if (typeof value === "string") {
      const next = replaceString(value, forms, counts);
      if (next !== value) {
        node[key] = next;
        changed = true;
        if (key === "thinking") thinkingChanged = true;
      }
    } else if (value && typeof value === "object") {
      changed = walk(value, forms, counts) || changed;
    }
  }
  if (thinkingChanged && node.type === "thinking" && !node.redacted && "thinkingSignature" in node) {
    node.thinkingSignature = "";
  }
  return changed;
}

function replaceJsonl(buffer, items, counts) {
  const parts = [];
  let start = 0;
  while (start < buffer.length) {
    let end = buffer.indexOf(NEWLINE, start);
    if (end === -1) end = buffer.length;
    const line = buffer.subarray(start, end);
    const present = items.filter((item) => item.line.some((form) => line.indexOf(form) !== -1));
    let output = line;
    if (present.length > 0) {
      let event;
      try {
        event = JSON.parse(line.toString("utf8"));
      } catch {
        event = undefined;
      }
      if (event && typeof event === "object") {
        const lineCounts = new Map();
        if (walk(event, formsOf(present, "json"), lineCounts)) {
          output = Buffer.from(JSON.stringify(event));
          for (const [item, count] of lineCounts) counts.set(item, (counts.get(item) ?? 0) + count);
        }
      } else {
        output = replaceText(line, present, counts, "line");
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
    const stat = fstatSync(fd);
    const buffer = Buffer.alloc(stat.size);
    let read = 0;
    while (read < buffer.length) {
      const n = readSync(fd, buffer, read, buffer.length - read, read);
      if (n === 0) break;
      read += n;
    }
    return { stat, buffer: buffer.subarray(0, read) };
  } finally {
    closeSync(fd);
  }
}

function scrubFile(file, items, { apply, quietMs, now, beforeRename }) {
  const { stat, buffer } = readWhole(file);
  const counts = new Map();
  const output = file.endsWith(".jsonl") ? replaceJsonl(buffer, items, counts) : replaceText(buffer, items, counts);
  let replacements = 0;
  for (const [item, count] of counts) {
    item.files.add(file);
    for (const inner of item.inner) inner.files.add(file);
    replacements += count;
  }
  if (replacements === 0) return { file, replacements, outcome: "unchanged" };
  if (now - stat.mtimeMs < quietMs) return { file, replacements, outcome: "skipped-recent" };
  if (!apply) return { file, replacements, outcome: "changed" };

  const temporary = join(dirname(file), `.syncthing.${basename(file)}.pi-scrub.tmp`);
  writeFileSync(temporary, output, { mode: stat.mode & 0o777 });
  utimesSync(temporary, stat.atimeMs / 1000, (stat.mtimeMs + 1000) / 1000);
  beforeRename?.(file);
  const current = statSync(file);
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
    if (!items.has(secret.value)) items.set(secret.value, makeItem(secret.value, secret.replacement));
    items.get(secret.value).sources.push(secret);
  }

  for (const item of items.values()) {
    item.inner = [...items.values()].filter((other) => other !== item && item.value.includes(other.value));
  }

  const candidates = await candidateFiles(root, [...items.values()]);
  const options = { apply, quietMs: quietMinutes * 60_000, now, beforeRename };
  const files = [...candidates.keys()]
    .sort()
    .map((file) => scrubFile(file, [...candidates.get(file)], options));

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
    const item = items.get(secret.value);
    if (!item) continue;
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
