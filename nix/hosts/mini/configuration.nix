# Edit this configuration file to define what should be installed on
# your system. Help is available in the configuration.nix(5) man page, on
# https://search.nixos.org/options and in the NixOS manual (`nixos-help`).

{ pkgs, lib, config, ... }:

{
  imports =
    [
      ./hardware-configuration.nix
      ../../modules/base.nix
      ../../modules/browse-cli.nix
      ../../modules/websearch.nix
      ../../modules/pi.nix
      ../../modules/gogcli.nix
      ../../modules/todo.nix
      ../../modules/deltoids.nix
      ../../modules/tmux.nix
      ./modules/syncthing-server.nix
      ./modules/system.nix
      ./modules/prometheus.nix
      ./modules/grafana.nix
      ./modules/mqtt.nix
      ./modules/zigbee.nix
      ./modules/voice.nix
      ./modules/home-assistant-backup.nix
      ./modules/power-watch.nix
      ./modules/notes.nix
      ../../modules/nixos/headless-wayland.nix
      ./modules/dotfiles-autoupdate.nix
      ./modules/maestral.nix
      ./modules/passwords-webdav.nix
      ./modules/android.nix
      ./modules/agent-jobs.nix
      ./modules/factory.nix
      ./modules/screensaver.nix
      ./modules/butler.nix
      ../../modules/nixos/herdr-core.nix
      ./agent-jobs.nix
    ];

  nixpkgs.config.allowUnfree = true;

  boot.loader.systemd-boot.configurationLimit = 2;

  networking.hostId = "1855342b";
  networking.hostName = "mini";

  networking.dhcpcd.extraConfig = "timeout 120";

  # Configure /etc/hosts
  networking.hosts = {
    "192.168.100.1" = [ "modem.home.arpa" ];
    "192.168.188.1" = [ "fritz.home.arpa" ];
    "192.168.188.30" = [ "mini.home.arpa" ];
  };

  # Enable notes services (autocommit)
  modules.notes.enable = true;

  # Enable dotfiles auto-update
  modules.dotfiles-autoupdate.enable = true;

  # Enable Maestral Dropbox client
  modules.maestral.enable = true;
  modules.maestral.path = "/home/juan/Sync/Dropbox";

  # Enable headless Wayland session for remote browser control
  modules.headless-wayland.enable = true;
  modules.headless-wayland.browserExtensions = config.home-manager.users.juan.programs.browse-cli.extensionDir;

  # console = {
  #   font = "Lat2-Terminus16";
  #   keyMap = "us";
  #   useXkbConfig = true; # use xkb.options in tty.
  # };

  # Tailscale mesh VPN
  # Authenticate once with `sudo tailscale up`; state lives in /var/lib/tailscale
  # and survives rebuilds. Disable key expiry for this node in the admin console
  # so the login never has to be repeated.
  services.tailscale = {
    enable = true;
    openFirewall = true;
    useRoutingFeatures = "server";
  };

  # Open ports in the firewall.
  networking.firewall.allowedTCPPorts = [ 80 443 8123 8384 ];

  # Packages
  environment.systemPackages = with pkgs; [
    blender # 3D creation suite
    dig
    file
    gcc
    go
    imagemagick
    jq
    poppler-utils
    rustup
  ];

  # users that can interact with the nix store
  nix.settings.trusted-users = [ "root" "juan" "github-runner-mini" ];

  # Configure services that run on containers
  virtualisation.oci-containers = {
    backend = "podman";

    containers.homeassistant = {
      volumes = [ "home-assistant:/config" ];
      environment.TZ = "Europe/Berlin";
      image = "ghcr.io/home-assistant/home-assistant:2026.12.2"; # Warning: if the tag does not change, the image will not be updated
      extraOptions = [
        "--network=host"
      ];
    };
  };

  systemd.services.podman-homeassistant = {
    after = [ "network-online.target" ];
    wants = [ "network-online.target" ];
  };

  services.caddy = {
    enable = true;
    virtualHosts."juanibiapina.mywire.org".extraConfig = ''
      reverse_proxy localhost:8123
    '';
  };

  # Configure backups
  services.restic = {
    backups = {
      b2 = {
        paths = [ "/home/juan/Sync" ];
        exclude = [ "/home/juan/Sync/minecraft-backups" ];
        repository = "rclone:b2-backups:juanibiapina-backups";
        rcloneConfigFile = "/home/juan/.config/rclone/rclone.conf";
        initialize = true;
        passwordFile = "/home/juan/Sync/secrets/restic-backups-password";
        pruneOpts = [
          "--keep-daily 7"
          "--keep-weekly 4"
          "--keep-monthly 6"
          "--max-repack-size 500M"
        ];
        timerConfig = {
          OnCalendar = "02:00";
        };
        # Runs as ExecStopPost, where systemd sets SERVICE_RESULT, EXIT_CODE and
        # INVOCATION_ID. A run stopped by SIGTERM (systemctl stop, shutdown)
        # still has SERVICE_RESULT=success, so EXIT_CODE tells it apart. A
        # failed ping must not fail the unit: it would skip the module's
        # cleanup after this command.
        backupCleanupCommand = ''
          ping="https://hc-ping.com/$(cat /home/juan/Sync/secrets/mini.healthchecks.backup.uuid || true)"
          if [ "$SERVICE_RESULT" = success ] && [ "$EXIT_CODE" = exited ]; then
            ${lib.getExe pkgs.curl} -fsS -m 10 --retry 5 -o /dev/null "$ping" || true
          else
            journalctl _SYSTEMD_INVOCATION_ID="$INVOCATION_ID" -o cat --no-pager | tail -n 100 \
              | ${lib.getExe pkgs.curl} -fsS -m 10 --retry 5 -o /dev/null --data-binary @- "$ping/fail" || true
          fi
        '';
      };
    };
  };

  # Configure keys for syncthing
  services.syncthing = {
    cert = "/home/juan/Sync/secrets/mini.syncthing.cert.pem";
    key = "/home/juan/Sync/secrets/mini.syncthing.key.pem";
  };

  # Self-hosted Github Actions runner
  services.github-runners = {
    mini = {
      enable = true;
      name = "mini";
      tokenFile = "/home/juan/Sync/secrets/mini.github-runner.token";
      url = "https://github.com/juanibiapina/dotfiles";
      replace = true;
      # ssh lets actions/checkout use the CI_DEPLOY_KEY secret
      extraPackages = [ pkgs.openssh ];
    };
  };

  # agenix places home-manager secrets under $XDG_RUNTIME_DIR/agenix, but
  # the activation runs as a system service with no user session, so the
  # variable is unset and the script aborts under `set -u`. juan has linger
  # enabled, so /run/user/1000 exists from boot.
  systemd.services.home-manager-juan = {
    environment.XDG_RUNTIME_DIR = "/run/user/1000";
    after = [ "user-runtime-dir@1000.service" ];
    requires = [ "user-runtime-dir@1000.service" ];
  };

  # Configure auto upgrade of the system
  system.autoUpgrade = {
    enable = true;
    dates = "Mon *-*-* 03:00:00";
    allowReboot = true;
    flake = "github:juanibiapina/dotfiles";
    flags = [ "--refresh" ];
  };

  # Only upgrade system if the actual flake upgrade has successfully run on Github Actions on the same day
  systemd.services.nixos-upgrade = {
    after = [ "pre-upgrade.service" ];
    before = [ "post-upgrade.service" ];
    requires = [ "pre-upgrade.service" "post-upgrade.service" ];
    unitConfig = {
      ConditionPathExists = "/run/nixos-upgrade/should-upgrade";
    };
  };

  systemd.services.pre-upgrade = {
    description = "Check if today is the first Monday of the month and if Github upgrade build is successful";
    path = with pkgs; [ gh jq git ];
    script = ''
      # Check if today is the first Monday of the month
      today=$(date -u +"%Y-%m-%d")
      first_monday=$(date -u -d "$(date -u +%Y-%m-01) +$(( (8 - $(date -u -d "$(date -u +%Y-%m-01)" +%u)) % 7 )) days" +%Y-%m-%d)

      if [ "$today" != "$first_monday" ]; then
        echo "Not the first Monday of the month. Skipping upgrade."
        exit 0
      fi

      # Check if today's flake upgrade GitHub Actions run succeeded
      export GH_TOKEN=$(cat /home/juan/Sync/secrets/mini-github.token)
      conclusion="$(gh run list --repo juanibiapina/dotfiles --limit 1 -w "Update flake" --created "$today" --status success --json conclusion | jq -r -e '.[] | .conclusion')"

      if [ "$conclusion" != "success" ]; then
        echo "Upgrade build not successful. Skipping."
        echo "Actual conclusion: $conclusion"
        echo "This is not reported because there's already an e-mail notification when the Github action fails"
        exit 1
      fi

      # Mark upgrade as allowed
      mkdir -p /run/nixos-upgrade
      touch /run/nixos-upgrade/should-upgrade

      echo "Latest upgrade build is successful, upgrading system"
    '';
    serviceConfig = {
      Type = "oneshot";
    };
  };

  # Notify healthchecks.io after upgrade
  # This has to run within 1 minute of the upgrade otherwise the machine is rebooted
  systemd.services.post-upgrade = {
    description = "Notify healthchecks.io after upgrade";
    after = [ "nixos-upgrade.service" ];
    wants = [ "nixos-upgrade.service" ];
    unitConfig = {
      ConditionPathExists = "/run/nixos-upgrade/should-upgrade";
    };
    path = with pkgs; [ curl ];
    script = ''
      echo "Reporting to healthchecks.io"

      # get result of pre-upgrade.service
      result=$(systemctl show -p ActiveState --value pre-upgrade.service)

      # check if it ran successfully
      # oneshot units are 'inactive' after they run successfully
      if [[ "$result" != "inactive" ]]; then
        # 5 seconds timeout, retry 5 times
        curl -m 5 --retry 5 "https://hc-ping.com/$(cat /home/juan/Sync/secrets/mini.healthchecks.upgrade.uuid)/fail"

        exit 0
      fi

      # get result of nixos-upgrade.service
      result=$(systemctl show -p ActiveState --value nixos-upgrade.service)

      # check if it ran successfully
      # oneshot units are 'inactive' after they run successfully
      if [[ "$result" != "inactive" ]]; then
        # 5 seconds timeout, retry 5 times
        curl -m 5 --retry 5 "https://hc-ping.com/$(cat /home/juan/Sync/secrets/mini.healthchecks.upgrade.uuid)/fail"

        exit 0
      fi

      curl -m 5 --retry 5 "https://hc-ping.com/$(cat /home/juan/Sync/secrets/mini.healthchecks.upgrade.uuid)"
    '';
    serviceConfig = {
      Type = "oneshot";
    };
  };

  # Run garbage collection after successful upgrade
  systemd.services.post-upgrade-gc = {
    description = "Run garbage collection after successful upgrade";
    after = [ "post-upgrade.service" ];
    wants = [ "post-upgrade.service" ];
    unitConfig = {
      ConditionPathExists = "/run/nixos-upgrade/should-upgrade";
    };
    path = with pkgs; [ nix ];
    script = ''
      # Only run if post-upgrade was successful
      result=$(systemctl show -p ActiveState --value post-upgrade.service)

      # check if it ran successfully
      # oneshot units are 'inactive' after they run successfully
      if [[ "$result" != "inactive" ]]; then
        echo "post-upgrade service failed, skipping garbage collection"
        exit 0
      fi

      echo "Running garbage collection"
      nix-collect-garbage --delete-older-than 14d
    '';
    serviceConfig = {
      Type = "oneshot";
    };
  };

  # Clean up the flag file after a successful upgrade
  systemd.services.clean-upgrade-flag = {
    description = "Remove upgrade flag after system upgrade";
    after = [ "post-upgrade-gc.service" ];
    wantedBy = [ "multi-user.target" ];
    serviceConfig.Type = "oneshot";
    script = "rm -f /run/nixos-upgrade/should-upgrade";
  };

  # This option defines the first version of NixOS you have installed on this particular machine,
  # and is used to maintain compatibility with application data (e.g. databases) created on older NixOS versions.
  #
  # Most users should NEVER change this value after the initial install, for any reason,
  # even if you've upgraded your system to a new NixOS release.
  #
  # This value does NOT affect the Nixpkgs version your packages and OS are pulled from,
  # so changing it will NOT upgrade your system.
  #
  # This value being lower than the current NixOS release does NOT mean your system is
  # out of date, out of support, or vulnerable.
  #
  # Do NOT change this value unless you have manually inspected all the changes it would make to your configuration,
  # and migrated your data accordingly.
  #
  # For more information, see `man configuration.nix` or https://nixos.org/manual/nixos/stable/options#opt-system.stateVersion .
  system.stateVersion = "23.11"; # Did you read the comment?
}
