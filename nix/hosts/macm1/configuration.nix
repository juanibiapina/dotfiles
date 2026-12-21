{ pkgs, ... }:

{
  imports = [
    ../../modules/base.nix
    ../../modules/macos/system.nix
  ];

  networking.hostName = "macm1";

  modules.system.username = "juan";
  modules.system.windowManager = "omniwm";
}
