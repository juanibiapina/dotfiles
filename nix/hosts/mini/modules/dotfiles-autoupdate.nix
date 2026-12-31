{ config, lib, pkgs, ... }:
with lib;
let
  cfg = config.modules.dotfiles-autoupdate;
  checkout-update = pkgs.callPackage ./checkout-update.nix { };
in {
  options.modules.dotfiles-autoupdate = {
    enable = mkEnableOption "dotfiles-autoupdate";
  };

  config = mkIf cfg.enable {
    systemd.services.dotfiles-autoupdate = {
      description = "Rebase dotfiles onto origin/main and apply them with make";
      # A switch during the monthly upgrade could put the older configuration back
      after = [ "network-online.target" "nixos-upgrade.service" ];
      wants = [ "network-online.target" ];
      # make switches the system from inside this unit
      restartIfChanged = false;

      path = [ checkout-update ];

      serviceConfig = {
        Type = "oneshot";
        User = "juan";
        Group = "users";
        WorkingDirectory = "/home/juan/workspace/juanibiapina/dotfiles";
      };

      script = ''
        echo "Rebasing the checkout onto origin/main..."
        checkout-update

        echo "Applying dotfiles..."
        ${getExe pkgs.zsh} -l -i -c make
      '';
    };

    systemd.timers.dotfiles-autoupdate = {
      description = "Daily dotfiles pull and make";
      wantedBy = [ "timers.target" ];

      timerConfig = {
        # Before the 04:00 retro, which a reboot after a kernel change would kill
        OnCalendar = "*-*-* 03:30:00";
        Persistent = true;
      };
    };
  };
}
