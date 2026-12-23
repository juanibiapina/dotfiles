# Maria's screen, for following recipes on YouTube while cooking: a few big buttons that work by touch.
# These are defaults, so what she changes in Settings wins.
{ lib, pkgs, ... }:

let
  # Unsplash photo 1490818387583-1baba5e638af, https://unsplash.com/license
  wallpaper = "file://${./wallpaper.jpg}";
  dock = pkgs.gnomeExtensions.dash-to-dock;

  chrome = pkgs.google-chrome.override {
    commandLineArgs = lib.concatStringsSep " " [
      "--no-first-run" # no terms dialog and other questions
      "--ozone-platform=wayland"
      "--enable-wayland-ime" # opens the on-screen keyboard on text fields
    ];
  };

  youtube = pkgs.makeDesktopItem {
    name = "youtube";
    desktopName = "YouTube";
    icon = "${./youtube.svg}";
    exec = "${lib.getExe chrome} --start-maximized --app=https://www.youtube.com/";
    # The app id Chrome gives this window, so the dock shows it on this button.
    startupWMClass = "chrome-www.youtube.com__-Default";
  };
in
{
  environment.systemPackages = [ chrome dock youtube ];

  programs.dconf.profiles.user.databases = [{
    settings = {
      "org/gnome/shell" = {
        enabled-extensions = [ dock.extensionUuid ];
        favorite-apps = [ "youtube.desktop" "google-chrome.desktop" "org.gnome.Settings.desktop" ];
      };
      "org/gnome/shell/extensions/dash-to-dock" = {
        dock-position = "BOTTOM";
        dock-fixed = true;
        dash-max-icon-size = lib.gvariant.mkInt32 80;
        click-action = "minimize";
        disable-overview-on-startup = true;
        show-show-apps-button = false;
        show-trash = false;
        show-mounts = false;
        custom-theme-shrink = false;
        custom-background-color = true;
        background-color = "#ffffff";
        transparency-mode = "FIXED";
        background-opacity = 0.85;
      };

      "org/gnome/desktop/background" = {
        picture-uri = wallpaper;
        picture-uri-dark = wallpaper;
        picture-options = "zoom";
      };
      "org/gnome/desktop/interface" = {
        accent-color = "red";
        text-scaling-factor = 1.25;
      };

      # A paused video no longer keeps the screen on, and her hands are busy.
      "org/gnome/desktop/session".idle-delay = lib.gvariant.mkUint32 1800;
      "org/gnome/settings-daemon/plugins/power" = {
        idle-dim = false;
        sleep-inactive-ac-type = "nothing";
      };
      "org/gnome/desktop/screensaver".lock-enabled = false;
    };
  }];

  programs.chromium = {
    enable = true;
    extraOpts = {
      DefaultBrowserSettingEnabled = false;
      MetricsReportingEnabled = false;
      PrivacySandboxPromptEnabled = false;
      PromotionsEnabled = false;
    };
  };
}
