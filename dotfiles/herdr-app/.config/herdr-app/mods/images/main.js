// Images that pi agents showed with their show_images tool, in a dialog: live
// sessions and their galleries on the left, the open image on the right,
// zoomed around the pointer with the wheel or a pinch and panned by dragging.
// session-data.js reads the galleries; the bytes are copied into the app
// home, where image() reads them. Opening a gallery marks it seen in
// shared("images.seen"), which the notices corner counts.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, theme, props, closeOverlay, terminals, shared, setShared, appHome, settings } from "herdr";
import { createSessionData, piTerminals } from "./session-data.js";
import { FITTED, ZOOM_STEP, panBy, placement, zoomAt } from "./model.js";
import { HelpSearch } from "./help.js";

const KIND = "custom:show-images";
const COPIES = "data/pi-images";
const EXTENSION = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
const WHEEL_ZOOM = 0.0025;

const KEYS = [
  { keys: ["j", "down"], label: "next gallery", group: "Move", act: "nextGallery", footer: true },
  { keys: ["k", "up"], label: "previous gallery", group: "Move", act: "prevGallery" },
  { keys: ["l", "right"], label: "next image", group: "Move", act: "nextImage", footer: true },
  { keys: ["h", "left"], label: "previous image", group: "Move", act: "prevImage" },
  { keys: ["+", "="], label: "zoom in", group: "Zoom", act: "zoomIn", footer: true },
  { keys: ["-"], label: "zoom out", group: "Zoom", act: "zoomOut" },
  { keys: ["0"], label: "fit", group: "Zoom", act: "fit", footer: true },
  { keys: ["?"], label: "all keys", group: "Other", act: "help", footer: true },
  { keys: ["q", "escape"], label: "close", group: "Other", act: "close" },
];
const KEY_LABEL = { down: "↓", up: "↑", left: "←", right: "→", escape: "Esc" };

function keyName(e) {
  const m = e.modifiers ?? {};
  if (m.control) return `ctrl-${e.key}`;
  if (m.platform) return `cmd-${e.key}`;
  if (["down", "up", "left", "right", "escape"].includes(e.key)) return e.key;
  return e.key_char || e.key;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(timestamp) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, "0");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString() ? time : `${MONTHS[d.getMonth()]} ${d.getDate()} ${time}`;
}

const fileKey = (machine, path) => `${machine ?? ""}\n${path}`;

const imageOf = (gallery, at) => {
  const { images } = gallery.entry.data;
  return images[Math.min(at, images.length - 1)];
};

// Copies the image into the app home unless a copy of these bytes is there,
// and resolves with its path for image(), or null when the file is gone.
async function copyImage(machine, path, mime) {
  const sum = await exec("cksum", [path], { on: machine });
  if (sum.code !== 0) {
    if (/No such file/i.test(sum.stderr)) return null;
    throw new Error(sum.stderr.trim() || `cksum failed on ${path}`);
  }
  const [crc, size] = sum.stdout.trim().split(/\s+/);
  const copy = `${COPIES}/${machine ?? "local"}/${crc}-${size}.${EXTENSION[mime] ?? "img"}`;
  const fetch = machine ? 'login-exec hc exec --on "$1" cat "$2"' : 'cat "$2"';
  const r = await exec("sh", ["-c", `mkdir -p "\${3%/*}" && { [ -e "$3" ] || { ${fetch} > "$3.tmp" && mv "$3.tmp" "$3"; } || { rm -f "$3.tmp"; exit 1; }; }`,
    "sh", machine ?? "", path, `${appHome()}/${copy}`]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `Could not copy ${path}`);
  return copy;
}

