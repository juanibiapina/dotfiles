{ ... }:
let
  port = 8090;
  binary = "/var/lib/screensaver/server";
in
{
  systemd.tmpfiles.rules = [ "d /var/lib/screensaver 0755 juan users -" ];

  systemd.services.screensaver = {
    description = "Backend for the TV screensaver";
    wantedBy = [ "multi-user.target" ];
    after = [ "network-online.target" ];
    wants = [ "network-online.target" ];
    unitConfig.ConditionPathExists = binary;
    serviceConfig = {
      User = "juan";
      Group = "users";
      ExecStart = "${binary} -addr :${toString port}";
      Restart = "on-failure";
      RestartSec = 5;
    };
  };

  networking.firewall.allowedTCPPorts = [ port ];
}
