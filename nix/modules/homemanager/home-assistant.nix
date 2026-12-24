{ config, lib, pkgs, ... }:

let
  secret = ../../secrets/home-assistant-token.age;
  hass = pkgs.writers.writePython3Bin "hass" {
    libraries = [ pkgs.python3Packages.websockets ];
    flakeIgnore = [ "E501" ];
  } (builtins.readFile ./home-assistant/hass.py);
in
{
  home.packages = [ hass ];

  # Start the companion app hidden at login. Its own "launch on login" helper
  # always shows the window, so that helper is disabled; the app's setting may
  # still show as on.
  launchd.agents.home-assistant = lib.mkIf pkgs.stdenv.hostPlatform.isDarwin {
    enable = true;
    config = {
      ProgramArguments = [
        "/bin/sh"
        "-c"
        "/usr/bin/pgrep -qx 'Home Assistant' || exec /usr/bin/open -gj -a 'Home Assistant'"
      ];
      RunAtLoad = true;
    };
  };

  home.activation.disableHomeAssistantLauncher = lib.mkIf pkgs.stdenv.hostPlatform.isDarwin (
    lib.hm.dag.entryAfter [ "writeBoundary" ] ''
      run /bin/launchctl disable "gui/$(/usr/bin/id -u)/io.robbie.HomeAssistant.Launcher"
    ''
  );

  age.secrets = lib.mkIf (builtins.pathExists secret) {
    home-assistant-token = {
      file = secret;
      path = "${config.xdg.configHome}/home-assistant/token";
      mode = "600";
      symlink = false;
    };
  };
}
