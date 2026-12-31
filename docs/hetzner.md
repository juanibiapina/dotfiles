# hetzner

`hetzner` is a Hetzner Cloud server (type `cx33`, location `fsn1`) in the Hetzner project `hetzner`. It is a general server for running coding agents and pushing commits. Every host has `hcloud` with the project's API token (`nix/modules/homemanager/hcloud.nix`).

## Access

`ssh hetzner` works only over Tailscale: the firewall opens no TCP port on the public address. `juan` accepts the user keys from `nix/modules/ssh-keys.nix` and the Pixel 10 Pro phone key, `root` only the user keys. VNC to the headless Chromium (port 5900) is also reachable only over Tailscale.

If Tailscale is down, log in as `juan` with the password on the console in the Hetzner Cloud web page, or boot the rescue system as in [Reinstall](#reinstall) and mount `/dev/sda3`.

## Syncthing

Home Manager runs Syncthing with only the `passwords` folder, so `kp` works here. The device key is in `~/.local/state/syncthing`, made on the server rather than kept with agenix; after a reinstall, put the new device ID (`syncthing device-id --home ~/.local/state/syncthing`) in `nix/modules/syncthing.nix` and apply on mini or a Mac so they accept it.

## Apply changes

On the server, run `gob run make` in `~/workspace/juanibiapina/dotfiles`. The server has no automatic upgrades.

## Reinstall

This erases the disk. Run it from mini, which builds x86_64 locally, with a clean dotfiles clone. The first two commands boot Hetzner's rescue system, because the installed system refuses SSH on the public address:

```bash
hcloud server enable-rescue hetzner --ssh-key mini
hcloud server reset hetzner
nix run github:nix-community/nixos-anywhere -- --flake .#hetzner \
  --generate-hardware-config nixos-generate-config nix/hosts/hetzner/hardware-configuration.nix \
  --target-host root@"$(hcloud server ip hetzner)"
```

Then, on the server:

1. Run `sudo tailscale up` and disable key expiry for the machine in the Tailscale admin console.
2. Clone dotfiles to `~/workspace/juanibiapina/dotfiles`. Create the user SSH key with `dev secrets generate-ssh-key`. On another host, replace `users.hetzner` in `nix/modules/ssh-keys.nix` with the new key, re-encrypt the secrets as in [secrets.md](secrets.md) and push, then pull on the server.
3. Replace `/etc/nixos` with a link to the clone, as on mini, so `nixos-rebuild` finds the flake: `sudo rmdir /etc/nixos && sudo ln -s ~/workspace/juanibiapina/dotfiles /etc/nixos`.
4. Run `scripts/link-dotfiles.bash`, then `gob run make` from a new login shell.
5. Log in to `gh` with `dev github login`. Skip `gh auth setup-git`: it writes into `~/.gitconfig`, which links into this repository. Put the credential helper in `~/.config/git/config` instead: `git config --file ~/.config/git/config --add credential.https://github.com.helper '' && git config --file ~/.config/git/config --add credential.https://github.com.helper '!gh auth git-credential'`.
6. Import the commit signing subkey without the master key. Run this on a host that has the key: `gpg --export-secret-subkeys --export-options export-minimal '1C474BBC910209AE!' | ssh hetzner gpg --batch --import`.
7. Log in to pi with `/login`, using the browser login through `ssh -L 1455:127.0.0.1:1455 hetzner`. The login changes the default model in the linked `settings.json`; discard that change in the clone afterwards.

## Delete

`hcloud server delete hetzner` deletes the server and stops billing.
