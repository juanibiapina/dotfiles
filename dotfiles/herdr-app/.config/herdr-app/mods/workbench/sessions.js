import { spaces, agents, terminals, machines, run, shared, setShared } from "herdr";

// Agents marked with "workbench.close-when-done", by terminal address.
export const CLOSE_WHEN_DONE = "juan.close-when-done";

// dev factory pickup labels each coordinator factory.run=<clone>-<n>; its
// workers are its children. The addresses of both (as in mods/notices).
const factorySet = (all = terminals()) => {
  const byAddress = new Map(all.map((k) => [k.address, k]));
  const inFactory = (k) => k && (Boolean(k.labels?.["factory.run"]) || inFactory(byAddress.get(k.parent)));
  return new Set(all.filter(inFactory).map((k) => k.address));
};

// Keeps pi sessions the way Juan's tmux kept sessions, and runs the session
// keys. upkeep() runs on every render of the sidebar.
export class Sessions {
  constructor() {
    // Sessions, most recently focused first, for last and for dev herdr ask,
    // which reads them from shared state. Kept there, they survive a restart.
    this.recent = shared("workbench.recent") ?? [];
    // Each agent's last seen status, to catch the moment a marked one stops working.
    this.statuses = {};
    // The spaces that had a pi agent at the last render.
    this.piSpaces = new Set();
  }

  // The commands bound in the prefix as workbench.<name>.
  command(name) {
    const commands = {
      "last": () => this.selectLast(),
      "attention": () => this.showAttention(),
      "close-when-done": () => this.toggleCloseWhenDone(),
      "close-space": () => this.closeSpace(),
    };
    commands[name]?.();
  }

  upkeep() {
    this.noteFocused();
    this.closeFinished();
    this.closeWithoutPi();
  }

  noteFocused() {
    const focused = agents().find((a) => a.focused)?.address;
    if (!focused || this.recent[0] === focused) return;
    this.recent = [focused, ...this.recent.filter((a) => a !== focused)].slice(0, 20);
    setShared("workbench.recent", this.recent);
  }

  // Go to the session focused before this one, so pressing it again comes
  // back: it alternates between the last two. A gone one is passed over.
  selectLast() {
    const live = new Set(agents().map((a) => a.address));
    const current = agents().find((a) => a.focused)?.address;
    const prev = this.recent.find((a) => a !== current && live.has(a));
    if (prev) run("agent.focus", { terminal: prev });
  }

  // Close the shown space and everything in it without asking, like tmux
  // kill-session, after going to the last session in another space.
  closeSpace() {
    const space = spaces().find((s) => s.active);
    if (!space) return;
    const live = agents().filter((a) => a.space !== space.id);
    const prev = this.recent.find((address) => live.some((a) => a.address === address));
    if (prev) run("agent.focus", { terminal: prev });
    run("space.close", { id: space.id, confirmed: true });
  }

  // An agent waiting on the person: blocked before done, the longest waiting
  // first. Factory ones are skipped, as in the notices dot.
  showAttention() {
    const rank = { blocked: 0, done: 1 };
    const factory = factorySet();
    const next = agents().filter((a) => a.status in rank && !a.focused && !factory.has(a.address))
      .sort((a, b) => rank[a.status] - rank[b.status] || a.seq - b.seq)[0];
    if (next) run("agent.focus", { terminal: next.address });
  }

  toggleCloseWhenDone() {
    const agent = agents().find((a) => a.focused);
    if (!agent) return;
    const marked = shared(CLOSE_WHEN_DONE) ?? [];
    const on = !marked.includes(agent.address);
    setShared(CLOSE_WHEN_DONE, on ? [...marked, agent.address] : marked.filter((a) => a !== agent.address));
  }

  // A marked agent that goes from working to done or idle has finished its
  // turn: kill its terminal, which closes its pane (and its tab if alone).
  closeFinished() {
    const marked = shared(CLOSE_WHEN_DONE) ?? [];
    const live = agents();
    for (const a of live) {
      const was = this.statuses[a.address];
      this.statuses[a.address] = a.status;
      if (was === "working" && (a.status === "done" || a.status === "idle") && marked.includes(a.address)) {
        run("terminal.kill", { terminal: a.address });
      }
    }
    // Forget agents seen before that are gone (not ones still loading).
    const kept = marked.filter((address) => !(address in this.statuses) || live.some((a) => a.address === address));
    if (kept.length !== marked.length) setShared(CLOSE_WHEN_DONE, kept);
  }

  // A space whose last pi agent is gone closes, like a tmux session whose last
  // pi ends. A space never had pi in it stays. While a machine's layout isn't
  // ready its agents are missing, so its spaces keep their last state.
  closeWithoutPi() {
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? null));
    const withPi = new Set(agents().filter((a) => a.app === "pi").map((a) => a.space));
    const next = new Set();
    for (const space of spaces()) {
      if (!ready.has(space.machine ?? null)) {
        if (this.piSpaces.has(space.id)) next.add(space.id);
      } else if (withPi.has(space.id)) {
        next.add(space.id);
      } else if (this.piSpaces.has(space.id)) {
        if (space.active) this.selectLast();
        run("space.close", { id: space.id, confirmed: true });
      }
    }
    this.piSpaces = next;
  }
}
