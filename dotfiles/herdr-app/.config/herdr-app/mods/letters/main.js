// The letters waiting in Google Drive, in a dialog: files on the left, the
// selected one's first page on the right. A letter waits until e moves it to
// the Done folder; sending it to a session leaves it waiting. KEYS is the list
// of what every key does; the footer and the ? sheet are drawn from it.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { exec, run, theme, props, closeOverlay, openOverlay, shared, setShared } from "herdr";
import { createLetters } from "./letters.js";
import { loadPreview, prunePreviews } from "./preview.js";
import { pickerRows, settle, move as movePick, renderPicker, deliver, PickerSearch, pickerKey, currentSession, newSessionStarts } from "./session-picker.js";
import { HelpSearch } from "./help.js";

const PAGE_WIDTH = 720;
// The page is one image, and a scroll area only scrolls to a child, so
// invisible strips of this height over the page are the steps J and K take.
const STRIP = 40;
const LINE_STRIPS = 2;

const KEYS = [
  { keys: ["j", "down"], label: "next letter", group: "Move", act: "next", footer: true },
  { keys: ["k", "up"], label: "previous letter", group: "Move", act: "prev" },
  { keys: ["J"], label: "scroll down", group: "Read", act: "lineDown", footer: true },
  { keys: ["K"], label: "scroll up", group: "Read", act: "lineUp" },
  { keys: ["ctrl-d"], label: "half page down", group: "Read", act: "down" },
  { keys: ["ctrl-u"], label: "half page up", group: "Read", act: "up" },
  { keys: ["e", "d"], label: "done", group: "Triage", act: "done", footer: true },
  { keys: ["z"], label: "undo", group: "Triage", act: "undo", footer: true },
  { keys: ["p"], label: "send to this session", group: "Go", act: "routeHere", footer: true },
  { keys: ["P"], label: "send to a session", group: "Go", act: "route" },
  { keys: ["n"], label: "send to a new session in dotfiles", group: "Go", act: "routeNew", footer: true },
  { keys: ["o", "enter"], label: "open in Drive", group: "Go", act: "open", footer: true },
  { keys: ["ctrl-r"], label: "reload", group: "Other", act: "reload" },
  { keys: ["?"], label: "all keys", group: "Other", act: "help", footer: true },
  { keys: ["q", "escape"], label: "close", group: "Other", act: "close" },
];
const KEY_LABEL = { down: "↓", up: "↑", enter: "↵", escape: "Esc", "ctrl-r": "⌃R", "ctrl-d": "⌃D", "ctrl-u": "⌃U" };

function keyName(e) {
  const m = e.modifiers ?? {};
  if (m.control) return "ctrl-" + e.key;
  if (m.platform) return "cmd-" + e.key;
  if (["down", "up", "enter", "escape"].includes(e.key)) return e.key;
  return e.key_char || e.key;
}

const errorText = (e) => String(e?.message ?? e);
const icon = (color, size) => svg("icons-juan/googledrive.svg").size(size).flex_none().text_color(color);
const title = (item) => item.name.replace(/\.[a-z0-9]{2,4}$/i, "");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function when(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  const time = pad(d.getHours()) + ":" + pad(d.getMinutes());
  if (d.toDateString() === new Date().toDateString()) return "Today " + time;
  const year = d.getFullYear() === new Date().getFullYear() ? "" : " " + d.getFullYear();
  return MONTHS[d.getMonth()] + " " + d.getDate() + year + " " + time;
}

export default class Letters extends View {
  init(_props, cx) {
    this.letters = createLetters(exec);
    const known = shared("letters.list");
    this.list = known?.files ?? [];
    this.more = known?.more ?? false; // Drive holds more than the list shows
    this.selId = this.list[0]?.id ?? null;
    this.touched = false; // until a key or a click, the newest letter stays selected
    this.away = new Set(); // letters marked done here, which a list read meanwhile may still hold
    this.previews = {}; // letter id → { path, width, height } | { error }
    this.fetching = false;
    this.listError = null;
    this.loading = false;
    this.help = false;
    this.note = null; // { text, level } in the footer until the next key
    this.undo = null; // { item, at } of the last letter marked done
    this.route = null; // { at } while the session picker is open
    this.handle = cx.focus_handle();
    this.helpSearch = new HelpSearch(this.handle);
    this.routeSearch = new PickerSearch(this.handle, {
      onChange: (_e, cx) => { if (this.route) this.route.at = -1; cx.notify(); },
      onSubmit: (_e, cx) => this.pickSession(cx),
    });
    this.listScroll = ScrollHandle.new();
    this.pageScroll = ScrollHandle.new();
    this.routeScroll = ScrollHandle.new();
    cx.timer.after(0, () => this.handle.focus());
    this.reload(cx);
  }

