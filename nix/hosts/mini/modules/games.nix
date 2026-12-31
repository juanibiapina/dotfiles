{ config, lib, ... }:

let
  directory = "/var/lib/games";
  port = 8444;
  tailscale = lib.getExe config.services.tailscale.package;
in
{
  systemd.tmpfiles.rules = [ "d ${directory} 0755 juan users -" ];

  # A browser gives a page the whole screen, sound without delay and offline use only over HTTPS.
  systemd.services.games-tailnet = {
    description = "Games for the phone, on the tailnet";
    wantedBy = [ "multi-user.target" ];
    requires = [ "tailscaled.service" ];
    after = [ "tailscaled.service" ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      ExecStartPre = "${tailscale} wait";
      ExecStart = "${tailscale} serve --bg --yes --https=${toString port} ${directory}";
      ExecStop = "${tailscale} serve --https=${toString port} off";
    };
  };
}
