import { agents, terminals, panes, spaces, focused, exec, run, notify } from "herdr";
import { currentDir } from "./repos.js";
import { local } from "./lists.js";

// A pi session's nvim, deltoids and shell (dev herdr companion): one of each per
// session, started on first use in the session's current repo, else its
// folder, and ended by herdr-core with the session. One shows at a time, in
// place of the session in its pane (terminal.show), with the sidebar beside it;
// hidden ones keep running. The sidebar leaves them out.
export const isCompanion = (k) => Boolean(k?.labels?.["juan.companion"]);

const machineOf = (address) => (address?.includes("/") ? address.split("/")[0] : null);
const paneOf = (address) => panes().find((p) => p.terminal === address) ?? null;
// What the session's pane shows in place of the session, when it is focused.
const shownIn = (session) => {
  const f = focused();
  return f?.pane === session.pane ? f.shown : null;
};

// The focused session: the one a focused companion belongs to, else the
// focused pi agent, else the focused tab's first pi agent.
function focusedSession() {
  const f = focused();
  if (!f) return null;
  const pis = agents().filter((a) => a.app === "pi");
  const own = terminals().find((k) => k.address === f.terminal);
  if (isCompanion(own)) {
    const machine = machineOf(own.address);
    return pis.find((a) => machineOf(a.address) === machine && local(a.address) === own.labels["juan.session"]) ?? null;
  }
  return pis.find((a) => a.address === f.terminal) ?? pis.find((a) => a.tab === f.tab) ?? null;
}

export class Companions {
  // Shows the companion in place of the session in the session's pane, or
  // the session again when that companion is the one shown there.
  async toggle(kind) {
    const session = focusedSession();
    if (!session) return this.noSession(kind);
    const address = await this.find(kind, session);
    if (address && shownIn(session) === address) return run("terminal.show", { pane: session.pane });
    return this.show(kind, session);
  }

  async show(kind, session = focusedSession()) {
    if (!session) return this.noSession(kind);
    try {
      const address = (await this.find(kind, session)) ?? (await this.start(kind, session));
      // A companion kept as its own pane goes back to running without one.
      if (paneOf(address)) run("terminal.park", { terminal: address });
      run("terminal.show", { terminal: address, pane: session.pane });
    } catch (e) {
      notify({ title: `Can't open ${kind}`, body: String(e.message ?? e), level: "error" });
    }
  }

  noSession(kind) {
    notify({ title: "No session here", body: `The ${kind} belongs to a pi session: focus one first.`, level: "error" });
  }

  // The session's running companion of this kind. terminals() still lists
  // one as live for a moment after its program quits, so hc confirms it.
  async find(kind, session) {
    const machine = machineOf(session.address);
    const address = terminals().find((k) => k.state === "live" && machineOf(k.address) === machine &&
      k.labels?.["juan.companion"] === kind && k.labels?.["juan.session"] === local(session.address))?.address;
    if (!address) return null;
    const r = await exec("hc", ["get", address, "--json"]).catch(() => null);
    return r?.code === 0 && JSON.parse(r.stdout).state === "live" ? address : null;
  }

  async start(kind, session) {
    const machine = spaces().find((s) => s.id === session.space)?.machine ?? null;
    const labels = terminals().find((k) => k.address === session.address)?.labels ?? {};
    const cwd = panes().find((p) => p.terminal === session.address)?.cwd ?? null;
    const dir = await currentDir({ labels, cwd, machine }, exec);
    const r = await exec("dev", ["herdr", "companion", kind, local(session.address), ...(dir ? [dir] : [])], { on: machine });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
    const id = r.stdout.trim();
    const address = machine ? `${machine}/${id}` : id;
    // terminal.show ignores a terminal Herdr doesn't list yet.
    for (let i = 0; i < 50 && !terminals().some((k) => k.address === address); i++) await exec("sleep", ["0.1"]);
    return address;
  }
}
