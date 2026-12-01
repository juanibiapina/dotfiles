// Snoozes a session until its issues or PRs have activity: ctrl-space Z
// (workbench.snooze) opens this dialog with what the session can wait on.
// Every candidate starts chosen. j/k move, space toggles, enter snoozes on the
// chosen ones, esc cancels.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, notify, closeOverlay, props, theme, setShared } from "herdr";

const candidates = () => props()?.candidates ?? [];

export default class Snooze extends View {
  init(_props, cx) {
    this.at = 0;
    this.chosen = new Set(candidates().map((c) => c.ref));
    this.busy = false;
    this.handle = cx.focus_handle();
    cx.timer.after(0, () => this.handle.focus());
  }

  key(e, cx) {
    cx.stop_propagation();
    const n = candidates().length, k = e.key;
    if (this.busy) return;
    if (k === "escape") return closeOverlay(props().overlay);
    if (k === "enter") return this.confirm(cx);
    if (k === "space" || e.key_char === " ") this.toggle(this.at);
    else if (k === "j" || k === "down") this.at = (this.at + 1) % n;
    else if (k === "k" || k === "up") this.at = (this.at + n - 1) % n;
    else return;
    cx.notify();
  }

  toggle(i) {
    const ref = candidates()[i].ref;
    if (this.chosen.has(ref)) this.chosen.delete(ref); else this.chosen.add(ref);
  }

  confirm(cx) {
    const { terminal, machine, overlay } = props();
    const refs = candidates().map((c) => c.ref).filter((r) => this.chosen.has(r));
    if (!refs.length) return;
    this.busy = true;
    cx.notify();
    exec("dev", ["herdr", "snooze", terminal, ...refs], { on: machine })
      .then((r) => {
        if (r.code !== 0) return notify({ title: "Can't snooze", body: (r.stderr || r.stdout).trim(), level: "error" });
        // setShared redraws every mod, so the sidebar drops the row at once.
        setShared("juan.snoozed", Date.now());
        notify({ title: "Snoozed", body: r.stdout.trim(), level: "info" });
      })
      .catch((e) => notify({ title: "Can't snooze", body: e.message, level: "error" }))
      .finally(() => closeOverlay(overlay));
  }

  render() {
    const t = theme();
    const row = (c, i) => {
      const on = this.chosen.has(c.ref);
      return h_flex().id(`sz-${i}`).h(30).px(8).gap(10).items_center().rounded(6).cursor_pointer()
        .when(i === this.at, (el) => el.bg(t.selected)).hover((el) => el.bg(t.hover))
        .on_click((_e, cx) => { this.at = i; this.toggle(i); cx.notify(); })
        .child(div().size(14).flex_none().rounded(3).border(1.5).border_color(on ? t.accent : t.dim).bg(on ? t.accent : t.popover)
          .flex().items_center().justify_center().text_size(10).text_color(t.accent_foreground).child(on ? "✓" : ""))
        .child(div().flex_none().text_color(t.foreground).child(c.ref))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(c.title || ""));
    };
    return v_flex().id("snooze-picker").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().p(8).gap(2).text_size(13)
      .child(h_flex().px(8).pb(4).gap(10).justify_between().text_size(11).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(`Snooze ${props()?.name ?? ""} until activity on`))
        .child(div().flex_none().child(this.busy ? "Snoozing…" : "space toggles · ↵ snooze · Esc")))
      .children(candidates().map(row));
  }
}
