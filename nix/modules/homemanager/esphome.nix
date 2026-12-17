{ config, lib, ... }:

let
  secret = ../../secrets/esphome-env.age;
in
{
  config = lib.mkIf (builtins.pathExists secret) {
    age.secrets.esphome-env = {
      file = secret;
      path = "${config.xdg.configHome}/esphome/env";
      mode = "600";
      symlink = false;
    };
  };
}
