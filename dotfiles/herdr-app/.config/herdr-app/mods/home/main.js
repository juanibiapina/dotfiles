// The home space, where agent sessions start: ctrl-space I opens this mod,
// which starts a pi tab (new-pi) in the space whose folder is
// ~/workspace/juanibiapina/home on this Mac and goes there. When there is none,
// it makes one named "home" whose first tab is pi. It closes when its last pi
// ends, since a space closes with its last tab. A `task` prop (mail's and
// linear's n) becomes pi's first message.

import { View, div } from "gpui-kit";
import { spaces, run, exec, home, notify, props, openOverlay, closeOverlay } from "herdr";

const NAME = "home";
const FOLDER = "workspace/juanibiapina/home"; // under the home folder

export default class Home extends View {
  init(_props, cx) {
    const { overlay, task } = props() ?? {};
    const folder = `${home()}/${FOLDER}`;
    const newPi = (p) => openOverlay({ mod: "new-pi", props: { ...p, task }, kind: "popup", width: 1, height: 1, frame: "none" });
    cx.spawn(async () => {
      const r = await exec("test", ["-d", folder]);
      if (r.code !== 0) notify({ title: "No home repo", body: `Clone juanibiapina/home to ~/${FOLDER}`, level: "error" });
      else {
        const space = spaces().find((s) => !s.machine && s.folder === folder);
        if (space) {
          run("space.select", { id: space.id });
          newPi({ space: space.id, folder });
        } else {
          newPi({ newSpace: true, name: NAME, folder });
        }
      }
      if (overlay) closeOverlay(overlay);
    });
  }

  render() {
    return div();
  }
}
