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
      description = "Rebase dotfiles onto origin/main and re-link stow packages";
      after = [ "network-online.target" ];
      wants = [ "network-online.target" ];

      path = with pkgs; [ checkout-update bash git git-crypt openssh stow findutils gnumake coreutils ];

      serviceConfig = {
        Type = "oneshot";
        User = "juan";
        Group = "users";
        WorkingDirectory = "/home/juan/workspace/juanibiapina/dotfiles";
      };

      script = ''
        echo "Rebasing the checkout onto origin/main..."
        checkout-update

        echo "Linking dotfiles..."
        ./scripts/link-dotfiles.bash
      '';
    };

    systemd.timers.dotfiles-autoupdate = {
      description = "Daily dotfiles pull and stow";
      wantedBy = [ "timers.target" ];

      timerConfig = {
        OnCalendar = "*-*-* 04:00:00";
        Persistent = true;
      };
    };
  };
}
