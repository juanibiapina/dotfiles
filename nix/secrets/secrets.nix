let
  keys = import ../modules/ssh-keys.nix;

  systems = builtins.attrValues keys.systems;
  users = keys.userList;

  all = systems ++ users;

  # adb identity: only mini (headless target) and macm1 (source of the key)
  # need to decrypt it.
  adbHosts = [
    keys.systems.mini
    keys.systems.macm1
    keys.users.mini
    keys.users.macm1
  ];

  # zerocoding-app GitHub App key: only mini runs the agents that act as the app.
  zerocodingHosts = [
    keys.systems.mini
    keys.users.mini
  ];

  mariaLaptop = users ++ [ keys.guests.maria-laptop ];
in
{
  "grafana-admin-password.age".publicKeys = all;
  "grafana-secret-key.age".publicKeys = all;
  "macm1-syncthing-cert.age".publicKeys = all;
  "macm1-syncthing-key.age".publicKeys = all;
  "mb5p-syncthing-cert.age".publicKeys = all;
  "mb5p-syncthing-key.age".publicKeys = all;
  "google-credentials.age".publicKeys = all;
  "gog-keyring-password.age".publicKeys = all;
  "cloudflare-ddns-token.age".publicKeys = all;
  "passwords-webdav-env.age".publicKeys = all;
  "hcloud-cli.age".publicKeys = all;
  "kp-password.age".publicKeys = all;
  "linear-api-key.age".publicKeys = all;
  "rclone-conf.age".publicKeys = all;
  "shell-env.age".publicKeys = all;
  "home-assistant-token.age".publicKeys = all;
  "esphome-env.age".publicKeys = all;
  "zigbee2mqtt-secret.age".publicKeys = all;
  "mosquitto-jarolift-password.age".publicKeys = all;
  "mosquitto-wattwaechter-password.age".publicKeys = all;
  "adbkey.age".publicKeys = adbHosts;
  "adbkey-pub.age".publicKeys = adbHosts;
  "zerocoding-app-key.age".publicKeys = zerocodingHosts;
  # Decrypts the laptop's other secrets, so an install has to bring it along.
  "maria-laptop-host-key.age".publicKeys = users;
  "maria-laptop-password-hash.age".publicKeys = mariaLaptop;
  "maria-laptop-ssh-key.age".publicKeys = mariaLaptop;
  "maria-laptop-tailscale.age".publicKeys = mariaLaptop;
  "maria-laptop-update-key.age".publicKeys = mariaLaptop;
  "maria-laptop-wifi.age".publicKeys = mariaLaptop;
}
