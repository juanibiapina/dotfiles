import { spaces, agents } from "herdr";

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
export const byName = (a, b) => (a || "").localeCompare(b || "", undefined, { sensitivity: "base", numeric: true });
// Spaces by machine (this one first, then by machine name), then by name.
// Factory spaces are hidden unless active, and the notes space unless active or
// one of its sessions is blocked or done (it shows a dot); factory spaces sort
// last.
export const sortedSpaces = () => {
  const waiting = new Set(agents().filter((a) => a.status === "blocked" || a.status === "done").map((a) => a.space));
  return spaces().filter((s) => s.active || (isNotes(s) ? waiting.has(s.id) : !isFactory(s))).sort((a, b) =>
    (a.machine !== null) - (b.machine !== null) || byName(a.machine, b.machine) ||
    isFactory(a) - isFactory(b) || byName(a.name, b.name));
};
export const local = (address) => (address?.includes("/") ? address.split("/").pop() : address);
