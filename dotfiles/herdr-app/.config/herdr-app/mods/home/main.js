// The home space, where agent sessions start, is the dotfiles project space on
// this Mac. ctrl-space I opens this mod, and mail's, linear's, zero's and letters' n open
// it with a `task` prop for pi's first message. It hands off to new-space, which
// runs `dev herdr session` to make or complete the space and start pi in it.

import { View, div } from "gpui-kit";
import { home, props, openOverlay, closeOverlay } from "herdr";

const FOLDER = "workspace/juanibiapina/dotfiles"; // under the home folder

export default class Home extends View {
  init() {
    const { overlay, task } = props() ?? {};
    openOverlay({ mod: "new-space", props: { folder: `${home()}/${FOLDER}`, task }, kind: "popup", width: 1, height: 1, frame: "none" });
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}
