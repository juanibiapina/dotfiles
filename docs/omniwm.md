# Testing GUI apps in the OmniWM sandbox

Workspace 91, named `sandbox`, holds the windows of apps under test, out of Juan's way. Keep them windowed: full screen covers every workspace.

1. Start the app the way its repo provides, such as `./app.sh --test` in reel or `dev herdr sandbox start` for Herdr. The Herdr sandbox takes focus while it starts, then gives it back.
2. If the repo provides none, make a copy of the app with its own bundle id. Add an `appRules` entry that assigns that id to `"91"` in `~/workspace/juanibiapina/dotfiles/dotfiles/omniwm/.config/omniwm/settings.luau`, as for `com.juanibiapina.reeltest`, and commit it there. OmniWM loads the file on save. Then start the copy with `open -g`.
3. Before you use the window, check that `windowRestoreCatalog` in `~/.local/state/omniwm/runtime-state.json` lists the test app's `pid` with `workspaceName` `91`. Match the pid, because a test app can share its bundle id with the app Juan uses, as Herdr's does. The move can take a few seconds. `omniwmctl` doesn't work, because IPC is off. If the window isn't on 91, quit the test app and find out why.
