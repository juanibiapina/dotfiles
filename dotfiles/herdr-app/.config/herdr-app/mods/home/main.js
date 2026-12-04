// The home space, where agent sessions start: ctrl-space i opens this mod,
// which starts a pi tab (new-pi) in the space whose folder is
// ~/workspace/juanibiapina/home on this Mac and goes there. When there is none,
// it makes one named "home" whose first tab is pi. Like every space, it closes
// when its last pi ends (workbench). A `task` prop (linear's n) becomes pi's
// first message, and a `machine` prop (home-mini, ctrl-space I) does the same
// on that machine.

import { View, div } from "gpui-kit";
import { spaces, run, exec, home, notify, props, openOverlay, closeOverlay } from "herdr";

const NAME = "home";
const FOLDER = "workspace/juanibiapina/home"; // under the home folder

export default class Home extends View {
  init(_props, cx) {
    const { overlay, task, machine } = props() ?? {};
    const done = () => { if (overlay) closeOverlay(overlay); };
    const newPi = (p) => openOverlay({ mod: "new-pi", props: { ...p, task }, kind: "popup", width: 1, height: 1, frame: "none" });
    const start = (folder) => {
      const space = spaces().find((s) => (s.machine || null) === (machine || null) && s.folder === folder);
      if (space) {
        run("space.select", { id: space.id });
        newPi({ space: space.id, folder });
      } else {
        newPi({ newSpace: true, ...(machine ? { machine } : {}), name: NAME, folder });
      }
    };
    cx.spawn(async () => {
      const r = machine
        ? await exec("sh", ["-c", 'cd "$HOME/$1" && pwd', "sh", FOLDER], { on: machine }).catch((e) => ({ code: 1, stderr: e.message }))
        : await exec("test", ["-d", `${home()}/${FOLDER}`]);
      if (r.code !== 0) notify({ title: "No home repo", body: r.stderr?.trim() || `Clone juanibiapina/home to ~/${FOLDER}${machine ? ` on ${machine}` : ""}`, level: "error" });
      else start(machine ? r.stdout.trim() : `${home()}/${FOLDER}`);
      done();
    });
  }

  render() {
    return div();
  }
}
