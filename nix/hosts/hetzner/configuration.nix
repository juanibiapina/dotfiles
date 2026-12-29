{ config, ... }:

{
  imports = [
    ./hardware-configuration.nix
    ./disk-config.nix
    ../../modules/base.nix
    ../../modules/nixos/system.nix
    ../../modules/nixos/headless-wayland.nix
    ../../modules/nixos/herdr-core.nix
    ../../modules/browse-cli.nix
    ../../modules/deltoids.nix
    ../../modules/pi.nix
    ../../modules/tmux.nix
    ../../modules/websearch.nix
  ];

  nixpkgs.config.allowUnfree = true;

  networking.hostName = "hetzner";

  boot.loader.grub = {
    efiSupport = true;
    efiInstallAsRemovable = true;
  };

  services.qemuGuest.enable = true;

  services.openssh = {
    # SSH answers only on tailscale0, a trusted interface below.
    openFirewall = false;
    settings = {
      PasswordAuthentication = false;
      KbdInteractiveAuthentication = false;
    };
  };

  users.users.root.openssh.authorizedKeys.keys = (import ../../modules/ssh-keys.nix).userList;

  services.tailscale = {
    enable = true;
    openFirewall = true;
  };

  networking.firewall.trustedInterfaces = [ "tailscale0" ];

  # Swap takes a memory spike, such as agents building at once, instead of the OOM killer.
  swapDevices = [ { device = "/var/lib/swapfile"; size = 4 * 1024; } ];

  modules.headless-wayland = {
    enable = true;
    vncOpenFirewall = false;
    browserExtensions = config.home-manager.users.juan.programs.browse-cli.extensionDir;
  };

  system.stateVersion = "26.11";
}
