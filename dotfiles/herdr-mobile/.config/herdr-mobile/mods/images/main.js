// Images that pi agents showed with their show_images tool, like desktop's
// images dialog (ctrl-space p) made for the phone. As the Images tab, it
// lists the galleries of live pi sessions on connected machines, newest
// first, and toasts when an agent shows new ones. Opened with screen.open
// and { gallery }, it shows one gallery: the image zoomable, arrows and a
// strip of thumbnails to step through it, the caption under it.
//
// session-data.js (linked from desktop's images mod) reads the galleries.
// Opening a gallery marks it seen in shared "images.seen"; shared
// "images.unseen" counts the rest for the tab's badge.

import { View, div, h_flex, v_flex, icon, image } from "herdr-ui";
import { terminals, machines, theme, props, run, exec, notify, shared, setShared, safeArea, layout } from "herdr";
import { createSessionData, piTerminals } from "./session-data.js";

const KIND = "custom:show-images";

const online = () => new Set(machines().filter((m) => m.state === "connected" || m.state === "connecting").map((m) => m.name));
const plural = (n) => (n === 1 ? "1 image" : `${n} images`);

function ago(timestamp) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(timestamp)) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function markSeen(id) {
  const seen = shared("images.seen") ?? [];
  if (!seen.includes(id)) setShared("images.seen", [...seen, id]);
}

const galleryProps = (session, entry) => ({ gallery: { machine: session.machine, session: session.name, id: entry.id, ...entry.data } });
const openGallery = (session, entry) => run("screen.open", { mod: "images", props: galleryProps(session, entry), title: entry.data.title ?? "Images" });

class Galleries {
  init(cx) {
    let wake = () => {};
    this.data = createSessionData({ exec, changed: (news) => wake(news) });
    cx.timer.every(30000, (cx) => cx.notify());
    cx.spawn(async (cx) => {
      for (;;) {
        const news = await new Promise((resolve) => { wake = resolve; });
        if (!news.initial) this.toast(news);
        cx.notify();
      }
    });
  }

  sessions() {
    const up = online();
    return this.data.sessions(piTerminals(terminals()).filter((t) => up.has(t.machine)), [KIND]);
  }

  toast(news) {
    const session = this.sessions().find((s) => s.machine === news.machine && s.entries.some((e) => e.id === news.entries.at(-1)?.id));
    const entry = news.entries.at(-1);
    if (!session || !entry) return;
    notify({
      title: `${session.name} shows ${plural(entry.data.images.length)}`,
      body: entry.data.title ?? "",
      action: { name: "screen.open", args: { mod: "images", props: galleryProps(session, entry), title: entry.data.title ?? "Images" } },
    });
  }

  render() {
    const t = theme();
    const sessions = this.sessions();
    const seen = shared("images.seen") ?? [];
    const unseen = sessions.reduce((n, s) => n + s.entries.filter((e) => !seen.includes(e.id)).length, 0);
    if (shared("images.unseen") !== unseen) setShared("images.unseen", unseen);
    const bottom = layout()?.root?.type === "tabs" ? 0 : safeArea().bottom;
    const rows = [];
    for (const s of sessions) {
      rows.push(h_flex().id(`s-${s.terminal}`).px(12).pt(rows.length ? 18 : 6).pb(6).gap(8).items_center()
        .child(div().flex_1().truncate().text_size(13).font_semibold().text_color(t.muted).child(s.name))
        .child(div().text_size(12).text_color(t.dim).child(s.machine)));
      for (const e of s.entries) {
        const fresh = !seen.includes(e.id);
        const first = e.data.images[0];
        rows.push(h_flex().id(`g-${e.id}`).gap(12).px(12).py(10).items_center().rounded(10)
          .on_click(() => openGallery(s, e))
          .child(div().size(56).rounded(8).overflow_hidden().bg(t.surface)
            .child(image(first.path, { on: s.machine }).size(56)))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().truncate().text_size(16).text_color(t.foreground).when(fresh, (el) => el.font_semibold()).child(e.data.title ?? "Images"))
            .child(div().text_size(13).text_color(t.muted).child(`${plural(e.data.images.length)} · ${ago(e.timestamp)}`)))
          .when(fresh, (el) => el.child(div().size(10).rounded_full().bg(t.accent))));
      }
    }
    const empty = v_flex().items_center().mt(60).gap(10).px(24)
      .child(div().text_size(20).font_bold().text_color(t.foreground).child("No images"))
      .child(div().text_size(14).text_center().text_color(t.muted).child("Agents in live pi sessions show images here with their show_images tool."));
    return v_flex().size_full().bg(t.background).overflow_y_scroll().p(12).pb(bottom + 24)
      .when(!rows.length, (el) => el.child(empty))
      .children(rows);
  }
}

class Gallery {
  init(cx, gallery) {
    this.gallery = gallery;
    this.at = 0;
    this.errors = {};
    markSeen(gallery.id);
  }

  go(at, cx) {
    this.at = Math.max(0, Math.min(this.gallery.images.length - 1, at));
    cx.notify();
  }

  render() {
    const t = theme();
    const { machine, images } = this.gallery;
    const img = images[this.at];
    const error = this.errors[img.path];
    const arrow = (name, to, enabled) => h_flex().id(`go-${name}`).size(44).rounded_full().items_center().justify_center()
      .bg(enabled ? t.surface : t.background)
      .when(enabled, (el) => el.on_click((_e, cx) => this.go(to, cx)))
      .child(icon(name).size(22).text_color(enabled ? t.foreground : t.dim));
    return v_flex().size_full().bg(t.background).pb(safeArea().bottom)
      .child(v_flex().id(`view-${this.at}`).flex_1().zoomable().bg(t.canvas)
        .child(error
          ? v_flex().flex_1().items_center().justify_center().px(24).child(div().text_size(14).text_center().text_color(t.muted).child(error))
          : image(img.path, { on: machine }).size_full()
            .on_error((e, cx) => { this.errors[img.path] = e.message; cx.notify(); })))
      .child(v_flex().px(16).pt(10).gap(4)
        .when(Boolean(img.caption), (el) => el.child(div().text_size(15).text_color(t.foreground).child(img.caption)))
        .child(div().truncate().text_size(12).text_color(t.dim).child(`${this.gallery.session} · ${img.path}`)))
      .when(images.length > 1, (el) => el
        .child(h_flex().px(12).pt(10).gap(8).items_center()
          .child(arrow("chevron-back", this.at - 1, this.at > 0))
          .child(h_flex().flex_1().overflow_x_scroll().gap(6).children(images.map((im, i) => div().id(`thumb-${i}`).size(52).rounded(6).overflow_hidden()
            .border(2).border_color(i === this.at ? t.accent : t.background).bg(t.surface)
            .on_click((_e, cx) => this.go(i, cx))
            .child(image(im.path, { on: machine }).size(48)))))
          .child(arrow("chevron-forward", this.at + 1, this.at < images.length - 1))));
  }
}

export default class Images extends View {
  init(_props, cx) {
    const gallery = props().gallery;
    this.view = gallery ? new Gallery() : new Galleries();
    this.view.init(cx, gallery);
  }

  render(cx) {
    return this.view.render(cx);
  }
}
