# Juan's Dotfiles

## About

Keyboard-first dotfiles for terminal-centric development with tmux, Neovim, and coding agents.

## Software

- OS: MacOS, [NixOS](https://nixos.org/)
- WM: [OmniWM](https://omniwm.app)
- Shell: [zsh](https://wiki.archlinux.org/title/Zsh)
- Terminal: [Ghostty](https://ghostty.org/)
- Editor: [neovim](https://neovim.io/)
- Browser: [Firefox](https://www.mozilla.org/en-US/firefox/developer/)

## Directory Structure

- cli: Contains `dev`, a CLI tool for running scripts using [sub](https://github.com/juanibiapina/sub)
- dotfiles: Files that are symlinked to the home directory when running 'make'. The first level directory is the name of the software (for separating files for specific programs) and inside this directory files should match the target directory structure in the home directory.
- nix: Nix configuration for all hosts, including home manager.

## Hosts

- `mini`: NixOS mini machine
- `hetzner`: NixOS Hetzner Cloud server for running agents ([docs/hetzner.md](docs/hetzner.md))
- `maria-laptop`: NixOS touchscreen laptop for Maria ([docs/maria-laptop.md](docs/maria-laptop.md))
- `macm1`: macOS machine with M1 Pro chip
- `mb5p`: macOS work machine (GitButler) with M5 Pro chip
- `lgm4`: Maria's MacBook Pro with M4 chip, maintained over SSH without Nix ([docs/lgm4.md](docs/lgm4.md))

## Neovim

The `nvim-server` command defined in `nix/packages/nvim.nix` starts a neovim instance listening to a socket in `.local/share/nvim/socket` (not in `$HOME` directory). This allows neovim to be remote controlled by any other software running in the same directory.

## Dependencies

- Git
- GNU Make
- GNU Stow

## Inspiration

Awesome lists are a great resource to find new command line tools.

- https://github.com/alebcay/awesome-shell
- https://github.com/agarrharr/awesome-cli-apps
- https://github.com/k4m4/terminals-are-sexy
