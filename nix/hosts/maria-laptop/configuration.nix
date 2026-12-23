# Maria's HP Pavilion x360, a touchscreen laptop. Maria uses it; juan only administers it over SSH.
{ config, lib, pkgs, ... }:

let
  wifi = ../../secrets/maria-laptop-wifi.age;
  tailscale = ../../secrets/maria-laptop-tailscale.age;
in
{
  imports = [
    ./hardware-configuration.nix
    ./disk-config.nix
  ];

  nixpkgs.config.allowUnfree = true;

  networking.hostName = "maria-laptop";
  networking.networkmanager.enable = true;

  # WIFI_SSID and WIFI_PSK
  age.secrets.wifi = lib.mkIf (builtins.pathExists wifi) { file = wifi; };
  networking.networkmanager.ensureProfiles = lib.mkIf (builtins.pathExists wifi) {
    environmentFiles = [ config.age.secrets.wifi.path ];
    profiles.home = {
      connection = {
        id = "home";
        type = "wifi";
      };
      wifi.ssid = "$WIFI_SSID";
      wifi-security = {
        key-mgmt = "wpa-psk";
        psk = "$WIFI_PSK";
      };
    };
  };

  boot.loader.systemd-boot.enable = true;
  boot.loader.systemd-boot.configurationLimit = 5;
  boot.loader.efi.canTouchEfiVariables = true;
  zramSwap.enable = true;

  time.timeZone = "Europe/Berlin";
  i18n.defaultLocale = "en_US.UTF-8";
  services.xserver.xkb.layout = "us";

  # GNOME for its touch gestures, on-screen keyboard and rotation, which reads the orientation sensor.
  services.displayManager.gdm.enable = true;
  services.desktopManager.gnome.enable = true;

  # Stays reachable for administration: idle sleep only happens on battery, while someone is logged in.
  services.displayManager.gdm.autoSuspend = false;
  services.desktopManager.gnome.extraGSettingsOverrides = ''
    [org.gnome.settings-daemon.plugins.power]
    sleep-inactive-ac-type='nothing'
    [org.gnome.desktop.screensaver]
    lock-enabled=false
  '';

  # Maria never types her password. The keyring would ask for it, since only a typed login unlocks it.
  services.displayManager.autoLogin = {
    enable = true;
    user = "maria";
  };
  services.gnome.gnome-keyring.enable = false;

  hardware.sensor.iio.enable = true;

  # Only the desktop and its settings; add apps below as Maria needs them.
  services.gnome = {
    core-apps.enable = false;
    gnome-browser-connector.enable = false;
    gnome-initial-setup.enable = false;
    gnome-online-accounts.enable = false;
    gnome-remote-desktop.enable = false;
    gnome-user-share.enable = false;
    localsearch.enable = false;
    rygel.enable = false;
    tinysparql.enable = false;
  };
  services.dleyna.enable = false;
  environment.gnome.excludePackages = with pkgs; [
    gnome-backgrounds
    gnome-color-manager
    gnome-extensions-app
    gnome-tour
    gnome-user-docs
    orca
  ];
  documentation.enable = false;

  environment.systemPackages = [ pkgs.google-chrome ];

  # Her password after an install; it stays hers to change.
  age.secrets.maria-password-hash.file = ../../secrets/maria-laptop-password-hash.age;
  users.users.maria = {
    isNormalUser = true;
    hashedPasswordFile = config.age.secrets.maria-password-hash.path;
    description = "Maria";
    extraGroups = [ "networkmanager" ];
  };

  users.users.juan = {
    isNormalUser = true;
    extraGroups = [ "wheel" ];
    openssh.authorizedKeys.keys = (import ../../modules/ssh-keys.nix).loginList;
  };
  security.sudo.wheelNeedsPassword = false;

  services.openssh = {
    enable = true;
    settings = {
      PasswordAuthentication = false;
      KbdInteractiveAuthentication = false;
      PermitRootLogin = "no";
    };
  };

  # Each network that connects at boot restarts nscd, which together exceed systemd's start limit.
  systemd.services.nscd.startLimitIntervalSec = 0;

  # The secret is a Tailscale OAuth client, which doesn't expire like an auth key. It requires a tag.
  age.secrets.tailscale = lib.mkIf (builtins.pathExists tailscale) { file = tailscale; };
  services.tailscale = {
    enable = true;
    openFirewall = true;
  } // lib.optionalAttrs (builtins.pathExists tailscale) {
    authKeyFile = config.age.secrets.tailscale.path;
    authKeyParameters = {
      ephemeral = false;
      preauthorized = true;
    };
    extraUpFlags = [ "--advertise-tags=tag:maria-laptop" ];
  };

  nix.settings = {
    experimental-features = [ "nix-command" "flakes" ];
    # Accepts the systems mini builds for it.
    trusted-users = [ "root" "juan" ];
  };
  nix.gc = {
    automatic = true;
    dates = "weekly";
    options = "--delete-older-than 30d";
  };

  system.stateVersion = "27.05";
}
