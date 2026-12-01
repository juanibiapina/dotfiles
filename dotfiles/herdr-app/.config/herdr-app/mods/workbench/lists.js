import { agents, terminals, spaces } from "herdr";

export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// dev factory pickup labels its terminals herdr.space=factory-<clone>.
export const isFactory = (s) => (s.id.split("/").pop()).startsWith("factory-");
// The notes space on mini, opened with ctrl-space o (mods/notes).
const isNotes = (s) => s.machine === "mini" && s.named && s.name === "notes";
// `dev herdr snooze` labels a snoozed session juan.snooze=<time snoozed>.
export const snoozedSet = () => new Set(terminals().filter((k) => k.labels?.["juan.snooze"]).map((k) => k.address));
const allSnoozed = (s, all, snoozed) => {
  const members = all.filter((a) => a.space === s.id);
  return members.length > 0 && members.every((a) => snoozed.has(a.address));
};
export const byName = (a, b) => (a || "").localeCompare(b || "", undefined, { sensitivity: "base", numeric: true });
// Spaces by machine (this one first, then by machine name), then by name.
// Factory spaces, the notes space and spaces whose agents are all snoozed are
// hidden unless active; factory spaces sort last.
export const sortedSpaces = (snoozed = snoozedSet()) => {
  const all = agents();
  return spaces().filter((s) => s.active || (!isFactory(s) && !isNotes(s) && !allSnoozed(s, all, snoozed))).sort((a, b) =>
    (a.machine !== null) - (b.machine !== null) || byName(a.machine, b.machine) ||
    isFactory(a) - isFactory(b) || byName(a.name, b.name));
};
export const local = (address) => (address?.includes("/") ? address.split("/").pop() : address);
