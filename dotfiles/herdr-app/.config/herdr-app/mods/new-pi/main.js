// Like tmux's prefix-i: a new tab named "pi" running $CODING_AGENT.
// Key actions can't pass argv, so ctrl-space i opens this mod, which
// starts the tab and closes itself. With props {space, folder} it starts pi
// in that space, and with {newSpace: true, folder?, machine?} it makes a new
// space whose only tab is pi, like a tmux session (new-space, the projects
// picker and the inbox). Without props it starts in the active space's folder,
// like a tmux session's directory. A `task` prop becomes pi's first message,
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
    const { space, newSpace, machine, task, label, overlay } = props() ?? {};
    const folder = props()?.folder || (newSpace ? null : spaces().find((s) => (space ? s.id === space : s.active))?.folder);
    const argv = ["exec", "zsh", "-c",
      'h=$(command -v hc || echo "$HOME/.local/bin/hc"); [ -n "$1" ] && [ -n "$HC_TERMINAL_ID" ] && "$h" label "$HC_TERMINAL_ID" ${=1} >/dev/null 2>&1; shift; exec ${CODING_AGENT:-pi} "$@"',
      "zsh", [label ?? []].flat().filter(Boolean).join(" "), ...(task ? [task] : [])];
    const at = folder ? { folder } : {};
    if (newSpace) run("space.new", { ...(machine ? { machine } : {}), ...at, tab: "pi", argv });
    else run("tab.new", { name: "pi", argv, ...(space ? { space } : {}), ...at });
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}