  // ---- Drive ----

  reload(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const { files, more } = await this.letters.list();
        this.more = more;
        this.setList(files.filter((f) => !this.away.has(f.id)));
        this.listError = null;
        // A new list brings new links, so a preview that failed gets another
        // try, and the copies of letters that left are pruned below.
        const kept = new Set([...files.map((f) => f.id), ...this.away]);
        for (const [id, p] of Object.entries(this.previews)) if (p.error || !kept.has(id)) delete this.previews[id];
        if (!this.touched || !this.item()) this.select(cx, this.list[0]?.id ?? null);
        this.fetchPreviews(cx);
        if (!more) prunePreviews([...kept]).catch(() => {});
      } catch (e) {
        this.listError = errorText(e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  // Keeps the list for the next time the dialog opens, and gives the notices
  // corner its count, unless Drive holds letters the list doesn't.
  setList(list) {
    this.list = list;
    setShared("letters.list", { files: list, more: this.more });
    setShared("notices.poke", { source: "letters", at: Date.now(), count: this.more ? undefined : list.length });
  }

  // Loads the selected letter's page, then its neighbours', one at a time.
  fetchPreviews(cx) {
    if (this.fetching) return;
    this.fetching = true;
    cx.spawn(async (cx) => {
      for (;;) {
        const i = this.index();
        const item = [this.list[i], this.list[i + 1], this.list[i - 1]].find((x) => x && !this.previews[x.id]);
        if (!item) break;
        try {
          this.previews[item.id] = await loadPreview(item);
        } catch (e) {
          this.previews[item.id] = { error: errorText(e) };
        }
        cx.notify();
      }
      this.fetching = false;
    });
  }

  // ---- Selection ----

  index() {
    return this.list.findIndex((x) => x.id === this.selId);
  }

  item() {
    return this.list[this.index()];
  }

  select(cx, id) {
    if (id !== this.selId) this.pageScroll.scroll_to_item(0);
    this.selId = id;
    const i = this.index();
    if (i >= 0) this.listScroll.scroll_to_item(i);
    this.fetchPreviews(cx);
    cx.notify();
  }

  move(cx, by) {
    if (!this.list.length) return;
    this.select(cx, this.list[Math.max(0, Math.min(this.list.length - 1, this.index() + by))].id);
  }

  scrollPage(strips) {
    const top = this.pageScroll.offset().y;
    const edge = strips > 0 ? Math.floor((top + this.pageScroll.viewport_size().height) / STRIP) - 1 : Math.ceil(top / STRIP);
    const last = Math.ceil(this.pageScroll.content_size().height / STRIP) - 1;
    this.pageScroll.scroll_to_item(Math.max(0, Math.min(last, edge + strips)));
  }

  halfPage() {
    return Math.max(1, Math.floor(this.pageScroll.viewport_size().height / STRIP / 2));
  }

  // ---- Triage ----

  flash(cx, text, level = "info") {
    this.note = { text, level };
    cx.notify();
  }

  // Takes the selected letter out of the list at once, selects the next one,
  // and puts it back if Drive refuses.
  done(cx) {
    const at = this.index();
    const item = this.list[at];
    if (!item) return;
    this.away.add(item.id);
    this.setList(this.list.filter((x) => x.id !== item.id));
    this.undo = { item, at };
    this.select(cx, this.list[Math.min(at, this.list.length - 1)]?.id ?? null);
    this.flash(cx, "Moved to Done · z undoes", "success");
    cx.spawn(async (cx) => {
      try {
        await this.letters.toDone(item.id);
      } catch (e) {
        this.putBack(cx, item, at);
        this.flash(cx, errorText(e), "error");
      }
    });
  }

  putBack(cx, item, at) {
    this.away.delete(item.id);
    if (!this.list.some((x) => x.id === item.id)) this.setList([...this.list.slice(0, at), item, ...this.list.slice(at)]);
    this.select(cx, item.id);
  }

  undoLast(cx) {
    const u = this.undo;
    if (!u) return this.flash(cx, "Nothing to undo");
    this.undo = null;
    this.putBack(cx, u.item, u.at);
    this.flash(cx, "Back in Letters", "success");
    cx.spawn(async (cx) => {
      try {
        await this.letters.toWaiting(u.item.id);
      } catch (e) {
        this.flash(cx, errorText(e), "error");
      }
    });
  }

  // ---- Sending to a session ----

  // The one line a session gets. Scans are named by the time they were made,
  // so the session, which reads the letter, gives it a name that can be found.
  prompt(item) {
    const file = "/tmp/letter-" + item.id + (item.name.match(/\.[a-z0-9]{2,4}$/i)?.[0] ?? "");
    return 'Read the letter "' + item.name + '" from my Google Drive and help me deal with it: gog drive download ' + item.id + " --out " + file +
      '. If its name doesn\'t say what it is, rename it to "<letter date as YYYY-MM-DD> <sender> <subject>" with its extension: gog drive rename ' + item.id + " <name>";
  }

  routeRows() {
    const rows = pickerRows(newSessionStarts(), this.routeSearch.value());
    if (this.route.at < 0 || !rows[this.route.at]) {
      this.route.at = settle(rows);
      this.routeScroll.scroll_to_item(Math.max(0, this.route.at));
    }
    return rows;
  }

  openRoute(cx) {
    if (!this.item()) return;
    this.route = { at: -1 };
    this.routeSearch.reset();
    cx.notify();
  }

  // p: the session you are in.
  routeHere(cx) {
    const item = this.item();
    if (!item) return;
    const row = currentSession();
    if (!row) return this.flash(cx, "No session in this tab: P picks one", "error");
    this.sendTo(cx, row, this.prompt(item));
  }

  // n: a new session in the dotfiles space on this Mac; the home mod makes the space first when it isn't open.
  routeNew() {
    const item = this.item();
    if (!item) return;
    openOverlay({ mod: "home", props: { task: this.prompt(item) }, kind: "popup", width: 1, height: 1, frame: "none" });
    closeOverlay(props().overlay);
  }

  pickSession(cx, i = this.route?.at) {
    const item = this.item();
    const row = this.routeRows()[i];
    if (!item || !row || (row.kind !== "session" && row.kind !== "start")) return;
    const text = this.prompt(item);
    this.route = null;
    this.routeSearch.reset();
    if (row.kind === "session") return this.sendTo(cx, row, text);
    openOverlay({ mod: "new-pi", props: { space: row.value.id, folder: row.value.folder, task: text }, kind: "popup", width: 1, height: 1, frame: "none" });
    closeOverlay(props().overlay);
  }

  // Once the session has the letter, the dialog closes and the session shows.
  sendTo(cx, row, text) {
    if (row.agent.status === "blocked") return this.flash(cx, row.name + " needs you first: answer it, then send", "error");
    this.flash(cx, "Sending to " + row.name + "…");
    cx.spawn(async (cx) => {
      try {
        await deliver(row, text);
        run("pane.focus", { pane: row.agent.pane });
        closeOverlay(props().overlay);
      } catch (e) {
        this.flash(cx, errorText(e), "error");
      }
    });
  }

  // ---- Keys ----

  // Escape is Herdr's overlay.close binding, which runs before key handlers.
  // While the session picker or the help sheet is open, the root takes that
  // action and goes back one step; otherwise it closes the dialog.
  back(cx) {
    if (this.route) {
      if (!this.routeSearch.stop()) this.route = null;
    } else if (this.help && !this.helpSearch.stop()) this.help = false;
    cx.notify();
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
    if (this.route) {
      const act = pickerKey(this.routeSearch, k);
      if (this.routeSearch.active && !act.move) return;
      cx.stop_propagation();
      if (act.search) this.routeSearch.start();
      else if (act.pick) return this.pickSession(cx);
      else if (act.move) {
        this.route.at = movePick(this.routeRows(), this.route.at, act.move);
        this.routeScroll.scroll_to_item(this.route.at);
      } else return;
      return cx.notify();
    }
    const entry = KEYS.find((x) => x.keys.includes(k));
    if (!entry) return;
    cx.stop_propagation();
    this.touched = true;
    this.note = null;
    cx.notify();
    switch (entry.act) {
      case "next": return this.move(cx, 1);
      case "prev": return this.move(cx, -1);
      case "lineDown": return this.scrollPage(LINE_STRIPS);
      case "lineUp": return this.scrollPage(-LINE_STRIPS);
      case "down": return this.scrollPage(this.halfPage());
      case "up": return this.scrollPage(-this.halfPage());
      case "done": return this.done(cx);
      case "undo": return this.undoLast(cx);
      case "routeHere": return this.routeHere(cx);
      case "route": return this.openRoute(cx);
      case "routeNew": return this.routeNew();
      case "open": {
        const item = this.item();
        if (item) exec("open", [item.webViewLink]).catch(() => {});
        return;
      }
      case "reload": return this.reload(cx);
      case "help": this.helpSearch.reset(); this.help = true; return;
      case "close": return closeOverlay(props().overlay);
    }
  }

  // ---- Drawing ----

  keyChip(t, k) {
    return div().flex_none().px(5).h(18).rounded(4).bg(t.raised).text_color(t.foreground).text_size(11).flex().items_center().child(KEY_LABEL[k] ?? k);
  }

  renderList(t) {
    const rows = this.list.map((item) => {
      const on = item.id === this.selId;
      return v_flex().id("letter-" + item.id).flex_none().gap(3).pl(12).pr(12).py(9).rounded(8)
        .border_l_2().border_color(on ? t.accent : t.popover)
        .when(on, (el) => el.bg(t.raised))
        .on_click((_e, cx) => { this.touched = true; this.select(cx, item.id); this.handle.focus(); })
        .child(div().truncate().text_color(on ? t.foreground : t.muted).child(title(item)))
        .child(div().text_size(11.5).text_color(t.dim).child(when(item.createdTime)));
    });
    return v_flex().id("letter-list").w(300).flex_none().h_full().gap(2).overflow_y_scrollbar().track_scroll(this.listScroll).children(rows);
  }

  renderPage(preview) {
    const height = PAGE_WIDTH * preview.height / preview.width;
    const strips = Array.from({ length: Math.ceil(height / STRIP) }, (_, i) => div().flex_none().w_full().h(Math.min(STRIP, height - i * STRIP))
      .when(i === 0, (el) => el.relative().child(h_flex().absolute().top(0).left(0).w_full().justify_center()
        .child(image(preview.path).flex_none().w(PAGE_WIDTH).h(height)))));
    return v_flex().id("page").flex_1().min_h(0).w_full().overflow_y_scrollbar().track_scroll(this.pageScroll).children(strips);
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
      .child(div().text_size(11.5).text_color(t.dim).child("Done moves the file to Letters/Done in Drive. Sending a letter to a session leaves it here. / searches the keys; any other key closes this."));
  }

  renderDetail(t) {
    const detail = v_flex().flex_1().min_w(0).h_full().gap(12).px(20).pt(16).pb(12).rounded(10).bg(t.background).border_1().border_color(t.border);
    const centered = (el, text, note, color = t.dim) => el.items_center().justify_center().gap(6)
      .child(icon(color, 28))
      .child(div().text_size(18).font_semibold().text_color(t.foreground).child(text))
      .when(!!note, (el) => el.child(div().max_w(560).text_size(12).text_color(t.dim).child(note)));
    if (this.help) return detail.child(this.renderHelp(t));
    const item = this.item();
    if (this.route && item) {
      return detail.child(renderPicker(t, this.routeRows(), this.route.at, {
        title: "Send to a session",
        subtitle: title(item),
        footer: this.routeSearch.active ? "↑↓ or ⌃j/⌃k choose · ↵ sends the letter · Esc clear search" : "j/k choose · / search · ↵ sends the letter · Esc back",
        scroll: this.routeScroll,
        search: this.routeSearch,
        onPick: (i, cx) => this.pickSession(cx, i),
      }));
    }
    if (!item) {
      if (this.listError) return centered(detail, "Couldn't load the letters", this.listError + " · ⌃R retries", t.ansi1);
      return this.loading ? centered(detail, "Loading…") : centered(detail, "No letters waiting", null, t.ansi2);
    }
    const preview = this.previews[item.id];
    const body = () => {
      if (preview?.path) return this.renderPage(preview);
      const box = v_flex().flex_1().min_h(0);
      return preview ? centered(box, "No preview", preview.error + " · ⌃R retries · o opens it in Drive") : centered(box, "Loading…");
    };
    return detail
      .child(div().flex_none().truncate().text_size(15).font_semibold().text_color(t.foreground).child(title(item)))
      .child(body());
  }

  renderFooter(t) {
    const note = this.note ?? (this.listError && this.list.length ? { text: this.listError, level: "error" } : null);
    return h_flex().flex_none().gap(12).items_center().pt(2)
      .children(KEYS.filter((k) => k.footer).map((k) => h_flex().gap(5).items_center().child(this.keyChip(t, k.keys[0])).child(div().text_size(11.5).text_color(t.muted).child(k.label))))
      .child(div().flex_1())
      .when(!!note, (el) => el.child(div().max_w(520).truncate().text_size(11.5)
        .text_color({ error: t.ansi1, success: t.ansi2 }[note.level] ?? t.muted).child(note.text)));
  }

  render() {
    const t = theme();
    return v_flex()
      .id("letters")
      .track_focus(this.handle)
      .when(Boolean(this.route || this.help), (el) => el.on_action("overlay.close", (_e, cx) => {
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
        .child(icon(t.accent, 16))
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Letters"))
        .when(this.list.length > 0, (el) => el.child(h_flex().flex_none().px(7).h(18).rounded(9).bg(t.accent).text_color(t.accent_foreground).text_size(11).items_center()
          .child(this.list.length + (this.more ? "+" : "") + " waiting")))
        .child(div().flex_1())
        .when(this.loading, (el) => el.child(div().text_size(11.5).text_color(t.dim).child("refreshing…"))))
      .child(h_flex().flex_1().min_h(0).gap(12).child(this.renderList(t)).child(this.renderDetail(t)))
      .child(this.renderFooter(t));
  }
}
