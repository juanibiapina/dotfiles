// The sheet behind the round +: pick where pi starts, on any connected machine,
// like desktop's project picker (ctrl-space N). A place with an open space gets
// a new tab in it; any other gets a new space.
//
// Shared state: "sessions.projects" (each machine's last list, so the sheet
// opens full and then refreshes) and "sessions.recent" (keys of the last places).

import { View, div, h_flex, v_flex, svg, icon, input } from "herdr-ui";
import { spaces, machines, theme, exec, run, closeOverlay, notify, props, shared, setShared } from "herdr";
import { homeMachine, isFactory, isHome, startIn } from "./home.js";
import { LIST_ARGV, parseList } from "./projects.js";
import { placesOf, sectionsOf, remember } from "./rows.js";

const LISTS = "sessions.projects";
const RECENT = "sessions.recent";

const connected = () => {
  const def = homeMachine();
  return machines().filter((m) => m.state === "connected").map((m) => m.name)
    .sort((a, b) => (a === def ? 0 : 1) - (b === def ? 0 : 1) || a.localeCompare(b));
};

export default class NewSession extends View {
  init(_props, cx) {
    this.query = "";
    this.machine = null; // null: every machine
    this.starting = null;
    this.loads = {}; // machine → "loading" | "done" | what went wrong
  }

  // Reads each machine once it is connected, also one that connects while the sheet shows.
  load(cx, machine) {
    this.loads[machine] = "loading";
    cx.spawn(async (cx) => {
      try {
        const r = await exec(...LIST_ARGV, { on: machine });
        if (r.code !== 0) throw new Error(r.stderr.trim() || "no ~/workspace");
        const list = parseList(r.stdout);
        const lists = shared(LISTS) ?? {};
        if (JSON.stringify(lists[machine]) !== JSON.stringify(list)) setShared(LISTS, { ...lists, [machine]: list });
        this.loads[machine] = "done";
      } catch (e) {
        this.loads[machine] = e.message;
      }
      cx.notify();
    });
  }

  start(place, cx) {
    if (this.starting) return;
    this.starting = place.key;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await startIn({ space: place.space, machine: place.machine, folder: place.folder });
        setShared(RECENT, remember(shared(RECENT) ?? [], place.key));
        closeOverlay(props().overlay);
      } catch (e) {
        notify({ title: `Could not start pi in ${place.name}`, body: e.message, level: "error" });
        this.starting = null;
        cx.notify();
      }
    });
  }

  row(t, place, { showMachine, first }) {
    const busy = this.starting === place.key;
    return h_flex().id(place.key).min_h(48).px(12).gap(8).items_center().rounded(10)
      .when(first, (el) => el.bg(t.raised))
      .when(Boolean(this.starting) && !busy, (el) => el.opacity(0.4))
      .on_click((_e, cx) => this.start(place, cx))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(16).text_color(t.foreground).child(place.name))
        .when(Boolean(place.owner), (el) => el.child(div().truncate().text_size(12).text_color(t.muted).child(place.owner))))
      .when(Boolean(place.space), (el) => el.child(div().text_size(12).text_color(t.accent).child("open")))
      .when(showMachine, (el) => el.child(div().text_size(12).text_color(t.muted).child(place.machine)))
      .when(busy, (el) => el.child(svg("icons/ui/spinner.svg").size(18).text_color(t.foreground).spin(900)));
  }

  chip(t, machine) {
    const on = this.machine === machine;
    return h_flex().id(`on-${machine ?? "all"}`).h(44).px(14).rounded_full().items_center().bg(on ? t.accent : t.raised)
      .on_click((_e, cx) => { this.machine = machine; cx.notify(); })
      .child(div().text_size(14).font_medium().text_color(on ? t.accent_foreground : t.foreground).child(machine ?? "All"));
  }

  render(cx) {
    const t = theme();
    const names = connected();
    for (const name of names) if (!this.loads[name]) this.load(cx, name);
    if (this.machine && !names.includes(this.machine)) this.machine = null;
    const scope = this.machine ? [this.machine] : names;

    const lists = shared(LISTS) ?? {};
    const places = placesOf({ machines: scope, lists, spaces: spaces().filter((s) => !isFactory(s)) });
    // Until other places push it down, dotfiles on the definition machine stays one tap away.
    const home = places.find((p) => p.machine === homeMachine() && isHome(p));
    const recent = shared(RECENT) ?? [];
    const sections = sectionsOf(places, { recent: home && !recent.includes(home.key) ? [...recent, home.key] : recent, query: this.query });
    const filtering = Boolean(this.query.trim());
    const best = filtering ? sections[0]?.rows[0] : null;

    const status = scope.map((name) => {
      const load = this.loads[name];
      if (load === "loading") return lists[name] ? null : `Reading projects on ${name}…`;
      return load === "done" ? null : `Could not read projects on ${name}: ${load}`;
    }).filter(Boolean);
    const note = (id, text) => div().id(id).px(12).py(12).text_size(14).text_color(t.muted).child(text);

    return v_flex().w_full().h(600).px(4)
      .child(div().px(12).pb(10).text_size(17).font_bold().text_color(t.foreground).child("Start pi in"))
      .child(h_flex().mx(8).px(12).gap(8).items_center().rounded(10).border(1).border_color(t.input).bg(t.background)
        .child(icon("search").size(18).text_color(t.muted))
        .child(input("query").flex_1().h(46).placeholder("Search projects and spaces").text_size(16).text_color(t.foreground)
          .on_change((e, cx) => { this.query = e.text; cx.notify(); })
          .on_submit((_e, cx) => { if (best) this.start(best, cx); })))
      .when(names.length > 1, (el) => el.child(h_flex().px(8).pt(10).gap(8).overflow_x_scroll().flex_none()
        .children([null, ...names].map((name) => this.chip(t, name)))))
      .child(v_flex().id("places").flex_1().min_h(0).mt(6).overflow_y_scroll()
        .children(sections.map(({ title, rows }) => v_flex().id(`section-${title ?? "matches"}`)
          .when(Boolean(title), (el) => el.child(div().px(12).pt(14).pb(4).text_size(13).font_semibold().text_color(t.muted).child(title)))
          .children(rows.map((p) => this.row(t, p, { showMachine: names.length > 1 && !this.machine && title !== p.machine, first: p === best })))))
        .when(!names.length, (el) => el.child(note("offline", "No machine is connected.")))
        .when(filtering && !sections.length && !status.length, (el) => el.child(note("none", "Nothing matches.")))
        .children(status.map((text) => note(text, text)))
        // The keyboard covers the sheet's end while searching.
        .child(div().id("end").h(filtering ? 320 : 16)));
  }
}
