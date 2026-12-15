// Opens a project's space through `dev herdr session`, the one place that
// starts project sessions: tabs 1 "nvim" (nvim-server), 2 "deltoids", then pi,
// reusing the project's space and putting back a missing nvim or deltoids tab.
// The projects picker and the GitHub inbox open this mod with props
// {folder, machine?, task?, label?, open?}: task and label go to pi, and open
// only shows an existing space, starting pi just in a new one. It closes itself.

import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify } from "herdr";

export default class NewSpace extends View {
  init(_props, cx) {
    const { folder, machine, task, label, open, overlay } = props() ?? {};
    const argv = ["herdr", "session",
      ...(machine ? [`--machine=${machine}`] : []),
      ...(task ? [`--task=${task}`] : []),
      ...(label ? [`--label=${[label].flat().filter(Boolean).join(" ")}`] : []),
      ...(open ? ["--open"] : []),
      "--", folder];
    cx.spawn(async () => {
      const r = await exec("dev", argv).catch((e) => ({ code: 1, stderr: String(e.message ?? e) }));
      if (r.code !== 0) notify({ title: "Could not open the project", body: (r.stderr || r.stdout).trim(), level: "error" });
      if (overlay) closeOverlay(overlay);
    });
  }

  render() {
    return div();
  }
}
