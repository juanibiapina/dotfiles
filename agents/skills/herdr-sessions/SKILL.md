---
name: herdr-sessions
description: Starts pi sessions in the Herdr window and opens project spaces there with `dev herdr session`. Use when asked to start a session, open a space, open a project in Herdr, or hand a task to a new agent in a repo.
---

# Herdr sessions

`dev herdr session` is the one way to start a session in a project. It gives the project's space its full layout: tab 1 nvim (`nvim-server`), tab 2 deltoids, then pi. It reuses the project's open space, puts back a missing nvim or deltoids tab without touching running terminals, and starts pi in a new tab. The home repo keeps its pi-only space.

```bash
dev herdr session ~/workspace/<owner>/<repo>                        # pi in the project's space
dev herdr session --task "<first message>" ~/workspace/<owner>/<repo>
dev herdr session --background --task "..." <folder>                # leave the screen as it is
dev herdr session --machine=<machine> <absolute folder>             # a space on another machine
dev herdr session --open <folder>                                   # show the project; pi only in a new space
```

It prints `{"space", "terminal"}`; watch pi with `hc read <terminal>`. Use `--background` unless the request is to show the session. It needs the Herdr window on this Mac, so run it from a Mac.

Raw `herdr-app do space.new` or `tab.new` with pi skips the nvim and deltoids tabs, so leave those for non-project tabs. Background workers that need no tab (the `develop` and `factory` pipelines) still start with `hc run`.
