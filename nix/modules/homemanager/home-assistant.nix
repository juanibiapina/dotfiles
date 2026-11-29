{ config, lib, pkgs, ... }:

let
  secret = ../../secrets/home-assistant-token.age;
  hass = pkgs.writers.writePython3Bin "hass" {
    libraries = [ pkgs.python3Packages.websockets ];
    flakeIgnore = [ "E501" ];
  } (builtins.readFile ./home-assistant/hass.py);
in
{
  home.packages = [ hass ];

  age.secrets = lib.mkIf (builtins.pathExists secret) {
    home-assistant-token = {
      file = secret;
      path = "${config.xdg.configHome}/home-assistant/token";
      mode = "600";
      symlink = false;
    };
  };
}
