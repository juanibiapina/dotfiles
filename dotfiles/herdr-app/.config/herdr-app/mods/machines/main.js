import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, closeOverlay, exec, hc, props, theme } from "herdr";
import { createMachines } from "./model.js";

const POLL_MS = 500;

export default class Machines extends View {
  init(_props, cx) {
    this.model = createMachines({ hc, exec });
    this.at = 0;
    this.poller = null;
    this.handle = cx.focus_handle();
    cx.timer.after(0, () => this.handle.focus());
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.model.load();
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  toggle(host, cx) {
    const done = this.model.toggle(host);
    cx.notify();
    cx.spawn(async (cx) => {
      await done;
      if (this.model.polling()) this.watch(cx);
      cx.notify();
    });
  }

  watch(cx) {
    if (this.poller) return;
    this.poller = cx.timer.every(POLL_MS, (cx) => {
      if (this.busyPolling) return;
      this.busyPolling = true;
      cx.spawn(async (cx) => {
        try {
          await this.model.poll();
          if (!this.model.polling()) {
            this.poller?.cancel();
            this.poller = null;
          }
          cx.notify();
        } finally {
          this.busyPolling = false;
        }
      });
    });
  }

  render() {
    const t = theme();
    const tones = { on: t.ansi2, off: t.dim, busy: t.working, problem: t.blocked };
    const hosts = this.model.hosts();
    const rows = hosts.map((h, i) => {
      const r = this.model.row(h);
      return v_flex().id(`mc-${h}`).px(8).py(6).gap(2).flex_none().rounded(7).cursor_pointer()
        .when(i === this.at, (el) => el.bg(t.selected))
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { this.at = i; this.toggle(h, cx); })
        .child(h_flex().gap(8).items_center().text_size(12.5)
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(h))
          .child(div().flex_none().text_size(11.5).text_color(tones[r.tone]).child(r.label)))
        .when(Boolean(r.error), (el) => el.child(div().text_size(11).text_color(t.blocked).child(r.error)));
    });
    return v_flex().id("machines").track_focus(this.handle).size_full().p(16).gap(8).bg(t.popover)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Machines"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
        .children(this.model.loaded() ? rows : [div().px(8).text_size(12).text_color(t.dim).child("Reading machines…")]))
      .child(div().text_size(11).text_color(t.dim).child("j/k choose · ↵ turn on/off · Esc leave"))
      .on_key_down((e, cx) => {
        const k = e.key;
        const n = hosts.length || 1;
        if (k === "escape") return this.close();
        if (k === "enter" || k === "space") this.toggle(hosts[this.at], cx);
        else if (k === "down" || k === "j" || (e.modifiers.control && k === "n")) this.at = (this.at + 1) % n;
        else if (k === "up" || k === "k" || (e.modifiers.control && k === "p")) this.at = (this.at + n - 1) % n;
        else return;
        cx.stop_propagation();
        cx.notify();
      });
  }
}
