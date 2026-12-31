import assert from "node:assert/strict";
import { test } from "node:test";
import { placesOf, sectionsOf } from "./rows.js";

const lists = {
  mini: { root: "/home/juan/workspace", projects: ["badlogic/pi-mono", "juanibiapina/dotfiles", "juanibiapina/dotfiles-old", "juanibiapina/pi-gob", "juanibiapina/zero"] },
  hetzner: { root: "/home/juan/workspace", projects: ["juanibiapina/dotfiles"] },
};
const spaces = [
  { id: "a", machine: "mini", name: "zero", folder: "/home/juan/workspace/juanibiapina/zero/apps" },
  { id: "b", machine: "mini", name: "login-fix", folder: "/home/juan/.herdr/worktrees/zero/login-fix" },
  { id: "c", machine: "mini", name: "old", folder: "/home/juan/workspace/juanibiapina/dotfiles-old" },
];
const places = placesOf({ machines: ["mini", "hetzner"], lists, spaces });
const names = (sections) => sections.map((s) => [s.title, s.rows.map((r) => `${r.machine} ${r.name}`)]);

test("a project reuses the space in its folder, and only its own", () => {
  const space = (name) => places.find((p) => p.name === name).space;
  assert.equal(space("zero"), "a");
  assert.equal(space("dotfiles-old"), "c");
  assert.equal(space("dotfiles"), null);
});

test("every place shows once, under the first section it fits", () => {
  const recent = ["hetzner:/home/juan/workspace/juanibiapina/dotfiles", "gone:/x"];
  assert.deepEqual(names(sectionsOf(places, { recent, query: "" })), [
    ["Recent", ["hetzner dotfiles"]],
    ["Open spaces", ["mini dotfiles-old", "mini zero", "mini login-fix"]],
    ["mini", ["mini pi-mono", "mini dotfiles", "mini pi-gob"]],
  ]);
});

test("a query ranks repo names before owners and finds machines", () => {
  const top = (query, recent = []) => names(sectionsOf(places, { recent, query }))[0]?.[1] ?? [];
  assert.deepEqual(top("pi").slice(0, 2).sort(), ["mini pi-gob", "mini pi-mono"]);
  assert.equal(top("hetz dot")[0], "hetzner dotfiles");
  assert.equal(top("dotfiles", ["hetzner:/home/juan/workspace/juanibiapina/dotfiles"])[0], "hetzner dotfiles");
  assert.deepEqual(top("xyzzy"), []);
});
