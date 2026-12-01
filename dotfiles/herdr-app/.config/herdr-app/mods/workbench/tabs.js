import { spaces, agents, terminals, machines, run, exec, notify, openOverlay, shared, setShared } from "herdr";
import { snoozedSet, sortedSpaces, local } from "./lists.js";

// Agents marked with "workbench.close-when-done", by terminal address.
const CLOSE_WHEN_DONE = "juan.close-when-done";

// dev factory pickup labels each coordinator factory.run=<clone>-<n>; its
// workers are its children. The addresses of both (as in mods/notices).
const factorySet = (all = terminals()) => {
  const byAddress = new Map(all.map((k) => [k.address, k]));
  const inFactory = (k) => k && (Boolean(k.labels?.["factory.run"]) || inFactory(byAddress.get(k.parent)));
  return new Set(all.filter(inFactory).map((k) => k.address));
};

// A tab whose agents are all snoozed is hidden: the tab keys skip it.
const hiddenTabs = (snoozed = snoozedSet()) => {
  const byTab = new Map();
  for (const a of agents()) byTab.set(a.tab, [...(byTab.get(a.tab) ?? []), a]);
  return new Set([...byTab].filter(([, list]) => list.every((a) => snoozed.has(a.address))).map(([tab]) => tab));
};
const visibleTabs = (space, hidden = hiddenTabs()) => (space?.tabs ?? []).filter((c) => !hidden.has(c.id));
const activeSpace = () => spaces().find((s) => s.active);

// Herdr starts new terminals in the focused terminal's folder. Start them in
// the space's folder instead, like a tmux session's directory: "tab" makes a
// tab, "right"/"down" split the focused pane. pane.split takes no folder, and
// terminal.open ignores its folder when it splits, so a split runs a shell
// that changes to the folder first.
function openInSpace(place) {
  const space = activeSpace();
  const folder = space?.folder;
  if (place === "tab") run("tab.new", { ...(space ? { space: space.id } : {}), ...(folder ? { folder } : {}) });
  else if (folder) run("pane.split", { direction: place, argv: ["zsh", "-c", 'cd -- "$1" && exec zsh -i', "zsh", folder] });
  else run("pane.split", { direction: place });
}

// Keeps tabs and spaces the way Juan's tmux kept windows and sessions, and
// runs the tab and space keys. upkeep() runs on every render of the sidebar.
export class Tabs {
  constructor() {
    // Each space's tabs, most recently shown first, for going back to the
    // previous tab when the shown one closes.
    this.recent = {};
    // The two most recent spaces, newest first, for last-space.
    this.recentSpaces = [];
    // Tabs of every space, most recently shown first, for last.
    this.recentTabs = [];
    // Each agent's last seen status, to catch the moment a marked one stops working.
    this.statuses = {};
    // Each space's tab ids as last seen, to spot new tabs.
    this.known = {};
    // The spaces that had a pi agent at the last render.
    this.piSpaces = new Set();
    this.hidden = new Set();
  }

  // The commands bound in keys.json and the prefix as workbench.<name>.
  command(name) {
    const commands = {
      "last": () => this.selectLast(),
      "attention": () => this.showAttention(),
      "last-space": () => this.selectLastSpace(),
      "space-next": () => this.stepSpace(1),
      "space-prev": () => this.stepSpace(-1),
      "close-when-done": () => this.toggleCloseWhenDone(),
      "snooze": () => this.snooze(),
      "close-space": () => this.closeSpace(),
      "tab-next": () => this.stepTab(1),
      "tab-prev": () => this.stepTab(-1),
      "new-tab": () => openInSpace("tab"),
      "split-right": () => openInSpace("right"),
      "split-down": () => openInSpace("down"),
    };
    if (/^select-[1-9]$/.test(name)) return this.selectTab(Number(name.slice(7))), true;
    return commands[name] ? (commands[name](), true) : false;
  }

  // sessions: the sidebar's sessions in its order, without snoozed ones.
  upkeep(sessions) {
    const space = activeSpace();
    const hidden = hiddenTabs();
    this.moveNewTabs();
    this.noteActive(space, hidden);
    this.noteActiveSpace(space);
    this.noteActiveTab(space);
    this.closeFinished();
    this.closeWithoutPi();
    this.leaveSnoozedTab(space, hidden, sessions);
  }

  // Herdr puts a new tab beside the shown one; move every new tab (a shell, pi,
  // an adopted terminal) after the last tab instead, as tmux does. A space seen
  // for the first time only records its tabs.
  moveNewTabs() {
    const next = {};
    for (const space of spaces()) {
      const known = this.known[space.id];
      next[space.id] = new Set(space.tabs.map((c) => c.id));
      if (!known) continue;
      for (const tab of space.tabs) {
        if (!known.has(tab.id) && tab.index !== space.tabs.length) run("tab.move", { id: tab.id, index: space.tabs.length });
      }
    }
    this.known = next;
  }

  noteActive(space, hidden) {
    if (!space) return;
    const ids = new Set(space.tabs.map((c) => c.id));
    const active = space.tabs.find((c) => c.active)?.id;
    const was = this.recent[space.id] ?? [];
    const left = was.filter((id) => ids.has(id));
    const sameSpace = this.lastSpace === space.id;
    this.lastSpace = space.id;
    // Until our select lands, Herdr's own pick isn't a visit.
    if (this.closing) {
      if (active !== this.closing.id && Date.now() < this.closing.until) return;
      this.closing = null;
    }
    // The shown tab closed: Herdr picked a neighbour, go to the most recent visible one instead.
    const back = left.find((id) => !hidden.has(id));
    if (sameSpace && was[0] && !ids.has(was[0]) && back && back !== active) {
      this.recent[space.id] = left;
      this.closing = { id: back, until: Date.now() + 1000 };
      run("tab.select", { id: back });
      return;
    }
    this.recent[space.id] = active ? [active, ...left.filter((id) => id !== active)] : left;
  }

