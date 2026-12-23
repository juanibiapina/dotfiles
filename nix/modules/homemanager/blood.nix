{ config, ... }:

# The Blood formula ships an agent skill written for its compiler version.
# Link to Homebrew's copy so `make` upgrades both together.
{
  home.file.".agents/skills/blood".source =
    config.lib.file.mkOutOfStoreSymlink "/opt/homebrew/opt/blood/libexec/share/skill";
  home.file.".claude/skills/blood".source =
    config.lib.file.mkOutOfStoreSymlink "${config.home.homeDirectory}/.agents/skills/blood";
}
