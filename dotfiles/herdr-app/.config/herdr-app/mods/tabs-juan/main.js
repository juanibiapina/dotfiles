// The bottom bar, drawn like Juan's old tmux status line: the shown space's
// name, then its tabs as numbered segments with their program's icon or name
// and the status dot of their agents. Clicking a tab shows it, dragging moves
// it, double click renames, middle click closes, and the wheel steps through
// them. The home space (its folder is the home repo, as the home mod makes
// it) shows no name or tabs: each tab is its own session, which the sidebar lists.
// ctrl-space space (tabs-juan.last) shows the space's tab shown before, so
// pressing it again alternates between the last two.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, agents, run, theme, window, nextCommand } from "herdr";

const ARROW = "icons-juan/powerline-right.svg";
// The home repo, ~/workspace/juanibiapina/home on every machine.
const HOME_REPO = /\/workspace\/juanibiapina\/home$/;

export default class Tabs extends View {
  init(_props, cx) {
    this.pressed = null;
    // Each space's tabs, most recently shown first.
    this.recent = {};
    cx.spawn(async () => {
      for (;;) {
        if ((await nextCommand()) === "last") this.selectLast();
      }
    });
  }

  noteShown(space) {
    const id = space?.tabs.find((c) => c.active)?.id;
    if (!id) return;
    const was = this.recent[space.id] ?? [];
    if (was[0] !== id) this.recent[space.id] = [id, ...was.filter((x) => x !== id)].slice(0, 20);
  }

  selectLast() {
    const space = spaces().find((p) => p.active);
    if (!space) return;
    const current = space.tabs.find((c) => c.active)?.id;
    const prev = (this.recent[space.id] ?? []).find((id) => id !== current && space.tabs.some((c) => c.id === id));
    if (prev) run("tab.select", { id: prev });
  }

  render() {
    const t = theme();
    const active = spaces().find((p) => p.active);
    this.noteShown(active);
    const space = HOME_REPO.test(active?.folder ?? "") ? null : active;
    const shown = space?.tabs ?? [];
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    // Plain segments on the bar; the shown one a raised powerline segment with
    // a notch on its left and an arrow on its right.
    const H = 24, raised = t.ansi8;
    const edge = (fg, bg) => div().w(H / 2).h(H).flex_none().bg(bg).child(svg(ARROW).w(H / 2).h(H).text_color(fg));
    const item = (c, i) => {
      const tabPanes = panes().filter((p) => p.tab === c.id);
      const program = tabPanes.find((p) => p.program?.agent)?.program ?? tabPanes[0]?.program;
      const fg = c.active ? t.accent : t.muted;
      // Like tmux's @window_icon: the program's icon when it has one, else the tab's name.
      const label = program?.icon ? null : c.named ? c.name : program?.name ?? "Terminal";
      const dot = { working: t.ansi3, done: t.ansi5, blocked: t.ansi1 }[c.status];
      return h_flex().id(`tab-${c.id}`).h(H).items_center().flex_none().text_size(13)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex((x) => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_up("middle", () => run("tab.close", { id: c.id }))
        .child(h_flex().h_full().px(6).gap(8).items_center().text_color(fg)
          .bg(c.active ? raised : t.chrome).when(!c.active, (el) => el.hover((s) => s.text_color(t.foreground)))
          .child(div().flex_none().child(String(i + 1)))
          .when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(13).text_color(fg) : image(program.icon).size(13)))
          .when(Boolean(label), (el) => el.child(div().max_w(170).truncate().child(label)))
          .when(c.zoomed, (el) => el.child(div().text_color(t.ansi3).child("⛶")))
          .when(Boolean(dot), (el) => el.child(div().size(7).rounded(4).flex_none().bg(dot)
            .when(c.status === "working", (d) => d.loop("opacity", { from: 0.6, to: 1, period: 1200 })))))
        // One arrow slot after each tab, shared with the next: this tab's arrow
        // when it's shown, the next tab's notch when that one is, else blank.
        .child(c.active ? edge(raised, t.chrome) : edge(t.chrome, shown[i + 1]?.active ? raised : t.chrome));
    };
    // The space's name in front, like tmux's status-left session segment. Its
    // arrow points into the first tab, and -3 cancels the bar's gap.
    const session = h_flex().h(H).flex_none().items_center().mr(-3)
      .child(div().h_full().pl(8).pr(6).flex().items_center().max_w(200).truncate().text_size(13).font_bold()
        .bg(t.accent).text_color(t.accent_foreground).child(space?.name ?? ""))
      .child(edge(t.accent, shown[0]?.active ? raised : t.chrome));
    const step = (delta) => {
      if (!shown.length) return;
      const at = shown.findIndex((c) => c.active);
      run("tab.select", { id: shown[(at + delta + shown.length) % shown.length].id });
    };
    return h_flex().size_full().min_w(0).pr(10).gap(3).items_center().bg(t.chrome)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel((e) => { if (Math.abs(e.delta.y) >= 1) step(e.delta.y > 0 ? -1 : 1); })
      .when(Boolean(space), (el) => el.child(session))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().overflow_x_scrollbar().children(shown.map(item)))
      .when(window()?.buttons, (el) => el.child(button("minimize", "−", () => run("window.minimize")))
        .child(button("maximize", "□", () => run("window.maximize")))
        .child(button("close-window", svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
