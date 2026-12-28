# Maria's Mac

Maria's own Mac. Agents maintain it over SSH through the `support` account, on her condition that nobody reads her personal files.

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

## Remove the account

In Maria's session:

```bash
sudo rm /etc/sudoers.d/support /etc/ssh/sshd_config.d/050-support.conf
sudo sysadminctl -deleteUser support
```

Then turn off Remote Login in System Settings > General > Sharing.
