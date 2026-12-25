# The base of Maria's HP Pavilion x360, a touchscreen laptop. Her apps and desktop are in github.com/juanibiapina/maria-laptop,
# which builds the system from this module.
{ config, pkgs, ... }:

{
  imports = [
    ./hardware-configuration.nix
    ./disk-config.nix
  ];

  nixpkgs.config.allowUnfree = true;

  networking.hostName = "maria-laptop";
  networking.networkmanager.enable = true;

  # WIFI_SSID and WIFI_PSK
  age.secrets.wifi.file = ../../secrets/maria-laptop-wifi.age;
  networking.networkmanager.ensureProfiles = {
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
  hardware.sensor.iio.enable = true;

  # Maria never types her password. The keyring would ask for it, since only a typed login unlocks it.
  services.displayManager.autoLogin = {
    enable = true;
    user = "maria";
  };
  services.gnome.gnome-keyring.enable = false;

  # Restarting it while Maria is logged in can crash GNOME Shell, which ends her session at a login screen.
  systemd.services.accounts-daemon.restartIfChanged = false;

  # Only the desktop and its settings.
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

  # Her password after an install; it stays hers to change.
  age.secrets.maria-password-hash.file = ../../secrets/maria-laptop-password-hash.age;
  users.users.maria = {
    isNormalUser = true;
    hashedPasswordFile = config.age.secrets.maria-password-hash.path;
    description = "Maria";
    # wheel lets the agent in her session apply changes.
    extraGroups = [ "networkmanager" "wheel" ];
  };

  # Her key for GitHub, where her account can push to the laptop's repository.
  age.secrets.maria-ssh-key = {
    file = ../../secrets/maria-laptop-ssh-key.age;
    owner = "maria";
  };
  programs.ssh = {
    extraConfig = ''
      Match host github.com localuser maria
        IdentityFile ${config.age.secrets.maria-ssh-key.path}
    '';
    knownHosts."github.com".publicKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl";
  };
  programs.git.enable = true;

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
  age.secrets.tailscale.file = ../../secrets/maria-laptop-tailscale.age;
  services.tailscale = {
    enable = true;
    openFirewall = true;
    authKeyFile = config.age.secrets.tailscale.path;
    authKeyParameters = {
      ephemeral = false;
      preauthorized = true;
    };
    extraUpFlags = [ "--advertise-tags=tag:maria-laptop" ];
  };

  # Applies what is pushed to the laptop's repository, so a change doesn't need the laptop to be awake.
  # The key can only read that repository.
  age.secrets.maria-update-key.file = ../../secrets/maria-laptop-update-key.age;
  systemd.services.update = {
    description = "Apply the latest version of the laptop's repository";
    restartIfChanged = false;
    path = [ config.nix.package config.system.build.nixos-rebuild pkgs.git pkgs.openssh ];
    environment = {
      GIT_SSH_COMMAND = "ssh -i ${config.age.secrets.maria-update-key.path} -o IdentitiesOnly=yes";
      HOME = "/root";
    };
    serviceConfig = {
      Type = "oneshot";
      StateDirectory = "update";
    };
    script = ''
      repo=ssh://git@github.com/juanibiapina/maria-laptop
      latest="$(git ls-remote "$repo" refs/heads/main | cut -f1)"
      # Only new versions, or this would undo a change the agent hasn't pushed yet.
      if [ -z "$latest" ] || [ "$latest" = "$(cat /var/lib/update/applied 2>/dev/null)" ]; then exit 0; fi
      nixos-rebuild switch --flake "git+$repo?ref=main&rev=$latest#maria-laptop"
      echo "$latest" > /var/lib/update/applied
    '';
  };
  systemd.timers.update = {
    wantedBy = [ "timers.target" ];
    timerConfig = {
      OnBootSec = "2min";
      OnCalendar = "*:0/10";
    };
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
