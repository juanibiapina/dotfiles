# mini

Commands to inspect and debug the services on the `mini` host.

## Headless Chromium

`nix/hosts/mini/modules/headless-wayland.nix` runs Chromium with the browse-cli extension as the system service `sway-chromium`. Chromium exits when its last tab closes, and each start opens a single New Tab page.

```bash
systemctl status sway-chromium
systemctl list-timers sway-chromium-restart
browse tab.list
```

## MQTT

`nix/hosts/mini/modules/mqtt.nix` runs Mosquitto with two listeners. `127.0.0.1:1883` has no passwords, so only processes on mini can connect; Home Assistant's MQTT integration connects to it through the container's host network. Port 1884 accepts devices on the home network with a password: the user `jarolift` is the Jarolift blind controller (ESP32 at 192.168.188.38), its password is in KeePass as `Personal/Jarolift MQTT` and in the agenix secret `mosquitto-jarolift-password.age`. The user `wattwaechter` is the WattWächter Gas meter reader (192.168.188.67); its password is in KeePass as `Personal/WattWaechter MQTT` and in `mosquitto-wattwaechter-password.age`.

```bash
systemctl status mosquitto
mosquitto_sub -h localhost -t '#' -v      # watch every message
```

## Home Assistant backup

`nix/hosts/mini/modules/home-assistant-backup.nix` replaces `~/Sync/home-assistant-backups/home-assistant.tar` every night at 01:30 with the whole `home-assistant` volume, databases copied with `sqlite3 .backup`; the restic job at 02:00 takes it to B2. Only the latest archive is kept on mini.

To restore, stop `podman-homeassistant`, empty the volume's `_data`, unpack the archive into it as root, and start the service.

```bash
sudo systemctl start home-assistant-backup   # back up now
sudo journalctl -u home-assistant-backup
```

## Backups

The restic job `restic-backups-b2` backs up `~/Sync` and `/var/lib/zigbee2mqtt` every night at 02:00 to the B2 bucket `juanibiapina-backups`, through rclone. After each run it pings the "mini backup" check on healthchecks.io, which emails when a run fails or none arrives for a day plus 3 hours; a failure ping carries the last 100 lines of that run's output. The ping UUID is in `~/Sync/secrets/mini.healthchecks.backup.uuid`.

B2 refuses uploads when the account reaches a cap, so restic fails. The caps, set on Backblaze's Caps & Alerts page, each email at 75% and 100%: storage $0.02 a day (96 GB) and downloads $0.10 a day. Transactions are free and have no cap.

```bash
sudo systemctl start restic-backups-b2     # back up now
sudo journalctl -u restic-backups-b2
sudo restic-b2 snapshots
```

## Power and internet outages

`nix/hosts/mini/modules/power-watch.nix` reports outages at the house to healthchecks.io, which emails while mini and the internet are down. `home-online-ping` pings the "Home online" check every minute; after 3 minutes without a ping the check goes down. At boot, `power-watch` looks for the mark its stop command leaves on a clean shutdown; without it, the next successful ping fails the "Home power" check with the outage window, taken from the last minutely ping and the boot time. The ping after that sets the check up again, so the next outage notifies too; the check's email integration notifies on down only. The ping UUIDs are in `~/Sync/secrets/mini.healthchecks.home-online.uuid` and `mini.healthchecks.home-power.uuid`.

```bash
ls -l /var/lib/power-watch                 # alive, and a report waiting to be sent
sudo journalctl -u power-watch -u home-online-ping
```

## Zigbee

`nix/hosts/mini/modules/zigbee.nix` runs Zigbee2MQTT on the Sonoff ZBDongle-E (EmberZNet 7.4.4, software flow control). Home Assistant finds the devices through MQTT discovery. The frontend is at http://192.168.188.30:8080; its `auth_token` and the network key are in the agenix secret `zigbee2mqtt-secret.age`.

The NixOS module copies the generated `configuration.yaml` over the live one on every start. Device names and groups live in `devices.yaml` and `groups.yaml` in `/var/lib/zigbee2mqtt`, which it never overwrites; restic backs that directory up. Changing the channel, PAN ID, extended PAN ID or network key in Nix forces every device to be paired again.

To add a device, permit joining from the frontend and put the device in pairing mode, then rename it there, set its Home Assistant area with `hass`, and expose its entities to Assist when the MCP server should see them.

```bash
sudo journalctl -u zigbee2mqtt -f
mosquitto_sub -h localhost -t 'zigbee2mqtt/#' -v
```

## Voice

`nix/hosts/mini/modules/voice.nix` runs the speech services for Home Assistant's Assist pipelines over the Wyoming protocol, on localhost: Whisper `base-int8` on port 10300 ("Whisper base", about 5 s per sentence on this CPU), Whisper `tiny.en` on 10301 ("Whisper tiny", about 2 s, less accurate) and Piper on 10200. Home Assistant has one Wyoming entry for each. The Pixel 7 on mini's USB is the voice satellite: the Ava app (`com.example.ava`) joins Home Assistant through the ESPHome integration on port 6053 of the phone.

