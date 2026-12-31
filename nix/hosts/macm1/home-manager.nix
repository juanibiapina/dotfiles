{ config, ... }:

{
  imports = [
    ../../modules/homemanager/syncthing.nix
    ../../modules/homemanager/agents.nix
    ../../modules/homemanager/gitbutler.nix
    ../../modules/homemanager/blood.nix
    ../../modules/homemanager/bat.nix
    ../../modules/homemanager/pi-catalog.nix
    ../../modules/homemanager/pi-extensions.nix
    ../../modules/homemanager/pi-sessions-sync.nix
    ../../modules/homemanager/ssh.nix
    ../../modules/homemanager/gh.nix
    ../../modules/homemanager/kp.nix
    ../../modules/homemanager/shell-env.nix
    ../../modules/homemanager/mise.nix
    ../../modules/homemanager/google.nix
    ../../modules/homemanager/hcloud.nix
    ../../modules/homemanager/linear.nix
    ../../modules/homemanager/esphome.nix
    ../../modules/homemanager/home-assistant.nix
    ../../modules/homemanager/browse-cli.nix
    ../../modules/homemanager/firefox.nix
    ../../modules/homemanager/fseventsd-check.nix
    ../../modules/homemanager/moonlander-layout.nix
    ../../modules/homemanager/moonlander-recorder.nix
    ../../modules/homemanager/piano-recorder.nix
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

  # syncthing secrets
  age.secrets.macm1-syncthing-cert = {
    file = ../../secrets/macm1-syncthing-cert.age;
  };

  age.secrets.macm1-syncthing-key = {
    file = ../../secrets/macm1-syncthing-key.age;
  };

  services.syncthing = {
    key = config.age.secrets.macm1-syncthing-key.path;
    cert = config.age.secrets.macm1-syncthing-cert.path;
  };

  # Enable SSH module
  modules.ssh.enable = true;

  # The home.packages option allows you to install Nix packages into your
  # environment.
  home.packages = [
    # # Adds the 'hello' command to your environment. It prints a friendly
    # # "Hello, world!" when run.
    # pkgs.hello

    # # You can also create simple shell scripts directly inside your
    # # configuration. For example, this adds a command 'my-hello' to your
    # # environment:
    # (pkgs.writeShellScriptBin "my-hello" ''
    #   echo "Hello, ${config.home.username}!"
    # '')
  ];

  # Home Manager is pretty good at managing dotfiles. The primary way to manage
  # plain files is through 'home.file'.
  home.file = {
    # # Building this configuration will create a copy of 'dotfiles/screenrc' in
    # # the Nix store. Activating the configuration will then make '~/.screenrc' a
    # # symlink to the Nix store copy.
    # ".screenrc".source = dotfiles/screenrc;

    # # You can also set the file content immediately.
    # ".gradle/gradle.properties".text = ''
    #   org.gradle.console=verbose
    #   org.gradle.daemon.idletimeout=3600000
    # '';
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
