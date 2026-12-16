import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { keepassSecrets, scrubSessions } from "./pi-scrub.mjs";

const hash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 8);

const TOKEN = "fake-token-0123456789abcdef";
const PASSWORD = 'pa"ss\\wo\nrd-42';
const OUTER = "outer-fake-token-0123456789abcdef-tail";
const HOUR_AGO = Date.now() - 3_600_000;

const tokenSecret = (value, file = "", line = 0) => ({
  value,
  source: "trufflehog",
  detector: "Github",
  status: "verified",
  file,
  line,
  finding: hash(value),
});
const keepassSecret = (value, entry = "Web/Example#Password") => ({ value, source: "keepass", entry });

let roots = 0;
function sessions(files) {
  const root = mkdtempSync(join(tmpdir(), `pi-scrub-${roots++}-`));
  mkdirSync(join(root, "--project--"));
  const paths = {};
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, "--project--", name);
    writeFileSync(path, content);
    utimesSync(path, HOUR_AGO / 1000, HOUR_AGO / 1000);
    paths[name] = path;
  }
  return { root, paths };
}

const jsonl = (...events) => events.map((event) => `${JSON.stringify(event)}\n`).join("");
const header = { type: "session", version: 3, id: "s1", timestamp: "2026-12-16T10:00:00.000Z", cwd: "/tmp" };
const message = (id, role, content, extra = {}) => ({
  type: "message",
  id,
  parentId: null,
  timestamp: "2026-12-16T10:00:01.000Z",
  message: { role, content, ...extra },
});
const lines = (path) => readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));

test("replaces a secret in user, assistant, tool call and tool result content", async () => {
  const { root, paths } = sessions({
    "a.jsonl": jsonl(
      header,
      message("u1", "user", [{ type: "text", text: `use ${TOKEN} please` }]),
      message("a1", "assistant", [
        { type: "text", text: `got ${TOKEN}` },
        { type: "toolCall", id: "t1", name: "bash", arguments: { command: `curl -H 'Authorization: ${TOKEN}'` } },
      ]),
      message("r1", "toolResult", [{ type: "text", text: `echo ${TOKEN}` }], { toolCallId: "t1", toolName: "bash" }),
    ),
  });

  const report = await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true });

  const text = readFileSync(paths["a.jsonl"], "utf8");
  assert.ok(!text.includes(TOKEN));
  const [, user, assistant, result] = lines(paths["a.jsonl"]);
  assert.equal(user.message.content[0].text, "use [secret] please");
  assert.equal(assistant.message.content[0].text, "got [secret]");
  assert.equal(assistant.message.content[1].arguments.command, "curl -H 'Authorization: [secret]'");
  assert.equal(result.message.content[0].text, "echo [secret]");
  assert.deepEqual(report.files, [{ file: paths["a.jsonl"], replacements: 4, outcome: "changed" }]);
});

test("replaces a secret with quotes, backslashes and newlines, also JSON-escaped inside a tool result", async () => {
  const once = JSON.stringify({ password: PASSWORD });
  const twice = JSON.stringify({ body: once });
  const { root, paths } = sessions({
    "a.jsonl": jsonl(
      header,
      message("r1", "toolResult", [{ type: "text", text: `${PASSWORD}\n${once}\n${twice}` }], { toolCallId: "t1" }),
    ),
    "notes.md": `# Notes\n\nThe password is ${PASSWORD} and that is all.\n`,
  });

  await scrubSessions({ root, secrets: [keepassSecret(PASSWORD)], apply: true });

  const [, result] = lines(paths["a.jsonl"]);
  assert.equal(
    result.message.content[0].text,
    `[secret]\n${JSON.stringify({ password: "[secret]" })}\n${JSON.stringify({ body: JSON.stringify({ password: "[secret]" }) })}`,
  );
  assert.equal(readFileSync(paths["notes.md"], "utf8"), "# Notes\n\nThe password is [secret] and that is all.\n");
});

test("replaces a secret that contains another one whole, and reports both as found", async () => {
  const { root, paths } = sessions({
    "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: `${OUTER} and ${TOKEN}` }])),
    "b.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: OUTER }])),
  });
  const secrets = [tokenSecret(TOKEN, paths["b.jsonl"], 2), keepassSecret(OUTER)];

  const report = await scrubSessions({ root, secrets, apply: true });

  assert.equal(lines(paths["a.jsonl"])[1].message.content[0].text, "[secret] and [secret]");
  assert.equal(lines(paths["b.jsonl"])[1].message.content[0].text, "[secret]");
  assert.deepEqual(report.findings, [
    { detector: "Github", status: "verified", file: paths["b.jsonl"], line: 2, hash: hash(TOKEN), files: 2 },
  ]);
  assert.deepEqual(report.notLiteral, []);
});

