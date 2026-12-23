{ config, lib, pkgs, ... }:

let
  directory = "/var/lib/butler";
  binary = "${directory}/butler";
  repository = "${directory}/repos/butler";
  port = 4747;
  tailscale = lib.getExe config.services.tailscale.package;
in
{
  systemd.tmpfiles.rules = [
    "d ${directory} 0755 juan users -"
    "d ${directory}/repos 0755 juan users -"
  ];

  systemd.services.butler = {
    description = "Butler server for the repository of Butler";
    wantedBy = [ "multi-user.target" ];
    # Checks the SSH signatures of the line.
    path = [ pkgs.openssh ];
    unitConfig.ConditionPathExists = [ binary "${repository}/.butler/index" ];
    serviceConfig = {
      User = "juan";
      Group = "users";
      WorkingDirectory = "-${repository}";
      ExecStart = "${binary} serve --address 127.0.0.1:${toString port}";
      Restart = "on-failure";
      RestartSec = 5;
    };
  };

  # Butler lets anyone who reaches it read, so only the tailnet does. Pushing takes a listed SSH key.
  systemd.services.butler-tailnet = {
    description = "Private access to the Butler server";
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
