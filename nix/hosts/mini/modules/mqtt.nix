{ config, pkgs, ... }:

let
  lanPort = 1884;
in
{
  age.secrets.mosquitto-jarolift-password.file = ../../../secrets/mosquitto-jarolift-password.age;
  age.secrets.mosquitto-wattwaechter-password.file = ../../../secrets/mosquitto-wattwaechter-password.age;

  services.mosquitto = {
    enable = true;
    listeners = [
      {
        address = "127.0.0.1";
        port = 1883;
        omitPasswordAuth = true;
        settings.allow_anonymous = true;
        acl = [ "topic readwrite #" ];
      }
      {
        port = lanPort;
        users.jarolift = {
          passwordFile = config.age.secrets.mosquitto-jarolift-password.path;
          acl = [ "readwrite #" ];
        };
        users.wattwaechter = {
          passwordFile = config.age.secrets.mosquitto-wattwaechter-password.path;
          acl = [ "readwrite #" ];
        };
      }
    ];
  };

  networking.firewall.allowedTCPPorts = [ lanPort ];

  environment.systemPackages = [ pkgs.mosquitto ];
}
