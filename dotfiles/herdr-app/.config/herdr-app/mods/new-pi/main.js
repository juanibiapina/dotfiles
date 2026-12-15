// Starts pi, then closes itself: with props {space, folder?} a tab named "pi"
// in that space (home, notes, mail, linear, the inbox, move), without props
// (ctrl-space i) a tab in the active space in its folder, and with
// {newSpace: true, folder?, machine?, name?} a new space whose only tab is pi,
// for the home and notes spaces only. A project space starts through
// new-space (`dev herdr session`), which builds the same pi argv. `name` names the tab (default
// "pi"), `args` go to pi before the task (move passes --fork), a `task` prop becomes pi's first message,
// and a `label` prop (`key=value`, or a list of them) goes on pi's terminal
// before pi starts: the inbox links a GitHub thread to the session this way
// (see mods/inbox/routing.js, whose startArgv does the same).
//
// Herdr runs argv as `zsh -lic '"$@"; exec "$0" -li' zsh <argv>`, which drops
// into a shell when the program ends. Starting argv with `exec` replaces that
// wrapper, so exiting pi (ctrl+d) closes the tab, as in tmux.

import { View, div } from "gpui-kit";
import { run, props, spaces, closeOverlay } from "herdr";

export default class NewPi extends View {
  init() {
    const { space, newSpace, machine, name, args = [], task, label, overlay } = props() ?? {};
    const folder = props()?.folder || (newSpace ? null : spaces().find((s) => (space ? s.id === space : s.active))?.folder);
    const argv = ["exec", "zsh", "-c",
      'h=$(command -v hc || echo "$HOME/.local/bin/hc"); [ -n "$1" ] && [ -n "$HC_TERMINAL_ID" ] && "$h" label "$HC_TERMINAL_ID" ${=1} >/dev/null 2>&1; shift; exec ${CODING_AGENT:-pi} "$@"',
      "zsh", [label ?? []].flat().filter(Boolean).join(" "), ...args, ...(task ? [task] : [])];
    const at = folder ? { folder } : {};
    if (newSpace) run("space.new", { ...(machine ? { machine } : {}), ...(name ? { name } : {}), ...at, tab: "pi", argv });
    else run("tab.new", { name: name || "pi", argv, space, ...at });
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}