test("replaces a secret with context only where the context surrounds it", async () => {
  const { root, paths } = sessions({
    "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: "postgres://app:hunter22@db/app and :hunter22 alone" }])),
  });

  await scrubSessions({ root, secrets: [{ ...tokenSecret("hunter22"), before: ":", after: "@" }], apply: true });

  assert.equal(lines(paths["a.jsonl"])[1].message.content[0].text, "postgres://app:[secret]@db/app and :hunter22 alone");
});

test("replaces two secrets that overlap as one, and reports both as found", async () => {
  const first = "alpha-secret-1234";
  const second = "1234-beta-secret";
  const { root, paths } = sessions({
    "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: `x ${first}-beta-secret y` }])),
  });
  const secrets = [tokenSecret(first, paths["a.jsonl"], 2), { ...tokenSecret(second, paths["a.jsonl"], 2), detector: "Slack" }];

  const report = await scrubSessions({ root, secrets, apply: true });

  assert.equal(lines(paths["a.jsonl"])[1].message.content[0].text, "x [secret] y");
  assert.deepEqual(report.findings.map((finding) => finding.detector), ["Github", "Slack"]);
});

test("drops the signature of a changed thinking block and leaves images alone", async () => {
  const image = { type: "image", data: `iVBOR${TOKEN}`, mimeType: "image/png" };
  const { root, paths } = sessions({
    "a.jsonl": jsonl(
      header,
      message("a1", "assistant", [
        { type: "thinking", thinking: `the token is ${TOKEN}`, thinkingSignature: "sig-one" },
        { type: "thinking", thinking: "nothing here", thinkingSignature: "sig-two" },
        { type: "text", text: TOKEN },
      ]),
      message("r1", "toolResult", [image, { type: "text", text: TOKEN }], { toolCallId: "t1" }),
    ),
  });

  await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true });

  const [, assistant, result] = lines(paths["a.jsonl"]);
  assert.deepEqual(assistant.message.content[0], { type: "thinking", thinking: "the token is [secret]", thinkingSignature: "" });
  assert.equal(assistant.message.content[1].thinkingSignature, "sig-two");
  assert.deepEqual(result.message.content[0], image);
});

test("keeps the bytes of lines without a secret, and changes only the secret in the others", async () => {
  const untouched = '{"type":"custom", "id":"c1", "data":{"n":1.50}}';
  const event = message("u1", "user", [{ type: "text", text: `a ${TOKEN} b`, extra: [1, true, null, { k: "v" }] }]);
  const original = `${JSON.stringify(header)}\n${untouched}\n${JSON.stringify(event)}\n${untouched}`;
  const { root, paths } = sessions({ "a.jsonl": original });

  await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true });

  const after = readFileSync(paths["a.jsonl"], "utf8").split("\n");
  const before = original.split("\n");
  assert.equal(after.length, before.length);
  assert.equal(after[0], before[0]);
  assert.equal(after[1], untouched);
  assert.equal(after[3], untouched);
  const expected = structuredClone(event);
  expected.message.content[0].text = "a [secret] b";
  assert.deepEqual(JSON.parse(after[2]), expected);
});

test("a dry run reports the change and writes nothing", async () => {
  const content = jsonl(header, message("u1", "user", [{ type: "text", text: TOKEN }]));
  const { root, paths } = sessions({ "a.jsonl": content });

  const report = await scrubSessions({ root, secrets: [tokenSecret(TOKEN)] });

  assert.deepEqual(report.files, [{ file: paths["a.jsonl"], replacements: 1, outcome: "changed" }]);
  assert.equal(readFileSync(paths["a.jsonl"], "utf8"), content);
  assert.equal(statSync(paths["a.jsonl"]).mtimeMs, HOUR_AGO);
  assert.deepEqual(readdirSync(join(root, "--project--")), ["a.jsonl"]);
});

test("a second run changes nothing", async () => {
  const { root, paths } = sessions({
    "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: `${TOKEN} ${PASSWORD}` }])),
    "b.md": PASSWORD,
  });
  const secrets = [tokenSecret(TOKEN), keepassSecret(PASSWORD)];
  await scrubSessions({ root, secrets, apply: true });
  const after = readFileSync(paths["a.jsonl"]);

  const report = await scrubSessions({ root, secrets, apply: true, now: Date.now() + 3_600_000 });

  assert.deepEqual(report.files, []);
  assert.deepEqual(readFileSync(paths["a.jsonl"]), after);
});

test("skips a file changed inside the quiet window", async () => {
  const content = jsonl(header, message("u1", "user", [{ type: "text", text: TOKEN }]));
  const { root, paths } = sessions({ "a.jsonl": content });
  const recent = Date.now() - 5 * 60_000;
  utimesSync(paths["a.jsonl"], recent / 1000, recent / 1000);

  const report = await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true, quietMinutes: 10 });

  assert.deepEqual(report.files, [{ file: paths["a.jsonl"], replacements: 1, outcome: "skipped-recent" }]);
  assert.equal(readFileSync(paths["a.jsonl"], "utf8"), content);
});

