// Moves the focused pi session to another space on its machine: pi continues
// the conversation in a new tab in that space's folder (new-pi with
// pi --fork <session file>, which pi's herdr extension labels as
// pi.session), with the old tab's name and the session's own labels, and the
// old terminal ends, with its sub-agents. A working session stays, so no turn
// is cut off. j/k or the arrows move, ↵ moves there, Esc closes.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, spaces, focused, run, notify, theme, props, openOverlay, closeOverlay } from "herdr";

const byName = (a, b) => (a || "").localeCompare(b || "", undefined, { sensitivity: "base", numeric: true });
// Herdr's own labels, and the ones the new pi sets itself.
const own = (key) => key.startsWith("herdr.") || key === "where" || key === "pi.session" || key === "pi.retro";
const local = (address) => address.split("/").pop();

// The focused pi: the focused terminal's agent, else the pi in the focused tab.
function focusedPi() {
  const f = focused();
  if (!f) return null;
  const all = agents();
  const a = all.find((x) => x.address === (f.agent ?? f.terminal)) ?? all.find((x) => x.tab === f.tab && x.app === "pi");
  return a?.app === "pi" ? a : null;
}

export default class Move extends View {
  init(_props, cx) {
    this.session = focusedPi();
    const from = spaces().find((s) => s.id === this.session?.space);
    this.spaces = from
      ? spaces().filter((s) => s.id !== from.id && (s.machine ?? null) === (from.machine ?? null) && s.folder).sort((a, b) => byName(a.name, b.name))
      : [];
    this.at = 0;
    this.handle = cx.focus_handle();
    cx.timer.after(0, () => this.handle.focus());
    const problem = !this.session ? "Focus a pi session first."
      : this.session.status === "working" ? "pi is working: move it once it stops."
      : !this.file() ? "This pi has no session file yet: restart it once with the herdr extension."
      : !this.spaces.length ? "No other space on this machine." : null;
    if (problem) {
      notify({ title: "Move session", body: problem, level: "error" });
      cx.timer.after(0, () => this.close());
    }
  }

  labels() {
    return terminals().find((k) => k.address === this.session.address)?.labels ?? {};
  }

  file() {
    return this.labels()["pi.session"];
  }

  close() {
    closeOverlay(props().overlay);
  }

  go(space) {
    if (!space) return;
    const carried = Object.entries(this.labels()).filter(([k, v]) => !own(k) && v).map(([k, v]) => `${k}=${v}`);
    openOverlay({
      mod: "new-pi",
      props: { space: space.id, folder: space.folder, name: this.session.tab_name || "pi", args: ["--fork", this.file()], label: carried },
      kind: "popup", width: 1, height: 1, frame: "none",
    });
    run("terminal.kill", { terminal: this.session.address });
    this.close();
  }

  render() {
    const t = theme();
    const rows = this.spaces.map((s, i) => h_flex().id(`mv-${s.id}`).h(28).px(8).gap(8).flex_none().rounded(7).items_center().text_size(12.5).cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.selected))
      .hover((st) => st.bg(t.hover))
      .on_click(() => this.go(s))
      .child(div().flex_none().text_color(t.foreground).child(s.name || local(s.id)))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(s.folder)));
    return v_flex().id("move").track_focus(this.handle).size_full().p(16).gap(8).bg(t.popover)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(`Move ${this.session?.tab_name || "pi"} to…`))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().children(rows))
      .child(div().text_size(11).text_color(t.dim).child("j/k choose · ↵ move · Esc leave"))
      .on_key_down((e, cx) => {
        const k = e.key;
        const n = this.spaces.length || 1;
        if (k === "escape") return this.close();
        if (k === "enter") return this.go(this.spaces[this.at]);
        if (k === "down" || k === "j" || (e.modifiers.control && k === "n")) this.at = (this.at + 1) % n;
        else if (k === "up" || k === "k" || (e.modifiers.control && k === "p")) this.at = (this.at + n - 1) % n;
        else return;
        cx.stop_propagation();
        cx.notify();
      });
  }
}
