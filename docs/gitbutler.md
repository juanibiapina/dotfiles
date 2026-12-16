# GitButler

## Updating the but CLI on Linux

mini and hetzner install `but` from `nix/packages/gitbutler-cli.nix`, pinned to one GitButler release. To move to a newer release:

1. Read the latest version and build from the release feed. `curl -s https://app.gitbutler.com/releases/release/linux-x86_64/0.0.0 | jq -r .version,.url` prints the version and an AppImage URL whose directory is `<version>-<build>`.
2. Set `version`, `build` and `hash` in `nix/packages/gitbutler-cli.nix`. Get the hash with `nix store prefetch-file --hash-type sha256 https://releases.gitbutler.com/releases/release/<version>-<build>/linux/x86_64/but`.
3. Optionally verify the binary against GitButler's minisign key. Download it with `curl -Lo but <url>` and its signature with `curl -L <url>.sig | base64 -d > but.minisig`, then run `minisign -V -P RWTrOEI+im1XYA9RBwyxnzFN/evFzJhU1lbQ70LVayWH3WRo7xQnRLD2 -m but -x but.minisig`.
4. Build mini's system on mini from a Mac with `nix build --eval-store auto --store ssh-ng://mini .#nixosConfigurations.mini.config.system.build.toplevel`, and the same for `hetzner`.
5. After merging, run `gob run make` on mini and hetzner.