test("skips a file that grows while it is rewritten", async () => {
  const content = jsonl(header, message("u1", "user", [{ type: "text", text: TOKEN }]));
  const appended = jsonl(message("u2", "user", [{ type: "text", text: "more" }]));
  const { root, paths } = sessions({ "a.jsonl": content });

  const report = await scrubSessions({
    root,
    secrets: [tokenSecret(TOKEN)],
    apply: true,
    beforeRename: (file) => appendFileSync(file, appended),
  });

  assert.deepEqual(report.files, [{ file: paths["a.jsonl"], replacements: 1, outcome: "skipped-raced" }]);
  assert.equal(readFileSync(paths["a.jsonl"], "utf8"), content + appended);
  assert.deepEqual(readdirSync(join(root, "--project--")), ["a.jsonl"]);
});

test("skips a file that is deleted while it is rewritten", async () => {
  const { root, paths } = sessions({ "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: TOKEN }])) });

  const report = await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true, beforeRename: unlinkSync });

  assert.deepEqual(report.files, [{ file: paths["a.jsonl"], replacements: 1, outcome: "skipped-raced" }]);
  assert.deepEqual(readdirSync(join(root, "--project--")), []);
});

test("a changed file is one second newer than before", async () => {
  const { root, paths } = sessions({ "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: TOKEN }])) });

  await scrubSessions({ root, secrets: [tokenSecret(TOKEN)], apply: true });

  assert.equal(statSync(paths["a.jsonl"]).mtimeMs, HOUR_AGO + 1000);
});

test("reports findings, values that are not in their file, and KeePass matches by hash", async () => {
  const { root, paths } = sessions({
    "a.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: `${TOKEN} ${PASSWORD}` }])),
    "b.jsonl": jsonl(header, message("u1", "user", [{ type: "text", text: PASSWORD }])),
  });
  const decoded = "decoded-from-base64-value";
  const secrets = [
    tokenSecret(TOKEN, paths["a.jsonl"], 2),
    { ...tokenSecret(decoded, paths["b.jsonl"], 2), detector: "PrivateKey" },
    keepassSecret(PASSWORD, "Example#Password"),
    keepassSecret("never-in-a-transcript", "Other#Password"),
  ];

  const report = await scrubSessions({ root, secrets });

  assert.deepEqual(report.findings, [
    { detector: "Github", status: "verified", file: paths["a.jsonl"], line: 2, hash: hash(TOKEN), files: 1 },
  ]);
  assert.deepEqual(report.notLiteral, [
    { detector: "PrivateKey", status: "verified", file: paths["b.jsonl"], line: 2, hash: hash(decoded), files: 0 },
  ]);
  assert.deepEqual(report.keepass, [{ entry: "Example#Password", hash: hash(PASSWORD), files: 2 }]);
  const text = JSON.stringify(report);
  for (const secret of secrets) assert.ok(!text.includes(JSON.stringify(secret.value).slice(1, -1)));
});

test("reads passwords and protected fields of 8 or more characters from KeePass entries and their history", async () => {
  const xml = `<KeePassFile><Root><Group><Name>Root</Name>
    <Entry><String><Key>Title</Key><Value>Mail &amp; Co</Value></String>
      <String><Key>UserName</Key><Value>someone@example.com</Value></String>
      <String><Key>Password</Key><Value ProtectInMemory="True">new&lt;password</Value></String>
      <String><Key>Recovery</Key><Value ProtectInMemory="True">recovery-code-1</Value></String>
      <String><Key>Pin</Key><Value ProtectInMemory="True">1234</Value></String>
      <History><Entry><String><Key>Title</Key><Value>Mail</Value></String>
        <String><Key>Password</Key><Value ProtectInMemory="True">old-password</Value></String></Entry></History>
    </Entry>
    <Entry><String><Key>Title</Key><Value>Common</Value></String>
      <String><Key>Password</Key><Value ProtectInMemory="True">password1</Value></String></Entry>
    </Group></Root></KeePassFile>`;
  const bin = mkdtempSync(join(tmpdir(), "pi-scrub-bin-"));
  writeFileSync(join(bin, "fixture.xml"), xml);
  writeFileSync(
    join(bin, "keepassxc-cli"),
    `#!/bin/sh\nread -r master\n[ "$master" = "master-pw" ] || exit 1\ncat "${bin}/fixture.xml"\n`,
    { mode: 0o755 },
  );
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    const secrets = await keepassSecrets({ db: "db.kdbx", password: "master-pw", skipEntries: ["Common", "Mail & Co#Recovery"] });
    assert.deepEqual(secrets, [
      { value: "new<password", source: "keepass", entry: "Mail & Co#Password" },
      { value: "old-password", source: "keepass", entry: "Mail & Co#Password" },
    ]);
    await assert.rejects(keepassSecrets({ db: "db.kdbx", password: "wrong" }), /exited with code 1/);
  } finally {
    process.env.PATH = path;
  }
});
