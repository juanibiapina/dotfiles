# AGENTS.md

Juan's dotfiles for the macOS and NixOS hosts in `nix/hosts/`. Nix flakes with Home Manager and nix-darwin configure the systems; GNU Stow links the packages under `dotfiles/`.

- Hosts reach each other over Tailscale with `ssh <host>`. A Mac whose SSH times out is asleep: `dev power wake <host>` waits for its next background wake (up to 15 minutes) and keeps it awake; `dev power sleep <host>` lets it sleep again when the work is done.
- Apply every change with `gob run make`. Stage new files first: the flake only sees files tracked by git.
- A Stow package mirrors `$HOME`: `dotfiles/git/.gitconfig` becomes `~/.gitconfig`. A `.skipstow` file excludes a package.
- Homebrew software for every Mac goes in `nix/modules/macos/system.nix`; for one Mac, in `nix/hosts/<host>/configuration.nix`.
- `dev` commands live in `cli/libexec/`, named in lowercase with hyphens, with this header:

  ```bash
  #!/usr/bin/env bash
  #
  # Summary: Brief one-line description
  #
  # Usage: {cmd} [options] <arguments>

  set -e

  declare -A args="($_DEV_ARGS)"
  # Access: ${args[argname]}
  ```

  A command can also be TypeScript run by Bun (`#!/usr/bin/env bun`): the same header with `//` comments, and the parsed arguments in `JSON.parse(process.env._DEV_ARGS_JSON!)`. `clone` and `herdr/session` are examples.

- Juan's personal rules for one repo, kept out of that repo's `AGENTS.md`, go in `dotfiles/pi/workspace/<owner>/AGENTS.md`, which pi loads as a parent-directory context file (`gitbutler.com/AGENTS.md` for hasi).
- Load the `writing-skills` skill before editing agent skills, prompt templates, or pi's `SYSTEM.md`.
- Before Herdr work, read `~/.config/herdr-app/AGENTS.md` on a Mac and [docs/herdr.md](docs/herdr.md).
- Keyboard layouts and key usage data (ZSA Moonlander QMK keymap, flashing, drawing, Karabiner remaps, which keys get pressed): [docs/moonlander.md](docs/moonlander.md).
- `lgm4` is Maria's own Mac. Read [docs/lgm4.md](docs/lgm4.md) before connecting to it: agents may not open her files there.
- Runbooks for hosts and services are in [docs/](docs/).
