{
  imports = [
    ../../modules/homemanager/agents.nix
    ../../modules/homemanager/gitbutler.nix
    ../../modules/homemanager/bat.nix
    ../../modules/homemanager/pi-extensions.nix
    ../../modules/homemanager/pi-sessions-sync.nix
    ../../modules/homemanager/pi-catalog.nix
    ../../modules/homemanager/gh.nix
    ../../modules/homemanager/kp.nix
    ../../modules/homemanager/rclone.nix
    ../../modules/homemanager/shell-env.nix
    ../../modules/homemanager/google.nix
    ../../modules/homemanager/hcloud.nix
    ../../modules/homemanager/home-assistant.nix
    ../../modules/homemanager/android.nix
    ../../modules/homemanager/zerocoding-app.nix
    ../../modules/homemanager/browse-cli.nix
  ];

  # Home Manager required configuration
  home.username = "juan";

  # This value determines the Home Manager release that your configuration is
  # compatible with. This helps avoid breakage when a new Home Manager release
  # introduces backwards incompatible changes.
  #
  # You should not change this value, even if you update Home Manager. If you do
  # want to update the value, then make sure to first check the Home Manager
  # release notes.
  home.stateVersion = "23.11"; # Please read the comment before changing.

  home.file = {
    ".config/nix/nix.conf".text = ''
      keep-derivations = true
      keep-outputs = true
      experimental-features = nix-command flakes
      substituters = https://cache.nixos.org https://nix-community.cachix.org
      trusted-public-keys = cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY= nix-community.cachix.org-1:mB9FSh9qf2dCimDSUo8Zy7bkq5CX+/rkCWyvRCYg3Fs=
    '';
  };

  # Home Manager can also manage your environment variables through
  # 'home.sessionVariables'. These will be explicitly sourced when using a
  # shell provided by Home Manager. If you don't want to manage your shell
  # through Home Manager then you have to manually source 'hm-session-vars.sh'
  # located at either
  #
  #  ~/.nix-profile/etc/profile.d/hm-session-vars.sh
  #
  # or
  #
  #  ~/.local/state/nix/profiles/profile/etc/profile.d/hm-session-vars.sh
  #
  # or
  #
  #  /etc/profiles/per-user/juan/etc/profile.d/hm-session-vars.sh
  #
  home.sessionVariables = {
    # EDITOR = "emacs";
  };
}
