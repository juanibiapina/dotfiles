// ctrl-space I: the home mod on mini. mod.open passes no props, so this mod
// opens home with machine "mini" and closes itself.

import { View, div } from "gpui-kit";
import { props, openOverlay, closeOverlay } from "herdr";

export default class HomeMini extends View {
  init() {
    openOverlay({ mod: "home", props: { machine: "mini" }, kind: "popup", width: 1, height: 1, frame: "none" });
    const { overlay } = props() ?? {};
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}
