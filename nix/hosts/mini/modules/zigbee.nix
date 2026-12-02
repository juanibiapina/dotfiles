{ config, ... }:

let
  dataDir = config.services.zigbee2mqtt.dataDir;
in
{
  age.secrets.zigbee2mqtt-secret = {
    file = ../../../secrets/zigbee2mqtt-secret.age;
    path = "${dataDir}/secret.yaml";
    owner = "zigbee2mqtt";
    group = "zigbee2mqtt";
  };

  services.zigbee2mqtt = {
    enable = true;
    settings = {
      version = 5;
      homeassistant.enabled = true;
      serial = {
        port = "/dev/serial/by-id/usb-Itead_Sonoff_Zigbee_3.0_USB_Dongle_Plus_V2_b6b38b2971d9ee11a662b44c37b89984-if00-port0";
        adapter = "ember";
        rtscts = false;
      };
      advanced = {
        channel = 25;
        pan_id = 44182;
        ext_pan_id = [ 12 116 39 118 218 36 221 213 ];
        network_key = "!secret.yaml network_key";
      };
      availability.enabled = true;
      frontend = {
        enabled = true;
        host = "192.168.188.30";
        port = 8080;
        auth_token = "!secret.yaml auth_token";
      };
    };
  };

  services.restic.backups.b2.paths = [ dataDir ];

  networking.firewall.allowedTCPPorts = [ config.services.zigbee2mqtt.settings.frontend.port ];
}
