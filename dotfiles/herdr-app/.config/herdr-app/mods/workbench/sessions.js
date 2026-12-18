import { spaces, panes, agents, terminals, machines, run, shared, setShared } from "herdr";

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
// keys. It keeps new tabs last in their space, like tmux windows. upkeep()
// runs on every render of the sidebar.
export class Sessions {
  constructor() {
    // Sessions, most recently focused first, for last and for dev herdr ask,
    // which reads them from shared state. Kept there, they survive a restart.
    this.recent = shared("workbench.recent") ?? [];
    // Each agent's last seen status, to catch the moment a marked one stops working.
    this.statuses = {};
    // Each space's panes at the last render, to catch the moment one closes.
    this.panesBySpace = new Map();
    // Each space's tab ids at the last render, to catch the moment one is made.
    this.tabsBySpace = new Map();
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
    this.moveNewTabsLast();
    this.closeWhenOnlyCompanions();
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

  // Herdr puts a shown new tab after the selected one; move it last, in the
  // order new tabs were made. The nvim and deltoids tabs dev herdr session
  // puts back keep their place. A space seen for the first time records its
  // tabs and moves none; one on a machine whose layout isn't ready keeps its
  // old record.
  moveNewTabsLast() {
    const ready = readyMachines();
    let byTab;
    const panesOf = (tab) => (byTab ??= panesByTab()).get(tab) ?? [];
    const argvOf = lazyArgv();
    const next = new Map();
    for (const space of spaces()) {
      if (!ready.has(space.machine ?? null)) {
        if (this.tabsBySpace.has(space.id)) next.set(space.id, this.tabsBySpace.get(space.id));
        continue;
      }
      const before = this.tabsBySpace.get(space.id);
      next.set(space.id, new Set(space.tabs.map((t) => t.id)));
      if (!before) continue;
      const fresh = space.tabs.filter((t) => !before.has(t.id) && !isCompanion(t.name, panesOf(t.id), argvOf));
      const tail = space.tabs.slice(space.tabs.length - fresh.length);
      if (fresh.every((t, i) => t.id === tail[i].id)) continue;
      for (const t of fresh) run("tab.move", { id: t.id, index: space.tabs.length });
    }
    this.tabsBySpace = next;
  }

  // A space where a pane closes and only its nvim and deltoids tabs are left
  // closes, like a tmux session whose last pi ends. A space not seen at the
  // last render, or on a machine whose layout isn't ready, isn't checked.
  closeWhenOnlyCompanions() {
    const ready = readyMachines();
    const byTab = panesByTab();
    const argvOf = lazyArgv();
    const next = new Map();
    for (const space of spaces()) {
      if (!ready.has(space.machine ?? null)) continue;
      const now = new Set(space.tabs.flatMap((t) => byTab.get(t.id) ?? []).map((p) => p.pane));
      const before = this.panesBySpace.get(space.id);
      const lost = before && [...before].some((p) => !now.has(p));
      if (lost && space.tabs.length > 0 && space.tabs.every((t) => isCompanion(t.name, byTab.get(t.id) ?? [], argvOf))) {
        if (space.active) this.selectLast();
        run("space.close", { id: space.id, confirmed: true });
        continue;
      }
      next.set(space.id, now);
    }
    this.panesBySpace = next;
  }
}

// Names of the machines whose layout is ready (null for this one).
const readyMachines = () => new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? null));

const panesByTab = () => {
  const byTab = new Map();
  for (const p of panes()) {
    if (!byTab.has(p.tab)) byTab.set(p.tab, []);
    byTab.get(p.tab).push(p);
  }
  return byTab;
};

// A terminal's argv by address, read from Herdr on first use.
const lazyArgv = () => {
  let argv;
  return (address) => (argv ??= new Map(terminals().map((t) => [t.address, t.argv ?? []]))).get(address) ?? [];
};

// A project's nvim and deltoids tabs, by tab name and program, as dev herdr
// session recognizes them.
const COMPANIONS = [
  ["nvim", "nvim-server"],
  ["deltoids", "deltoids"],
];

// A tab of one pane that is nvim or deltoids. A split beside it keeps the space.
const isCompanion = (tabName, tabPanes, argvOf) => {
  if (tabPanes.length !== 1) return false;
  const program = argvOf(tabPanes[0].terminal);
  return COMPANIONS.some(([name, bin]) => tabName === name || program.includes(bin));
};
