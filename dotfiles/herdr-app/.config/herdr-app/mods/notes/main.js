// The notes space on mini, like `dev notes` with its own tmux socket:
// ctrl-space o opens this mod, which goes to the space named "notes" on mini
// (or back to the previous session when already there) and closes itself.
// When mini has no notes space, it makes one in ~/Sync/notes there whose only
// tab is pi (new-pi); ctrl-space f opens the session's nvim there. The phone's
// Notes tab lists the same space. With a `task` prop (mail's n), it starts pi
// on that task in the space instead, making the space first when needed.
//
// workbench hides it unless it is active; the session picker lists it.

import { View, div } from "gpui-kit";
import { spaces, run, exec, notify, props, openOverlay, closeOverlay } from "herdr";

const MACHINE = "mini";
const NAME = "notes";
const FOLDER = "Sync/notes"; // under the home on MACHINE

export default class Notes extends View {
  init(_props, cx) {
    const { overlay, task } = props() ?? {};
    const done = () => { if (overlay) closeOverlay(overlay); };
    const newPi = (p) => openOverlay({ mod: "new-pi", props: { ...p, task }, kind: "popup", width: 1, height: 1, frame: "none" });
    const space = spaces().find((s) => s.machine === MACHINE && s.named && s.name === NAME);
    if (space && task) {
      run("space.select", { id: space.id });
      newPi({ space: space.id, folder: space.folder });
      return done();
    }
    if (space) {
      if (space.active) run("workbench.last");
      else run("space.select", { id: space.id });
      return done();
    }
    cx.spawn(async () => {
      const r = await exec("sh", ["-c", 'cd "$HOME/$1" && pwd', "sh", FOLDER], { on: MACHINE }).catch((e) => ({ code: 1, stderr: e.message }));
      if (r.code !== 0) notify({ title: "Could not open notes", body: r.stderr.trim() || `no ~/${FOLDER} on ${MACHINE}`, level: "error" });
      else newPi({ newSpace: true, machine: MACHINE, name: NAME, folder: r.stdout.trim() });
      done();
    });
  }

  render() {
    return div();
  }
}
