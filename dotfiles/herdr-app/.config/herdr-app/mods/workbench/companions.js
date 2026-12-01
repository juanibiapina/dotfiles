import { agents, terminals, panes, spaces, focused, exec, notify, openOverlay, closeOverlay } from "herdr";
import { currentDir } from "./repos.js";
import { local } from "./lists.js";

// A pi session's nvim, deltoids and shell (dev herdr companion): one of each per
// session, started on first use in the session's current repo, else its
// folder, and ended by herdr-core with the session. One shows at a time, in a
// dialog over the whole window; the sidebar leaves them out.
export const isCompanion = (k) => Boolean(k?.labels?.["juan.companion"]);

const machineOf = (address) => (address?.includes("/") ? address.split("/")[0] : null);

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
  constructor() {
    // The companion shown: { kind, session, overlay }.
    this.open = null;
  }

  // Shows the focused session's companion of this kind, or hides it when it
  // is the one shown.
  toggle(kind) {
    const session = focusedSession();
    if (this.open && this.open.kind === kind && this.open.session === session?.address) return this.hide();
    this.show(kind, session);
  }

  hide() {
    if (this.open) closeOverlay(this.open.overlay);
    this.open = null;
  }

  async show(kind, session = focusedSession()) {
    if (!session) return notify({ title: "No session here", body: `The ${kind} belongs to a pi session: focus one first.`, level: "error" });
    if (this.open?.kind === kind && this.open.session === session.address) return;
    try {
      const address = (await this.find(kind, session)) ?? (await this.start(kind, session));
      this.hide();
      this.open = {
        kind,
        session: session.address,
        overlay: openOverlay({ kind: "dialog", width: 1, height: 1, frame: "none", layout: { type: "block", content: { terminal: address } } }),
      };
    } catch (e) {
      notify({ title: `Can't open ${kind}`, body: String(e.message ?? e), level: "error" });
    }
  }

  find(kind, session) {
    const machine = machineOf(session.address);
    return terminals().find((k) => k.state === "live" && machineOf(k.address) === machine &&
      k.labels?.["juan.companion"] === kind && k.labels?.["juan.session"] === local(session.address))?.address ?? null;
  }

  async start(kind, session) {
    const machine = spaces().find((s) => s.id === session.space)?.machine ?? null;
    const labels = terminals().find((k) => k.address === session.address)?.labels ?? {};
    const cwd = panes().find((p) => p.terminal === session.address)?.cwd ?? null;
    const dir = await currentDir({ labels, cwd, machine }, exec);
    const r = await exec("dev", ["herdr", "companion", kind, local(session.address), ...(dir ? [dir] : [])], { on: machine });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
    const address = r.stdout.trim();
    return machine ? `${machine}/${address}` : address;
  }
}
