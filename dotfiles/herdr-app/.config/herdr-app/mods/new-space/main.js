// cmd-n: a new space whose only tab is pi (new-pi with newSpace). Keys can't
// pass props, so this mod hands them to new-pi.

import { View, div } from "gpui-kit";
import { props, openOverlay, closeOverlay } from "herdr";

export default class NewSpace extends View {
  init() {
    const { overlay } = props() ?? {};
    openOverlay({ mod: "new-pi", props: { newSpace: true }, kind: "popup", width: 1, height: 1, frame: "none" });
    if (overlay) closeOverlay(overlay);
  }

  render() {
    return div();
  }
}
