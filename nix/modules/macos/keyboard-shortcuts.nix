{ ... }:

{
  system.defaults.CustomUserPreferences = {
    "com.apple.symbolichotkeys" = {
      AppleSymbolicHotKeys = {
        # Disable default screenshot shortcuts
        "28" = { enabled = 0; };  # ⇧⌘3 - Save picture of screen
        "29" = { enabled = 0; };  # ⌃⇧⌘3 - Copy picture of screen
        "184" = {
          enabled = 1;
          value = {
            parameters = [ 114 15 1441792 ];  # ⌃⇧⌘R - Screenshot and recording options
            type = "standard";
          };
        };

        # Flameshot owns ⇧⌘E; macOS copies a picture of an area on ⌃⇧⌘E
        "30" = { enabled = 0; };  # ⇧⌘4 - Save picture of area
        "31" = {
          enabled = 1;
          value = {
            parameters = [ 101 14 1441792 ];  # ⌃⇧⌘E - Copy picture of area
            type = "standard";
          };
        };

        # Disable input source switching shortcuts (interfere with tmux C-Space prefix)
        "60" = { enabled = 0; };  # ⌃Space - Select previous input source
        "61" = { enabled = 0; };  # ⌃⌥Space - Select next input source

        # Disable Finder search window (was ⌥⌘Space)
        "65" = { enabled = 0; };

        # Remap Spotlight to ⌥⌘Space
        "64" = {
          enabled = 1;
          value = {
            parameters = [ 32 49 1572864 ];  # ⌥⌘Space - Show Spotlight
            type = "standard";
          };
        };
      };
    };
  };
}
