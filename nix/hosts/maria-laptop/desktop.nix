# Maria's screen, for following recipes on YouTube while cooking: a few big buttons that work by touch.
# These are defaults, so what she changes in Settings wins.
{ lib, pkgs, ... }:

let
  # Unsplash photo 1490818387583-1baba5e638af, turned so the fruit is under the dock, https://unsplash.com/license
  wallpaper = "file://${./wallpaper.jpg}";
  dock = pkgs.gnomeExtensions.dash-to-dock;
  blur = pkgs.gnomeExtensions.blur-my-shell;
  justPerfection = pkgs.gnomeExtensions.just-perfection;
  glass = pkgs.runCommand "glass" { passthru.extensionUuid = "glass@maria-laptop"; } ''
    mkdir -p $out/share/gnome-shell/extensions
    cp -r ${./glass} $out/share/gnome-shell/extensions/glass@maria-laptop
  '';
  extensions = [ dock blur justPerfection glass ];

  adBlocker = "ddkjiahejlhfcafbddmgiahcphecmpfh"; # uBlock Origin Lite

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
    # Starts on recipes, videos only (sp), since YouTube's home page is empty for people who reject its cookies.
    exec = "${lib.getExe chrome} --start-maximized \"--app=https://www.youtube.com/results?search_query=easy+dinner+recipes&sp=EgIQAQ%%3D%%3D\"";
    # The app id Chrome derives from that address, so the dock shows the window on this button. Also in glass/extension.js.
    startupWMClass = "chrome-www.youtube.com__results-Default";
  };

  whatsapp = pkgs.makeDesktopItem {
    name = "whatsapp";
    desktopName = "WhatsApp";
    icon = "${./whatsapp.svg}";
    exec = "${lib.getExe chrome} --start-maximized --app=https://web.whatsapp.com/";
    # The app id Chrome derives from that address, so the dock shows the window on this button.
    startupWMClass = "chrome-web.whatsapp.com__-Default";
  };
in
{
  environment.systemPackages = [ chrome youtube whatsapp pkgs.snapshot pkgs.adw-gtk3 ] ++ extensions;

  programs.dconf.profiles.user.databases = [{
    settings = {
      "org/gnome/shell" = {
        enabled-extensions = map (e: e.extensionUuid) extensions;
        favorite-apps = [ "youtube.desktop" "whatsapp.desktop" "google-chrome.desktop" "org.gnome.Snapshot.desktop" "org.gnome.Settings.desktop" ];
      };
      "org/gnome/shell/extensions/dash-to-dock" = {
        dock-position = "BOTTOM";
        # Hidden behind an open window until the pointer touches the bottom edge.
        dock-fixed = false;
        autohide = true;
        intellihide = true;
        intellihide-mode = "ALL_WINDOWS";
        require-pressure-to-show = false;
        dash-max-icon-size = lib.gvariant.mkInt32 48;
        click-action = "minimize";
        disable-overview-on-startup = true;
        show-show-apps-button = false;
        show-trash = false;
        show-mounts = false;
        custom-theme-shrink = false;
      };
      # Its current version, or it migrates settings on start and fails.
      "org/gnome/shell/extensions/blur-my-shell".settings-version = lib.gvariant.mkInt32 10;
      "org/gnome/shell/extensions/blur-my-shell/dash-to-dock" = {
        blur = true;
        pipeline = "pipeline_liquid_glass";
        style-dash-to-dock = lib.gvariant.mkInt32 0; # transparent
      };
      # Menus keep a stronger blur than the dock, so their text stays readable.
      "org/gnome/shell/extensions/blur-my-shell/popup".pipeline-auto-mode = true;
      # The glass extension styles the top bar.
      "org/gnome/shell/extensions/blur-my-shell/panel".blur = false;
      "org/gnome/shell/extensions/just-perfection" = {
        accessibility-menu = false;
        activities-button = false;
        support-notifier-type = lib.gvariant.mkInt32 0;
      };

      "org/gnome/desktop/background" = {
        picture-uri = wallpaper;
        picture-uri-dark = wallpaper;
        picture-options = "zoom";
      };
      "org/gnome/desktop/interface" = {
        accent-color = "red";
        color-scheme = "prefer-light";
        gtk-theme = "adw-gtk3"; # Chrome colors its tab strip from it
      };

      # A paused video no longer keeps the screen on, and her hands are busy. Sleep must not come before that.
      "org/gnome/desktop/session".idle-delay = lib.gvariant.mkUint32 1800;
      "org/gnome/settings-daemon/plugins/power" = {
        idle-dim = false;
        sleep-inactive-ac-timeout = lib.gvariant.mkInt32 2100;
        sleep-inactive-battery-timeout = lib.gvariant.mkInt32 2100;
      };
      "org/gnome/desktop/screensaver".lock-enabled = false;
    };
  }];

  programs.chromium = {
    enable = true;
    extensions = [ adBlocker ];
    extraOpts = {
      DefaultBrowserSettingEnabled = false;
      MetricsReportingEnabled = false;
      PrivacySandboxPromptEnabled = false;
      PromotionsEnabled = false;
      "3rdparty".extensions.${adBlocker} = {
        defaultFiltering = "complete"; # its default mode lets YouTube's ads through
        disableFirstRunPage = true;
      };
    };
  };
}
