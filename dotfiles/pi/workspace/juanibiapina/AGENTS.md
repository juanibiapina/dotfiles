# Juan's rules for his own repos

These are Juan's personal rules for the repos under this folder. Where they differ from a repo's own `AGENTS.md`, follow these.

- Juan keeps working on his Mac while you test, so run a GUI app under test in the OmniWM `sandbox` workspace (91), without taking focus, and windowed, since full screen covers every workspace.
  - Start it the way its repo provides, such as `./app.sh --test` in reel or `dev herdr sandbox start` for Herdr.
  - If its repo provides none, make a copy with its own bundle id. Add an `appRules` entry that assigns that id to `"91"` in `~/workspace/juanibiapina/dotfiles/dotfiles/omniwm/.config/omniwm/settings.luau`, as for `com.juanibiapina.reeltest`; OmniWM loads it on save. Only then start the copy, in the background with `open -g`.
  - Either way, before you use the window, check that `windowRestoreCatalog` in `~/.local/state/omniwm/runtime-state.json` has it with `workspaceName` `91`. The move can take a few seconds, and bundle ids there are in lowercase. `omniwmctl` can't tell you, because its IPC is off. If the window isn't on 91, quit the test app and find out why.
- Quitting, relaunching or focusing an app Juan uses interrupts his work, so do it only when he asked for it, or once, in the background, when a change to window rules can't be tested any other way. Say in the report what you quit or relaunched.
