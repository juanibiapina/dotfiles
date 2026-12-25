# maria-laptop

`maria-laptop` is Maria's HP Pavilion x360 (product P1F10UA), with NixOS and GNOME. Maria uses the `maria` account; `juan` administers it over SSH. Everything on it comes from two places, so change it there and never by hand on the laptop:

- [juanibiapina/maria-laptop](https://github.com/juanibiapina/maria-laptop) (private) has her desktop and apps, and builds the system. An agent in her session changes it, and pushes with her own GitHub account.
- `nix/hosts/maria-laptop/` here has the base: hardware, accounts, network and secrets.

## Apply changes

The laptop checks her repository every 10 minutes while it's awake and applies what is new (`update.service`), so pushing there is enough. It only takes a change to the dotfiles once her repository points to it, which this does, from any host and also while the laptop sleeps:

```bash
dev nix deploy maria-laptop
```

It builds her repository with the latest dotfiles from GitHub and connects over Tailscale; `--address=maria-laptop.fritz.box` uses the home network instead. When the laptop is awake, it also applies the change right away. The laptop sleeps after 35 minutes without use and nothing wakes it remotely, so nothing may depend on it being on.

## Things Maria has to do

Juan isn't there to help her, so a change that needs her, such as a sign-in, must reach her by itself. Add it to `attention.nix` in her repository, with a text she understands and a `done` check. A window asks her at login and each time she opens the laptop, until the check succeeds.

## Screen

`desktop.nix` in her repository holds how the desktop looks and behaves: the wallpaper, the dock, the app buttons and Chrome's ad blocker. Its settings are defaults, so a choice Maria makes in Settings wins over a later deploy. Changes to the dock, the wallpaper or an extension show after a restart of her session, which closes her apps:

```bash
ssh juan@maria-laptop sudo systemctl restart display-manager
```

The `glass` extension styles the top bar and hides the title strip of the YouTube window. After a GNOME upgrade, add the new version to `shell-version` in its `metadata.json`, or the shell won't load it. When a Chrome update shows part of the strip again or cuts the page, adjust `STRIP` in `extension.js`; it is in logical pixels, and the display runs at 125%, which GNOME picks for this screen. The strip also grows with the text size, so measure it again after changing `text-scaling-factor`.

## Reinstall

Not tried end to end yet. This erases the disk. Maria's files are not in the config, so back them up first. Connect the charger and a network cable, then:

```bash
dev nix reinstall maria-laptop juan@maria-laptop.fritz.box
```

The address has to be on the home network, since the installer isn't on Tailscale.

## Secrets

`nix/secrets/maria-laptop-*.age` hold the SSH host key, Maria's own SSH key for GitHub, the hash of her first password, the Wi-Fi network (`WIFI_SSID` and `WIFI_PSK`) and a Tailscale OAuth client. The client needs the `auth_keys` scope and the tag `tag:maria-laptop`. The laptop's key is in `guests` in `nix/modules/ssh-keys.nix`, so it can decrypt only its own secrets.
