import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionData } from "./session-data.js";

const KINDS = ["custom:show-images"];
const entry = (id, timestamp = `2026-12-15T10:00:0${id.slice(-1)}.000Z`) => ({ id, parentId: null, timestamp, kind: KINDS[0], data: { id } });

// An exec whose calls wait until the test answers them, as a machine would.
function fakeMachine() {
  const calls = [];
  const exec = (command, args, options) => new Promise((resolve) => {
    calls.push({ command, args, on: options?.on, answer: (result) => resolve({ code: 0, stdout: JSON.stringify(result), stderr: "" }), fail: () => resolve({ code: 1, stdout: "", stderr: "no" }) });
  });
  return { calls, exec };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
const pi = (labels, address = "mini/t1") => ({ address, machine: "mini", name: "session", labels });

test("reads a session's entries on its machine and lists them once they arrive", async () => {
  const machine = fakeMachine();
  const changes = [];
  const data = createSessionData({ exec: machine.exec, changed: (c) => changes.push(c) });
  const terminals = [pi({ "pi.session": "/s.jsonl" })];

  assert.deepEqual(data.sessions(terminals, KINDS), []);
  assert.equal(machine.calls.length, 1);
  assert.deepEqual(machine.calls[0].args, ["dev", "pi", "entries", "/s.jsonl", "--since=0", ...KINDS]);
  assert.equal(machine.calls[0].command, "login-exec");
  assert.equal(machine.calls[0].on, "mini");

  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1"), entry("e2")] });
  await settle();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].initial, true);
  const [session] = data.sessions(terminals, KINDS);
  assert.equal(session.terminal, "mini/t1");
  assert.deepEqual(session.entries.map((e) => e.id), ["e2", "e1"]);
  assert.equal(machine.calls.length, 1, "an unchanged label reads nothing");
});

test("a new pi.data reads only what came after the last offset", async () => {
  const machine = fakeMachine();
  const changes = [];
  const data = createSessionData({ exec: machine.exec, changed: (c) => changes.push(c) });
  data.sessions([pi({ "pi.session": "/s.jsonl" })], KINDS);
  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1")] });
  await settle();

  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS);
  assert.deepEqual(machine.calls[1].args.slice(3, 5), ["/s.jsonl", "--since=100"]);
  machine.calls[1].answer({ offset: 180, version: 3, entries: [entry("e2")] });
  await settle();

  assert.deepEqual(changes[1], { machine: "mini", file: "/s.jsonl", entries: [entry("e2")], initial: false });
  assert.deepEqual(data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS)[0].entries.map((e) => e.id), ["e2", "e1"]);
});

test("a new session file in the terminal is read from the start", async () => {
  const machine = fakeMachine();
  const data = createSessionData({ exec: machine.exec });
  data.sessions([pi({ "pi.session": "/a.jsonl" })], KINDS);
  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1")] });
  await settle();

  data.sessions([pi({ "pi.session": "/b.jsonl" })], KINDS);
  assert.deepEqual(machine.calls[1].args.slice(3, 5), ["/b.jsonl", "--since=0"]);
  machine.calls[1].answer({ offset: 50, version: 3, entries: [entry("e7")] });
  await settle();
  assert.deepEqual(data.sessions([pi({ "pi.session": "/b.jsonl" })], KINDS)[0].entries.map((e) => e.id), ["e7"]);
});

test("a rewritten file replaces the entries read before", async () => {
  const machine = fakeMachine();
  const data = createSessionData({ exec: machine.exec });
  data.sessions([pi({ "pi.session": "/s.jsonl" })], KINDS);
  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1"), entry("e2")] });
  await settle();

  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS);
  machine.calls[1].answer({ offset: 60, version: 3, reset: true, entries: [entry("e1")] });
  await settle();
  assert.deepEqual(data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS)[0].entries.map((e) => e.id), ["e1"]);
});

test("label changes during a read make one more read after it, from its offset", async () => {
  const machine = fakeMachine();
  const data = createSessionData({ exec: machine.exec });
  data.sessions([pi({ "pi.session": "/s.jsonl" })], KINDS);
  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS);
  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-2" })], KINDS);
  assert.equal(machine.calls.length, 1);

  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1")] });
  await settle();
  assert.equal(machine.calls.length, 2);
  assert.equal(machine.calls[1].args[4], "--since=100");
  machine.calls[1].answer({ offset: 140, version: 3, entries: [entry("e2")] });
  await settle();
  assert.equal(machine.calls.length, 2);
  assert.deepEqual(data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-2" })], KINDS)[0].entries.map((e) => e.id), ["e2", "e1"]);
});

test("a failed read keeps the entries and tries again on the next label change", async () => {
  const machine = fakeMachine();
  const data = createSessionData({ exec: machine.exec });
  data.sessions([pi({ "pi.session": "/s.jsonl" })], KINDS);
  machine.calls[0].answer({ offset: 100, version: 3, entries: [entry("e1")] });
  await settle();

  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS);
  machine.calls[1].fail();
  await settle();
  assert.deepEqual(data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-1" })], KINDS)[0].entries.map((e) => e.id), ["e1"]);

  data.sessions([pi({ "pi.session": "/s.jsonl", "pi.data": "1-2" })], KINDS);
  assert.equal(machine.calls[2].args[4], "--since=100");
});

test("lists the session with the newest entry first and leaves out terminals without pi", async () => {
  const machine = fakeMachine();
  const data = createSessionData({ exec: machine.exec });
  const terminals = [pi({ "pi.session": "/a.jsonl" }, "t1"), pi({ "pi.session": "/b.jsonl" }, "t2"), pi({}, "t3")];
  data.sessions(terminals, KINDS);
  assert.equal(machine.calls.length, 2);
  machine.calls[0].answer({ offset: 1, version: 3, entries: [entry("a1", "2026-12-15T10:00:01.000Z")] });
  machine.calls[1].answer({ offset: 1, version: 3, entries: [entry("b1", "2026-12-15T11:00:00.000Z")] });
  await settle();
  assert.deepEqual(data.sessions(terminals, KINDS).map((s) => s.terminal), ["t2", "t1"]);
});
