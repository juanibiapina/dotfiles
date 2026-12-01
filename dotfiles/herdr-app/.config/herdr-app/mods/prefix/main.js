import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, commands, exec, focused, hc, nextCommand, props, run, theme } from "herdr";

const CATEGORIES = [
  ["Tabs", [
    ["c", "workbench.new-tab", "New tab"],
    ["n", "workbench.tab-next", "Next tab"],
    ["p", "workbench.tab-prev", "Previous tab"],
    ["space", "workbench.last", "Last tab, any space"],
    ...Array.from({ length: 9 }, (_, i) => [String(i + 1), `workbench.select-${i + 1}`, "Select tab"]),
    [",", "tab.rename", "Rename tab"],
    ["&", "tab.close", "Close tab"],
  ]],
  ["Panes", [
    ["%", "workbench.split-right", "Split right"],
    ["v", "workbench.split-right", "Split right"],
    ["\"", "workbench.split-down", "Split down"],
    ["V", "workbench.split-down", "Split down"],
    ["h", "pane.go:left", "Pane left"],
    ["left", "pane.go:left", "Pane left"],
    ["down", "pane.go:down", "Pane down"],
    ["up", "pane.go:up", "Pane up"],
    ["l", "pane.go:right", "Pane right"],
    ["right", "pane.go:right", "Pane right"],
    ["{", "pane.swap:left", "Swap left"],
    ["}", "pane.swap:right", "Swap right"],
    ["z", "pane.zoom", "Zoom pane"],
    ["x", "pane.close", "Close pane"],
  ]],
  ["Spaces", [
    ["s", "mod.open:switch", "Switch session"],
    ["N", "mod.open:projects", "Projects"],
    ["(", "workbench.space-prev", "Previous space"],
    [")", "workbench.space-next", "Next space"],
    ["o", "mod.open:notes", "Notes"],
    ["g", "mod.open:browse", "Open on GitHub"],
    ["T", "mod.open:zero", "Zero"],
    ["t", "mod.open:todo", "Todo"],
    ["d", "mod.open:deltoids", "Deltoids"],
    ["m", "mod.open:inbox", "GitHub inbox"],
    ["e", "mod.open:mail", "Mail"],
    ["w", "mod.open:linear", "Linear"],
    ["S", "mod.open:slack", "Slack"],
    ["$", "space.rename", "Rename space"],
    ["X", "workbench.close-space", "Close space"],
  ]],
  ["Agents", [
    ["j", "workbench.agent-next", "Next session"],
    ["k", "workbench.agent-prev", "Previous session"],
    ["J", "workbench.entry-next", "Next in sidebar"],
    ["K", "workbench.entry-prev", "Previous in sidebar"],
    ["i", "mod.open:home", "Home pi"],
    ["I", "mod.open:new-pi", "New pi here"],
    ["a", "workbench.attention", "Needs attention"],
    ["q", "workbench.close-when-done", "Close when done"],
    ["Z", "workbench.snooze", "Snooze session"],
  ]],
  ["App", [
    ["B", "workbench.toggle-sidebar", "Toggle sidebar"],
    [":", "app.palette", "Command palette"],
    ["?", "app.help", "Help"],
  ]],
];

const BINDINGS = CATEGORIES.flatMap(([, bindings]) => bindings);

const REMIND_AFTER = 1500;
const MODIFIERS = new Set(["shift", "control", "ctrl", "alt", "cmd", "platform", "function", "fn", "super"]);

export default class Prefix extends View {
  init(_props, cx) {
    this.remind = false;
    this.handle = cx.focus_handle();
    cx.timer.after(0, () => this.handle.focus());
    cx.timer.after(REMIND_AFTER, (cx) => {
      this.remind = true;
      cx.notify();
    });
    cx.spawn(async () => {
      for (;;) {
        if ((await nextCommand()) === "send-prefix") this.sendPrefix();
      }
    });
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  sendPrefix() {
    const terminal = focused()?.terminal;
    if (terminal) hc(["keys", terminal, "ctrl+space"]);
    this.dismiss();
  }

  key(e, cx) {
    cx.stop_propagation();
    const key = chordKey(e);
    if (key === null) return;
    if (key === "ctrl-space") return this.sendPrefix();
    const binding = BINDINGS.find(([k]) => k === key);
    if (binding) perform(binding[1]);
    this.dismiss();
  }

  render() {
    const t = theme();
    return v_flex()
      .id("prefix")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .when(this.remind, (el) => el.child(reminder(t)));
  }
}

function chordKey(e) {
  if (MODIFIERS.has(e.key)) return null;
  const m = e.modifiers ?? {};
  if (m.control || m.alt || m.platform || m.function || !e.key_char) return e.keystroke;
  return e.key_char === " " ? "space" : e.key_char;
}

function perform(action) {
  const [name, value] = action.split(/:(.*)/s);
  // A mod opened from this key handler loses its async work (exec, timers)
  // when the prefix closes, so todo and deltoids started their program but
  // never showed it. herdr-app do opens the mod outside this mod.
  if (name === "mod.open") return exec("herdr-app", ["do", "mod.open", "--name", value]).catch(() => run(name, { name: value }));
  if (value === undefined) return run(name);
  const first = commands().find((c) => c.name === name)?.args[0]?.name;
  run(name, { [first]: /^\d+$/.test(value) ? Number(value) : value });
}

function rows(bindings) {
  const byLabel = new Map();
  for (const [key, , label] of bindings) {
    const row = byLabel.get(label) ?? { label, keys: [] };
    row.keys.push(key);
    byLabel.set(label, row);
  }
  return [...byLabel.values()].map((r) =>
    r.keys.length > 2 && r.keys.every((k) => /^\d$/.test(k)) ? { ...r, keys: [`${r.keys[0]}–${r.keys.at(-1)}`] } : r,
  );
}

function reminder(t) {
  const chip = (key) => div().px(5).rounded(4).bg(t.raised).text_color(t.foreground).child(key);
  const section = ([name, bindings]) =>
    v_flex()
      .gap(4)
      .child(div().font_semibold().text_color(t.accent).child(name))
      .child(
        h_flex()
          .flex_wrap()
          .gap_y(4)
          .children(
            rows(bindings).map((r) =>
              h_flex()
                .w("33%")
                .gap(6)
                .items_center()
                .child(h_flex().gap(2).children(r.keys.map(chip)))
                .child(div().truncate().child(r.label)),
            ),
          ),
      );
  return v_flex()
    .w_full()
    .p(12)
    .gap(10)
    .rounded(8)
    .border(1)
    .border_color(t.border)
    .bg(t.popover)
    .text_size(12)
    .text_color(t.muted)
    .child(h_flex().gap(6).child(div().font_semibold().text_color(t.foreground).child("ctrl-space")).child("press a key · Esc cancels"))
    .children(CATEGORIES.map(section));
}
