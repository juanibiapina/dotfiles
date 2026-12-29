# lgm4

Maria's own Mac, a MacBook Pro with an M4 chip. Agents maintain it over SSH through the `support` account, on her condition that nobody reads her personal files.

## Rules for agents

- Use `sudo` only to install, update, configure or repair the system.
- Never open, list, search or copy anything in Maria's home folder, and never run commands as her (`sudo -u`, `launchctl asuser`). `sudo` makes this possible, so only this rule prevents it.
- When a fix needs something in her account, ask Juan to do it with her.
- Leave Remote Login's "Allow full disk access for remote users" off. It is what keeps `sudo` out of her Documents, Desktop, Downloads, Mail, Messages and Photos.
- Remote Login is hers to turn off. If SSH doesn't answer, ask; don't work around it. Don't apply `nix/modules/base.nix` here, since it turns Remote Login on at every switch.

## Set up the account

1. Maria runs this in Terminal and sends Juan the line it prints:

   ```bash
   bash <(curl -fsSL https://raw.githubusercontent.com/juanibiapina/dotfiles/main/scripts/setup-support-account.bash)
   ```

2. From a host on the same network, connect with that line and check both barriers. They print nothing but `blocked`:

   ```bash
   owner="$(stat -f %Su /dev/console)"
   ls "/Users/$owner" >/dev/null 2>&1 && echo OPEN || echo blocked
   sudo ls "/Users/$owner/Documents" >/dev/null 2>&1 && echo OPEN || echo blocked
   ```

   Maria has to be logged in, or `owner` is `root`. This is the only time to touch her folder. If the second one prints `OPEN`, she turns off "Allow full disk access for remote users" in System Settings > General > Sharing, under the i next to Remote Login.

## Apply changes

`hosts/lgm4/apply.sh` holds what the Mac should have. This installs what's missing and updates the rest, while her lid is open:

```bash
dev lgm4 apply
```

## Tailscale

`ssh support@lgm4` works from any network. The Mac runs `tailscaled` as a system service instead of the app, so nothing opens or asks her anything. The access rules for `tag:maria-mac` in the Tailscale admin console let it reach Juan's devices only for Syncthing, and the kitchen laptop fully.

To join after a new install, create a one-time key with that tag in the admin console, copy it, and run:

```bash
pbpaste | ssh support@Marias-MacBook-Pro.local 'sudo /usr/local/bin/tailscale up --auth-key=file:/dev/stdin --hostname=lgm4 --accept-dns=false'
```

## Syncthing

Her `~/Shared` is the same folder as `~/Sync/Shared` on Juan's machines, and the only one her Mac syncs. It connects only to mini, over Tailscale, which keeps macOS from asking her about devices on the local network.

It runs in her session, so it starts when she logs in. Its settings, keys and log are in `/usr/local/var/syncthing`, outside her home folder; read them with `sudo`.

After a reinstall, put the device ID that `dev lgm4 apply` prints in `nix/hosts/mini/modules/syncthing-server.nix` and apply that on mini.

## Remove the account

In Maria's session:

```bash
sudo rm /etc/sudoers.d/support /etc/ssh/sshd_config.d/050-support.conf
sudo sysadminctl -deleteUser support
sudo tailscaled uninstall-system-daemon
sudo launchctl bootout gui/$(id -u)/net.syncthing.syncthing
sudo rm -r /Library/LaunchAgents/net.syncthing.syncthing.plist /usr/local/bin/syncthing /usr/local/var/syncthing
```

Then turn off Remote Login in System Settings > General > Sharing, and remove `lgm4` in the Tailscale admin console.
