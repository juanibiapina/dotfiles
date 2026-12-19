// Herdr can't look up an overlay, and focus can't tell either: after the
// prefix popup closes, focused() reports the pane under the dialog. So the
// dialog carries a copy of this mod with no height that keeps the dialog's id
// in globalThis while it lives (close() runs when the dialog goes). globalThis
// is shared by this mod's copies, survives a mod reload and starts empty with
// the app.

import { View, div } from "gpui-kit";
import { checking, hc as runHc, home, notify, openOverlay, closeOverlay, props } from "herdr";

const LABEL = "juan.notes=nvim";

async function hc(args) {
  const r = await runHc(args);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
  return JSON.parse(r.stdout);
}

async function notesTerminal() {
  const { terminals } = await hc(["ls", "--json", "--label", LABEL]);
  if (terminals.length) return terminals[0].address;
  const { address } = await hc(["run", "--json", "--bg", "--no-parent", "--rm", "--label", LABEL,
    "--cwd", `${home()}/Sync/notes`, "--", "login-exec", "nvim", "index.md"]);
  return address;
}

export default class Notes extends View {
  init(_props, cx) {
    const { overlay, watch } = props() ?? {};
    if (watch) {
      this.dialog = overlay;
      globalThis.notesDialog = overlay;
      return;
    }
    if (checking()) return;
    const done = () => { if (overlay) closeOverlay(overlay); };
    if (globalThis.notesDialog) {
      closeOverlay(globalThis.notesDialog);
      globalThis.notesDialog = null;
      return done();
    }
    cx.spawn(async () => {
      const address = await notesTerminal().catch((e) => { notify({ title: "Notes", body: String(e), level: "error" }); });
      // Close this launcher first: closing it after the dialog opens hands the
      // keyboard to the dialog's frame instead of its terminal.
      done();
      if (!address) return;
      openOverlay({
        kind: "dialog", width: 0.8, height: 0.8,
        layout: { type: "column", children: [
          { type: "block", size: { px: 0 }, content: { mod: "notes", props: { watch: true } } },
          { type: "block", content: { terminal: address } },
        ] },
      });
    });
  }

  async close() {
    if (this.dialog && globalThis.notesDialog === this.dialog) globalThis.notesDialog = null;
  }

  render() {
    return div();
  }
}
