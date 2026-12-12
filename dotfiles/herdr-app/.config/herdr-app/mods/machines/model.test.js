import { test } from "node:test";
import assert from "node:assert/strict";
import { createMachines, POLLS } from "./model.js";

function fakeCore({ self = "macm1", machines = [], add = {} } = {}) {
  const calls = [];
  const list = machines.map((m) => ({ temporary: false, ...m }));
  const ok = (value) => ({ code: 0, stdout: JSON.stringify(value), stderr: "" });
  const hc = async (args) => {
    calls.push(args.join(" "));
    const [, verb, name] = args;
    if (verb === "ls") return ok({ machines: list });
    if (verb === "rm") {
      list.splice(list.findIndex((m) => m.name === name), 1);
      return ok({});
    }
    if (add[name]) return { code: 1, stdout: JSON.stringify({ error: add[name] }), stderr: "" };
    list.push({ name, target: name, host: name, state: "connecting", temporary: false });
    return ok({});
  };
  const exec = async (cmd) => ({ code: 0, stdout: cmd === "hostname" ? `${self}\n` : "", stderr: "" });
  const connect = (name, state = "connected") => { list.find((m) => m.name === name).state = state; };
  return { hc, exec, calls, connect };
}

test("lists Juan's cores without this Mac, plus machines added by hand, and leaves out temporary ones", async () => {
  const core = fakeCore({ machines: [{ name: "mini", state: "connected" }, { name: "vps", state: "connected" }, { name: "box", temporary: true }] });
  const model = createMachines(core);
  await model.load();
  assert.deepEqual(model.hosts(), ["mb5p", "mini", "hetzner", "vps"]);
  assert.deepEqual(["mb5p", "mini"].map((h) => model.row(h).label), ["off", "on"]);
});

test("turning a machine on runs add, re-reads while it connects, and stops once connected", async () => {
  const core = fakeCore();
  const model = createMachines(core);
  await model.load();
  const done = model.toggle("mb5p");
  assert.equal(model.row("mb5p").label, "connecting…");
  await done;
  assert.ok(core.calls.includes("machine add mb5p --json"));
  assert.equal(model.row("mb5p").label, "connecting");
  assert.ok(model.polling());
  await model.poll();
  assert.ok(model.polling());
  core.connect("mb5p");
  await model.poll();
  assert.equal(model.row("mb5p").label, "on");
  assert.equal(model.polling(), false);
});

test("re-reading a machine that stays connecting stops after the limit", async () => {
  const model = createMachines(fakeCore());
  await model.load();
  await model.toggle("mini");
  for (let i = 0; i < POLLS; i++) await model.poll();
  assert.equal(model.polling(), false);
});

test("turning a machine off runs rm with its name", async () => {
  const core = fakeCore({ machines: [{ name: "m", target: "mini", host: "mini", state: "connected" }] });
  const model = createMachines(core);
  await model.load();
  await model.toggle("mini");
  assert.ok(core.calls.includes("machine rm m --json"));
  assert.equal(model.row("mini").label, "off");
});

test("a host that needs an answer tells Juan which command to run", async () => {
  const model = createMachines(fakeCore({ add: { hetzner: { kind: "host_key", message: "new host key" } } }));
  await model.load();
  await model.toggle("hetzner");
  assert.equal(model.row("hetzner").error, "Needs an answer: run `hc machine add hetzner` in a terminal.");
  assert.equal(model.row("hetzner").label, "off");
});

test("another failure shows its message and hint", async () => {
  const model = createMachines(fakeCore({ add: { mb5p: { kind: "unreachable", message: "can't reach mb5p", hint: "check ssh" } } }));
  await model.load();
  await model.toggle("mb5p");
  assert.equal(model.row("mb5p").error, "can't reach mb5p check ssh");
  assert.equal(model.polling(), false);
});

test("a machine that is not connected shows the core's state and why", async () => {
  const model = createMachines(fakeCore({ machines: [{ name: "mini", state: "needs_login", why: "token expired" }] }));
  await model.load();
  assert.equal(model.row("mini").label, "needs login: token expired");
});
