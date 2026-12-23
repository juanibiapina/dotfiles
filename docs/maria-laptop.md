# maria-laptop

`maria-laptop` is Maria's HP Pavilion x360 (product P1F10UA), with NixOS and GNOME. Maria uses the `maria` account; `juan` administers it over SSH. Everything on it comes from `nix/hosts/maria-laptop/`, so change it there and never by hand on the laptop.

## Apply changes

The laptop has no dotfiles clone. From any host:

```bash
dev nix deploy maria-laptop
```

## Reinstall

This erases the disk. Maria's files are not in the config, so back them up first. Connect the charger and a network cable, then:

```bash
dev nix reinstall maria-laptop juan@maria-laptop.fritz.box
```

The address has to be on the home network, since the installer isn't on Tailscale.

## Secrets

`nix/secrets/maria-laptop-*.age` hold the SSH host key, the hash of Maria's first password, the Wi-Fi network (`WIFI_SSID` and `WIFI_PSK`) and a Tailscale OAuth client. The client needs the `auth_keys` scope and the tag `tag:maria-laptop`. The laptop's key is in `guests` in `nix/modules/ssh-keys.nix`, so it can decrypt only its own secrets.