  noteActiveTab(space) {
    const active = space?.tabs.find((c) => c.active)?.id;
    if (!active || this.recentTabs[0] === active) return;
    this.recentTabs = [active, ...this.recentTabs.filter((id) => id !== active)].slice(0, 20);
  }

  noteActiveSpace(space) {
    const r = this.recentSpaces;
    if (space && r[0] !== space.id) this.recentSpaces = r[0] ? [space.id, r[0]] : [space.id];
  }

  // Go to the tab shown before this one, in any space, so pressing it again
  // comes back: it alternates between the last two. A closed tab is passed over.
  selectLast() {
    const all = spaces();
    const current = all.find((s) => s.active)?.tabs.find((c) => c.active)?.id;
    for (const id of this.recentTabs) {
      if (id === current) continue;
      const space = all.find((s) => s.tabs.some((c) => c.id === id));
      if (!space) continue;
      if (!space.active) run("space.select", { id: space.id });
      run("tab.select", { id });
      return;
    }
  }

  // Herdr's tab.next, tab.prev and tab.select would reach hidden tabs.
  stepTab(delta) {
    const space = activeSpace();
    const shown = visibleTabs(space);
    if (!shown.length) return;
    // From a hidden tab, go by its place among all tabs.
    const at = space.tabs.findIndex((c) => c.active);
    const index = (c) => space.tabs.findIndex((x) => x.id === c.id);
    const next = delta > 0
      ? shown.find((c) => index(c) > at) ?? shown[0]
      : [...shown].reverse().find((c) => index(c) < at) ?? shown.at(-1);
    if (next && !next.active) run("tab.select", { id: next.id });
  }

  selectTab(n) {
    const tab = visibleTabs(activeSpace())[n - 1];
    if (tab) run("tab.select", { id: tab.id });
  }

  // The moment the shown tab becomes hidden (its session was just snoozed), go
  // to the next visible tab in the space, else to the next visible session in
  // another space. A tab that was already hidden when Juan went to it stays.
  leaveSnoozedTab(space, hidden, sessions) {
    const was = this.hidden;
    this.hidden = hidden;
    const active = space?.tabs.find((c) => c.active);
    if (!active || !hidden.has(active.id) || was.has(active.id)) return;
    if (visibleTabs(space, hidden).length) return this.stepTab(1);
    const order = sortedSpaces().map((s) => s.id);
    const after = sessions.find((a) => order.indexOf(a.space) > order.indexOf(space.id)) ?? sessions.find((a) => a.space !== space.id);
    if (after) run("agent.focus", { terminal: after.address });
  }

  // Go to the next or previous space in the Sessions list's order, wrapping.
  stepSpace(delta) {
    const list = sortedSpaces();
    const i = list.findIndex((s) => s.active);
    if (list.length < 2 || i < 0) return;
    run("space.select", { id: list[(i + delta + list.length) % list.length].id });
  }

  selectLastSpace() {
    const prev = this.recentSpaces[1];
    if (prev && spaces().some((s) => s.id === prev)) run("space.select", { id: prev });
  }

  // Close the shown space without asking, like tmux kill-session, and go to the
  // previous space as tmux does with detach-on-destroy off.
  closeSpace() {
    const space = activeSpace();
    if (!space) return;
    this.selectLastSpace();
    run("space.close", { id: space.id, confirmed: true });
  }

  // Hide the focused session until its issues or PRs have activity: list what
  // it can wait on (dev herdr snooze-candidates, on the session's machine,
  // which refuses a working one), then let Juan pick in the snooze dialog.
  snooze() {
    const agent = agents().find((a) => a.focused);
    if (!agent) return;
    const machine = spaces().find((s) => s.id === agent.space)?.machine ?? null;
    const terminal = local(agent.address);
    const fail = (body) => notify({ title: "Can't snooze", body, level: "error" });
    exec("dev", ["herdr", "snooze-candidates", terminal], { on: machine })
      .then((r) => {
        if (r.code !== 0) return fail((r.stderr || r.stdout).trim());
        // Named as the Sessions list names it.
        const name = terminals().find((k) => k.address === agent.address)?.report?.msg ||
          (agent.tab_name && !/^\d+$/.test(agent.tab_name) ? agent.tab_name : agent.title);
        openOverlay({ mod: "snooze", kind: "dialog", width: 560, props: { terminal, machine, name, candidates: JSON.parse(r.stdout) } });
      })
      .catch((e) => fail(e.message));
  }

  // An agent waiting on the person: blocked before done, the longest waiting
  // first. Snoozed ones wait for GitHub; factory ones are skipped, as in the
  // notices dot.
  showAttention() {
    const rank = { blocked: 0, done: 1 };
    const snoozed = snoozedSet();
    const factory = factorySet();
    const next = agents().filter((a) => a.status in rank && !a.focused && !snoozed.has(a.address) && !factory.has(a.address))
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
        if (space.active) this.selectLastSpace();
        run("space.close", { id: space.id, confirmed: true });
      }
    }
    this.piSpaces = next;
  }
}
