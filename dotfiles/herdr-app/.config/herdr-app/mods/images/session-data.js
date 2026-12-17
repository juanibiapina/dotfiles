// Data that pi extensions recorded in the sessions of live terminals, for
// viewer mods on desktop and the phone (docs/herdr.md). pi's herdr extension
// labels a pi terminal with its session file (pi.session) and changes
// pi.data whenever an extension records something; a changed label makes this
// read what is new with `dev pi entries` on the terminal's machine.
//
// pi also labels the terminal pi.unseen.<entry id>=1 for an entry no client
// has opened yet; markSeen removes the label, so opening an entry on any app
// marks it seen on all of them. An entry without the label counts as seen.
//
// It imports nothing from "herdr": each app passes its exec and its
// terminals(). The phone's images mod links this file, and
// scripts/link-dotfiles.bash copies it into notices.

const READER = ["login-exec", "dev", "pi", "entries"];

const unseenLabel = (entryId) => `pi.unseen.${entryId}`;

// Live pi terminals from either app's terminals(): desktop names another
// machine's terminal <machine>/<id>, the phone gives its machine.
export const piTerminals = (all) => all
  .filter((t) => t.state === "live" && t.labels?.["pi.session"])
  .map((t) => ({
    address: t.address,
    machine: t.machine ?? (t.address.includes("/") ? t.address.split("/")[0] : null),
    name: t.name || t.labels.where || t.address,
    labels: t.labels,
  }));

// changed({ machine, file, entries, initial }) runs after a read brings
// entries: initial is true for the first read of a session file, whose
// entries were recorded before this module watched it.
export function createSessionData({ exec, changed = () => {} }) {
  // Per list of kinds: files maps machine and file to a read's state
  // ({ machine, file, kinds, offset, entries, reading, again, read }), labels
  // maps a terminal's address to the { key, data } it had at the last call.
  const watched = new Map();

  // Entries marked seen here: the label change takes about a second to come
  // back through terminals(), and a failed removal deletes the id again.
  const seen = new Set();

  const current = (state) => watched.get(state.kinds.join(" "))?.files.get(state.key) === state;

  function read(state) {
    if (state.reading) {
      state.again = true;
      return;
    }
    state.reading = true;
    const { machine, file, kinds } = state;
    exec(READER[0], [...READER.slice(1), file, `--since=${state.offset}`, ...kinds], { on: machine })
      .then((r) => {
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        const result = JSON.parse(r.stdout);
        const initial = !state.read || Boolean(result.reset);
        state.entries = result.reset ? result.entries : [...state.entries, ...result.entries];
        state.offset = result.offset;
        state.read = true;
        if (result.entries.length || result.reset) changed({ machine, file, entries: result.entries, initial });
      })
      .catch(() => {})
      .finally(() => {
        state.reading = false;
        if (state.again && current(state)) {
          state.again = false;
          read(state);
        }
      });
  }

  return {
    // Sessions with entries of these kinds, the one with the newest entry
    // first, each with its entries newest first, each entry with unseen:
    // [{ terminal, machine, name, entries }].
    sessions(terminals, kinds) {
      const before = watched.get(kinds.join(" ")) ?? { files: new Map(), labels: new Map() };
      const now = { files: new Map(), labels: new Map() };
      watched.set(kinds.join(" "), now);
      const result = [];
      for (const t of terminals) {
        const file = t.labels?.["pi.session"];
        if (!file) continue;
        const key = `${t.machine ?? ""}\n${file}`;
        const data = t.labels["pi.data"] ?? "";
        const last = before.labels.get(t.address);
        let state = now.files.get(key) ?? before.files.get(key);
        const fresh = !state || last?.key !== key;
        if (fresh) state = { machine: t.machine, file, kinds, key, offset: 0, entries: [], reading: false, again: false, read: false };
        now.files.set(key, state);
        if (fresh || last.data !== data) read(state);
        now.labels.set(t.address, { key, data });
        if (state.entries.length) {
          const entries = [...state.entries].reverse()
            .map((e) => ({ ...e, unseen: Boolean(t.labels[unseenLabel(e.id)]) && !seen.has(e.id) }));
          result.push({ terminal: t.address, machine: t.machine, name: t.name, entries });
        }
      }
      const newest = (s) => s.entries[0].timestamp;
      return result.sort((a, b) => (newest(a) < newest(b) ? 1 : newest(a) > newest(b) ? -1 : 0));
    },

    // Removes the entry's unseen label from the session's terminal, a session
    // from sessions(). The entry shows seen at once, and unseen again if the
    // removal fails, so the next call tries again.
    markSeen(session, entryId) {
      if (seen.has(entryId)) return;
      seen.add(entryId);
      const terminal = session.terminal.split("/").pop();
      exec("login-exec", ["hc", "label", terminal, `${unseenLabel(entryId)}=`], { on: session.machine ?? null })
        .then((r) => { if (r.code !== 0) seen.delete(entryId); })
        .catch(() => seen.delete(entryId));
    },
  };
}
