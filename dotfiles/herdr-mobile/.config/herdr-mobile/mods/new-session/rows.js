// Where a session can start, as rows: every ~/workspace project on the connected
// machines, and every open space outside them. Pure, so `node --test` runs it.

import { score } from "./projects.js";

const placeKey = (machine, folder) => `${machine}:${folder}`;
const inside = (folder, dir) => folder === dir || folder.startsWith(dir + "/");

// machines: names, in order. lists: { [machine]: { root, projects } }.
// A project's space is the one in its folder, else one inside it, as
// `dev herdr session` picks it.
export function placesOf({ machines, lists, spaces }) {
  return machines.flatMap((machine) => {
    const here = spaces.filter((s) => s.machine === machine);
    const { root, projects = [] } = lists[machine] ?? {};
    const rows = projects.map((project) => {
      const folder = `${root}/${project}`;
      const open = here.find((s) => s.folder === folder) ?? here.find((s) => inside(s.folder ?? "", folder));
      const [owner, name] = project.split("/");
      return { key: placeKey(machine, folder), machine, folder, owner, name, space: open?.id ?? null };
    });
    const others = here.filter((s) => !rows.some((r) => inside(s.folder ?? "", r.folder)))
      .map((s) => ({ key: s.id, machine, folder: s.folder, owner: null, name: s.name, space: s.id }));
    return [...rows, ...others];
  });
}

// The match on the name alone wins over one spread across the owner, and the
// machine's name counts too ("hetzner dot").
function match(row, query) {
  const path = row.owner ? `${row.owner}/${row.name}` : row.name;
  const scores = [row.name, path, `${row.machine} ${path}`].map((text) => score(text, query)).filter((s) => s !== null);
  return scores.length ? Math.max(...scores) : null;
}

// Unfiltered: the recent places, the open spaces, then each machine's other
// projects. With a query: one list, best match first; ties keep that order.
export function sectionsOf(places, { recent, query }) {
  const byKey = new Map(places.map((p) => [p.key, p]));
  const first = recent.map((key) => byKey.get(key)).filter(Boolean);
  const used = new Set(first.map((p) => p.key));
  const rest = places.filter((p) => !used.has(p.key));
  const open = rest.filter((p) => p.space);
  const closed = rest.filter((p) => !p.space);
  if (query.trim()) {
    const rows = [...first, ...open, ...closed].map((p) => ({ p, s: match(p, query) })).filter((x) => x.s !== null)
      .sort((x, y) => y.s - x.s).map((x) => x.p);
    return rows.length ? [{ title: null, rows }] : [];
  }
  return [
    { title: "Recent", rows: first },
    { title: "Open spaces", rows: open },
    ...[...new Set(closed.map((p) => p.machine))].map((machine) => ({ title: machine, rows: closed.filter((p) => p.machine === machine) })),
  ].filter((s) => s.rows.length);
}

export const remember = (recent, key) => [key, ...recent.filter((k) => k !== key)].slice(0, 5);
