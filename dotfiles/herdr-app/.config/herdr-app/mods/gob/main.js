import { View, div } from "gpui-kit";
import { exec, focused, home, notify, openOverlay, closeOverlay, props, spaces } from "herdr";

export default class Gob extends View {
  init(_props, cx) {
    const { overlay } = props() ?? {};
    cx.spawn(async () => {
      try {
        const f = focused();
        const space = spaces().find((s) => s.id === f?.space);
        const machine = space?.machine ?? null;
        // The folder whose jobs the workbench sidebar lists.
        const folder = f?.cwd || space?.folder || (machine ? null : home());
        const args = ["run", "--json", "--bg", "--no-parent", "--rm"];
        if (machine) args.push("--on", machine);
        if (folder) args.push("--cwd", folder);
        const r = await exec("hc", [...args, "--", "gob", "tui"]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        let { address } = JSON.parse(r.stdout);
        if (machine && !address.includes("/")) address = `${machine}/${address}`;
        // Close this launcher first: closing it after the dialog opens hands the
        // keyboard to the dialog's frame instead of its terminal.
        if (overlay) closeOverlay(overlay);
        openOverlay({ kind: "dialog", width: 0.8, height: 0.8, layout: { type: "block", content: { terminal: address } } });
      } catch (e) {
        notify({ title: "Jobs", body: String(e), level: "error" });
        if (overlay) closeOverlay(overlay);
      }
    });
  }

  render() {
    return div();
  }
}