export default class Images extends View {
  init(_props, cx) {
    let wake = () => {};
    this.data = createSessionData({ exec, changed: () => wake() });
    cx.spawn(async (cx) => {
      for (;;) {
        await new Promise((resolve) => { wake = resolve; });
        cx.notify();
      }
    });
    this.selected = null; // { terminal, id } of the open gallery
    this.imageAt = 0;
    this.view = FITTED;
    this.viewer = null; // the viewer's { width, height }, window px
    this.drag = null;
    this.files = {}; // fileKey → { copy } | { missing: true } | { error }
    this.wanted = null; // the shown image's { machine, path, mime }
    this.copying = false;
    this.help = false;
    this.handle = cx.focus_handle();
    this.helpSearch = new HelpSearch(this.handle);
    this.listScroll = ScrollHandle.new();
    cx.timer.after(0, () => this.handle.focus());
  }

  galleries() {
    return this.data.sessions(piTerminals(terminals()), [KIND])
      .flatMap((session) => session.entries.map((entry) => ({ session, entry })));
  }

  // The open gallery: the one picked, else the newest.
  current(galleries) {
    const i = galleries.findIndex((g) => g.session.terminal === this.selected?.terminal && g.entry.id === this.selected?.id);
    return i >= 0 ? i : galleries.length ? 0 : -1;
  }

  markSeen(id) {
    const seen = shared("images.seen") ?? [];
    if (!seen.includes(id)) setShared("images.seen", [...seen, id]);
  }

  openGallery(gallery, imageAt = 0) {
    this.selected = { terminal: gallery.session.terminal, id: gallery.entry.id };
    this.imageAt = imageAt;
    this.view = FITTED;
  }

  moveGallery(galleries, by) {
    if (!galleries.length) return;
    const i = Math.min(galleries.length - 1, Math.max(0, this.current(galleries) + by));
    this.openGallery(galleries[i]);
    this.listScroll.scroll_to_item(i);
  }

  moveImage(gallery, by) {
    const count = gallery?.entry.data.images.length ?? 0;
    const next = Math.min(count - 1, Math.max(0, this.imageAt + by));
    if (next === this.imageAt) return;
    this.imageAt = next;
    this.view = FITTED;
  }

  // Copies the shown image, one at a time: a later pick waits for the copy
  // in flight and replaces any pick made while it ran.
  want(cx, machine, img) {
    const key = fileKey(machine, img.path);
    if (this.files[key]) return;
    this.wanted = { machine, img };
    if (this.copying) return;
    this.copying = true;
    cx.spawn(async (cx) => {
      while (this.wanted) {
        const { machine, img } = this.wanted;
        this.wanted = null;
        const key = fileKey(machine, img.path);
        if (this.files[key]) continue;
        try {
          const copy = await copyImage(machine, img.path, img.mime);
          this.files[key] = copy ? { copy } : { missing: true };
        } catch (e) {
          this.files[key] = { error: String(e?.message ?? e) };
        }
        cx.notify();
      }
      this.copying = false;
    });
  }

  zoomBy(factor, at) {
    const shown = this.shownImage();
    if (!shown || !this.viewer) return;
    this.view = zoomAt(this.view, factor, at ?? { x: this.viewer.width / 2, y: this.viewer.height / 2 }, shown, this.viewer);
  }

  shownImage() {
    const galleries = this.galleries();
    const g = galleries[this.current(galleries)];
    return g ? imageOf(g, this.imageAt) : null;
  }

  back(cx) {
    if (this.help) {
      if (!this.helpSearch.stop()) this.help = false;
      cx.notify();
    }
  }

  key(e, cx) {
    const k = keyName(e);
    if (this.help) {
      const act = this.helpSearch.key(k);
      if (act === "type") return;
      cx.stop_propagation();
      if (act === "search") this.helpSearch.start(cx);
      else this.help = false;
      return cx.notify();
    }
    const entry = KEYS.find((x) => x.keys.includes(k));
    if (!entry) return;
    cx.stop_propagation();
    const galleries = this.galleries();
    const gallery = galleries[this.current(galleries)];
    switch (entry.act) {
      case "nextGallery": this.moveGallery(galleries, 1); break;
      case "prevGallery": this.moveGallery(galleries, -1); break;
      case "nextImage": this.moveImage(gallery, 1); break;
      case "prevImage": this.moveImage(gallery, -1); break;
      case "zoomIn": this.zoomBy(ZOOM_STEP); break;
      case "zoomOut": this.zoomBy(1 / ZOOM_STEP); break;
      case "fit": this.view = FITTED; break;
      case "help": this.helpSearch.reset(); this.help = true; break;
      case "close": return closeOverlay(props().overlay);
    }
    cx.notify();
  }

