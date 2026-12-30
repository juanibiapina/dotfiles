{ config, lib, pkgs, ... }:

let
  directory = "/var/lib/house";
  port = 4748;
  tailscale = lib.getExe config.services.tailscale.package;
in
{
  systemd.tmpfiles.rules = [ "d ${directory} 0755 juan users -" ];

  systemd.services.house = {
    description = "Viewer of the house in Berlin";
    wantedBy = [ "multi-user.target" ];
    # Reads the lamps with hass, which is in Juan's profile.
    path = [ "/etc/profiles/per-user/juan" ];
    environment = {
      PORT = toString port;
      HOUSE_LAYOUTS = "/home/juan/Sync/lovely-girl-house/layouts.json";
    };
    unitConfig.ConditionPathExists = "${directory}/current/main.mjs";
    serviceConfig = {
      User = "juan";
      Group = "users";
      ExecStart = "${lib.getExe pkgs.nodejs} ${directory}/current/main.mjs";
      Restart = "on-failure";
      RestartSec = 5;
    };
  };

  # It shows the inside of the house and has no login, so only the tailnet reaches it.
  systemd.services.house-tailnet = {
    description = "Private access to the viewer of the house";
    wantedBy = [ "multi-user.target" ];
    requires = [ "tailscaled.service" ];
    after = [ "tailscaled.service" ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      ExecStartPre = "${tailscale} wait";
      ExecStart = "${tailscale} serve --bg --yes --http=${toString port} http://127.0.0.1:${toString port}";
      ExecStop = "${tailscale} serve --http=${toString port} off";
    };
  };
}