```bash
systemctl status wyoming-faster-whisper-main wyoming-faster-whisper-tiny wyoming-piper-main
sudo journalctl -u wyoming-faster-whisper-main -f
```

## Daily update

`dotfiles-autoupdate` (`nix/hosts/mini/modules/dotfiles-autoupdate.nix`) updates the dotfiles checkout every night at 03:30 and runs `make`, so work branches checked out on mini are applied too. When the update fails, it skips `make`. A new kernel makes `make` reboot mini.

```bash
sudo systemctl start --no-block dotfiles-autoupdate
sudo journalctl -u dotfiles-autoupdate
```

## Scheduled agent jobs

`nix/hosts/mini/agent-jobs.nix` declares the jobs, and `nix/hosts/mini/modules/agent-jobs.nix` defines the option that turns them into services and timers. Job prompts run unattended, so they must not wait for input. Jobs with `pull = true` and `dotfiles-autoupdate` update their checkout with `but pull`, whatever branches are checked out. When the rebase would conflict, they leave the checkout alone and log the conflicting branch, and the retro reports it.

```bash
systemctl list-timers 'agent-job-*'
sudo systemctl start --no-block agent-job-<name>
sudo journalctl -u agent-job-<name>
```

A job with `user = true` runs as a user unit, so it can reach herdr-core (`hc`); `extensions = true` loads pi's extensions, which the Zero MCP needs; a `gate` script runs first, and the agent starts only when it exits 0. Inspect those with `systemctl --user` and `sudo journalctl _SYSTEMD_USER_UNIT=agent-job-<name>.service`.

## Inbox triage

The `inbox` job (`agents/jobs/inbox.md`) runs every 15 minutes. It turns new Zero recordings into Zero Prompts and acts on the answers in a later run: approved ideas become GitHub issues, and the ones Juan wants built get the `factory` label. Zero marks the Recordings and Prompts it has handled; `~/.local/state/inbox/state.json` keeps the ids of the Prompts it asked. `agents/jobs/inbox-gate` calls the Zero MCP over HTTP with pi's OAuth token and starts the agent only when there is an unhandled Recording, or an unhandled answer to one of its Prompts; when the token has expired it starts the agent anyway, and pi refreshes the token. When Zero is unreachable it skips the run, and the next one tries again.

## GitHub notifications

The `notifications` job (`agents/jobs/clean-notifications.md`) runs at 05:00 Berlin on GPT-6.2 Sol through the ChatGPT subscription (`openai-codex`), two hours after Dependabot opens its PRs at 03:00 Berlin. It merges green minor and patch bumps and marks merged, closed, released, and fixed notifications done. Read its report with `sudo journalctl -u agent-job-notifications`.

## Screensaver

`nix/hosts/mini/modules/screensaver.nix` runs the backend of the TV screensaver as the system service `screensaver` on port 8090. The binary and its state come from the juanibiapina/screensaver repo (`make deploy`, see its README); until the first deploy the unit is skipped.

```bash
systemctl status screensaver
sudo journalctl -u screensaver -f
```

## Butler

`nix/hosts/mini/modules/butler.nix` runs a Butler server on the tailnet. The juanibiapina/butler project is at `http://mini:4747/butler`, and `butler remote http://mini:4747/<name>` uploads another repository. The binary and the repositories are in `/var/lib/butler`; the binary comes from `./deploy.sh` in that project. The server holds no key: whoever lands signs with their own.

```bash
systemctl status butler butler-tailnet
sudo journalctl -u butler -f
```

## Games

`nix/hosts/mini/modules/games.nix` serves the phone version of the games on the tailnet, at https://mini.tail517bac.ts.net:8444. The files in `/var/lib/games` come from `./phone.sh deploy` in the juanibiapina/games repo.

## House viewer

`nix/hosts/mini/modules/house.nix` serves the 3D viewer of the house on the tailnet, at http://mini:4748. The files in `/var/lib/house/current` come from `pnpm ship` in the juanibiapina/lovely-girl-house repo, which keeps the release before in `previous`. Furniture layouts saved from the page are in `~/Sync/lovely-girl-house/layouts.json`.

```bash
systemctl status house house-tailnet
sudo journalctl -u house -f
```

## Software factory

The `factory-pickup` user timer (`nix/hosts/mini/modules/factory.nix`) runs `dev factory pickup`, which starts a coordinator for each new `factory` issue and removes the terminals of finished runs. Coordinators and workers are herdr-core terminals, shown in Herdr with one space per clone (id `factory-<clone>`, named after the clone until renamed) and one tab per issue. The `factory` skill describes the rest.

```bash
systemctl --user list-timers factory-pickup
sudo journalctl _SYSTEMD_USER_UNIT=factory-pickup.service
hc ls --label factory.role=coordinator   # running coordinators
hc ls --label factory.run=<clone>-<n>     # one run's coordinator
hc attach <t>                             # take over a coordinator
```
