import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readEntries } from "./pi-entries.mjs";

const fixture = join(import.meta.dirname, "fixtures", "session.jsonl");
const folder = mkdtempSync(join(tmpdir(), "pi-entries-"));
let files = 0;

function session(text) {
  const file = join(folder, `${files++}.jsonl`);
  writeFileSync(file, text);
  return file;
}

const ids = (result) => result.entries.map((entry) => entry.id);

test("returns custom entries and tool results with details, from every branch", () => {
  const result = readEntries(fixture);
  assert.equal(result.version, 3);
  assert.equal(result.offset, readFileSync(fixture).length);
  assert.equal(result.reset, undefined);
  assert.deepEqual(ids(result), ["c1", "t1", "c2", "t3", "r1"]);
  assert.deepEqual(result.entries[0], {
    id: "c1",
    parentId: "u1",
    timestamp: "2026-12-15T10:00:02.000Z",
    kind: "custom:show-images",
    data: { title: "Before", images: [] },
  });
  assert.deepEqual(result.entries[1], {
    id: "t1",
    parentId: "a1",
    timestamp: "2026-12-15T10:00:03.000Z",
    kind: "tool:bash",
    data: { exitCode: 0 },
    isError: false,
  });
  assert.equal(result.entries[2].parentId, "a1", "an abandoned branch still counts");
});

test("keeps only the kinds asked for", () => {
  assert.deepEqual(ids(readEntries(fixture, { kinds: ["custom:show-images"] })), ["c1", "c2"]);
  assert.deepEqual(ids(readEntries(fixture, { kinds: ["tool:bash", "custom:retro"] })), ["t1", "t3", "r1"]);
});

test("reads only what came after the offset it returned", () => {
  const text = readFileSync(fixture, "utf8");
  const file = session(text);
  const first = readEntries(file);
  assert.deepEqual(readEntries(file, { since: first.offset }).entries, []);

  appendFileSync(file, `${JSON.stringify({ type: "custom", id: "c9", parentId: "t3", timestamp: "t", customType: "show-images", data: 9 })}\n`);
  const next = readEntries(file, { since: first.offset });
  assert.deepEqual(ids(next), ["c9"]);
  assert.equal(next.reset, undefined);
});

test("leaves a line still being written for the next read", () => {
  const text = readFileSync(fixture, "utf8");
  const line = JSON.stringify({ type: "custom", id: "c9", parentId: "t3", timestamp: "t", customType: "show-images", data: 9 });
  const file = session(text + line.slice(0, 20));
  const first = readEntries(file);
  assert.equal(first.offset, text.length);
  assert.ok(!ids(first).includes("c9"));

  appendFileSync(file, `${line.slice(20)}\n`);
  assert.deepEqual(ids(readEntries(file, { since: first.offset })), ["c9"]);
});

test("reads from the start and says so when the file was rewritten", () => {
  const text = readFileSync(fixture, "utf8");
  const shorter = session(text.split("\n").slice(0, 4).join("\n") + "\n");
  const past = readEntries(shorter, { since: text.length });
  assert.equal(past.reset, true);
  assert.deepEqual(ids(past), ["c1"]);

  const midLine = readEntries(fixture, { since: 10 });
  assert.equal(midLine.reset, true);
  assert.deepEqual(ids(midLine), ["c1", "t1", "c2", "t3", "r1"]);
});

test("skips lines that don't parse", () => {
  const text = readFileSync(fixture, "utf8").replace('{"type":"custom","id":"c2"', '{"type":"custom","id":"c2"},');
  assert.deepEqual(ids(readEntries(session(text))), ["c1", "t1", "t3", "r1"]);
});

test("a session file that doesn't exist yet has no entries", () => {
  assert.deepEqual(readEntries(join(folder, "missing.jsonl")), { offset: 0, version: null, entries: [] });
});

test("a session file that is gone since the last read replaces its entries with none", () => {
  assert.deepEqual(readEntries(join(folder, "missing.jsonl"), { since: 40 }), { offset: 0, version: null, reset: true, entries: [] });
});

test("rejects a session version it doesn't know", () => {
  const file = session(`${JSON.stringify({ type: "session", version: 4, id: "s" })}\n`);
  assert.throws(() => readEntries(file, { since: 100 }), /version 4/);
});