  // ---- Drawing ----

  keyChip(t, k) {
    return div().flex_none().px(5).h(18).rounded(4).bg(t.raised).text_color(t.foreground).text_size(11).flex().items_center().child(KEY_LABEL[k] ?? k);
  }

  renderList(t, galleries, at, seen) {
    const rows = [];
    let session = null;
    galleries.forEach((g, i) => {
      if (g.session !== session) {
        session = g.session;
        rows.push(h_flex().flex_none().gap(6).px(10).pt(rows.length ? 12 : 2).pb(4).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().text_color(t.muted).child(session.name))
          .when(Boolean(session.machine), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(session.machine))));
      }
      const on = i === at;
      const { title, images } = g.entry.data;
      const unseen = !seen.includes(g.entry.id);
      rows.push(h_flex().id(`gallery-${i}`).flex_none().gap(10).pl(10).pr(12).py(8).rounded(8).items_center()
        .border_l_2().border_color(on ? t.accent : t.popover)
        .when(on, (el) => el.bg(t.raised))
        .on_click((_e, cx) => { this.openGallery(g); this.handle.focus(); cx.notify(); })
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().truncate().text_color(on || unseen ? t.foreground : t.muted).when(unseen, (el) => el.font_semibold()).child(title ?? "Images"))
          .child(div().text_size(11.5).text_color(t.dim).child(`${images.length === 1 ? "1 image" : `${images.length} images`} · ${when(g.entry.timestamp)}`)))
        .when(unseen, (el) => el.child(div().flex_none().size(7).rounded_full().bg(t.accent))));
    });
    return v_flex().id("galleries").w(300).flex_none().h_full().gap(2).overflow_y_scrollbar().track_scroll(this.listScroll).children(rows);
  }

  renderViewer(t, img, file) {
    const z = settings().zoom ?? 1;
    const box = v_flex().id("viewer").relative().flex_1().min_h(0).overflow_hidden().rounded(8).bg(t.canvas)
      .on_size_change((size, cx) => { this.viewer = size; this.view = FITTED; cx.notify(); });
    const centered = (text, color = t.dim) => box.items_center().justify_center().child(div().text_size(12.5).text_color(color).child(text));
    if (file?.missing) return centered(`No longer at ${img.path}`);
    if (file?.error) return centered(file.error, t.ansi1);
    if (!file?.copy || !this.viewer) return centered("Loading…").child(div().mt(6).text_color(t.dim).frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90));
    const shown = placement(this.view, img, this.viewer);
    const zoomed = this.view.zoom > 1;
    return box
      .when(zoomed, (el) => el.cursor_grab())
      .on_scroll_wheel((e, cx) => {
        if (!e.local_position) return;
        this.zoomBy(Math.exp(e.delta.y * WHEEL_ZOOM), e.local_position);
        cx.notify();
      })
      .on_pinch((e, cx) => {
        if (!e.local_position) return;
        this.zoomBy(1 + e.delta, e.local_position);
        cx.notify();
      })
      .on_mouse_down("left", (e) => { this.drag = { x: e.position.x, y: e.position.y, view: this.view }; })
      .on_window_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") { this.drag = null; return; }
        this.view = panBy(this.drag.view, e.position.x - this.drag.x, e.position.y - this.drag.y, img, this.viewer);
        cx.notify();
      })
      .on_window_mouse_up("left", () => { this.drag = null; })
      .child(image(file.copy).absolute().left(shown.left / z).top(shown.top / z).w(shown.width / z).h(shown.height / z));
  }

  renderDetail(t, gallery) {
    const detail = v_flex().flex_1().min_w(0).h_full().gap(10).px(16).pt(14).pb(12).rounded(10).bg(t.background).border_1().border_color(t.border);
    if (this.help) return detail.child(this.renderHelp(t));
    if (!gallery) {
      return detail.items_center().justify_center().gap(6)
        .child(div().text_size(18).font_semibold().text_color(t.foreground).child("No images"))
        .child(div().text_size(12).text_color(t.dim).child("Agents in live pi sessions show images here with their show_images tool."));
    }
    const { images, title } = gallery.entry.data;
    const img = imageOf(gallery, this.imageAt);
    const file = this.files[fileKey(gallery.session.machine, img.path)];
    const zoom = this.view.zoom > 1 ? `${Math.round(this.view.zoom * 100)}%` : "fit";
    return detail
      .child(h_flex().flex_none().gap(10).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold().text_color(t.foreground).child(title ?? "Images"))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${zoom} · ${this.imageAt + 1} of ${images.length}`)))
      .child(this.renderViewer(t, img, file))
      .child(v_flex().flex_none().gap(2)
        .when(Boolean(img.caption), (el) => el.child(div().text_size(13).text_color(t.foreground).child(img.caption)))
        .child(div().truncate().text_size(11).text_color(t.dim).child(img.path)));
  }

  renderHelp(t) {
    const keys = this.helpSearch.filter(KEYS);
    const groups = [...new Set(keys.map((k) => k.group))];
    const box = this.helpSearch.box(t, keys.length);
    return v_flex().flex_1().min_h(0).gap(14).p(4)
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Keys"))
      .when(!!box, (el) => el.child(box))
      .child(h_flex().gap(28).items_start().flex_wrap().children(groups.map((g) => v_flex().gap(4).min_w(200)
        .child(div().text_size(10.5).font_semibold().text_color(t.dim).child(g.toUpperCase()))
        .children(keys.filter((k) => k.group === g).map((k) => h_flex().gap(8).items_center()
          .child(h_flex().gap(3).w(64).flex_none().children(k.keys.map((x) => this.keyChip(t, x))))
          .child(div().text_size(12).text_color(t.muted).child(k.label)))))))
      .child(div().text_size(11.5).text_color(t.dim).child("The wheel or a pinch zooms around the pointer, and dragging pans. / searches the keys; any other key closes this."));
  }

  renderFooter(t) {
    return h_flex().flex_none().gap(12).items_center().pt(2)
      .children(KEYS.filter((k) => k.footer).map((k) => h_flex().gap(5).items_center().child(this.keyChip(t, k.keys[0])).child(div().text_size(11.5).text_color(t.muted).child(k.label))));
  }

  render(cx) {
    const t = theme();
    const galleries = this.galleries();
    const at = this.current(galleries);
    const gallery = galleries[at];
    const seen = shared("images.seen") ?? [];
    if (gallery) {
      this.markSeen(gallery.entry.id);
      this.want(cx, gallery.session.machine, imageOf(gallery, this.imageAt));
    }
    const unseen = galleries.filter((g) => !seen.includes(g.entry.id)).length;
    return v_flex()
      .id("images")
      .track_focus(this.handle)
      .when(this.help, (el) => el.on_action("overlay.close", (_e, cx) => {
        this.back(cx);
        cx.stop_propagation();
      }))
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full()
      .p(16)
      .gap(12)
      .bg(t.popover)
      .text_size(13)
      .child(h_flex().flex_none().items_center().gap(10)
        .child(svg("icons-juan/images.svg").size(16).text_color(t.accent))
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Images"))
        .when(unseen > 0, (el) => el.child(h_flex().flex_none().px(7).h(18).rounded(9).bg(t.accent).text_color(t.accent_foreground).text_size(11).items_center().child(`${unseen} new`))))
      .child(h_flex().flex_1().min_h(0).gap(12)
        .child(this.renderList(t, galleries, at, seen))
        .child(this.renderDetail(t, gallery)))
      .child(this.renderFooter(t));
  }
}
