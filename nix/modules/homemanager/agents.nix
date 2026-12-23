{ config, inputs, lib, ... }:

with lib;

let
  homeDir = config.home.homeDirectory;
  ownPromptsDir = ../../../agents/prompts;
  ownPromptsRuntimeDir = "${homeDir}/workspace/juanibiapina/dotfiles/agents/prompts";

  promptTargets = [
    ".pi/agent/prompts"
    ".claude/commands"
  ];

  promptEntries =
    let
      files = filterAttrs (name: type:
        (type == "regular" || type == "symlink") && hasSuffix ".md" name
      ) (builtins.readDir ownPromptsDir);
      names = attrNames files;
    in builtins.listToAttrs (concatMap (dir:
      map (name: {
        name = "${dir}/${name}";
        value.source = config.lib.file.mkOutOfStoreSymlink "${ownPromptsRuntimeDir}/${name}";
      }) names
    ) promptTargets);
in

{
  imports = [ ./agent-skills.nix ];

  modules.agent-skills = {
    enable = true;

    ownSkillsDir = ../../../agents/skills;
    ownSkillsRuntimeDir = "${homeDir}/workspace/juanibiapina/dotfiles/agents/skills";

    mirrorDirs = {
      claude-code = ".claude/skills";
    };

    sources = {
      browse-cli = {
        src = inputs.browse-cli;
        subdir = "skills";
        pick = [ "browse" ];
      };
      shadcn = {
        src = inputs.shadcn-ui-skills;
        subdir = "skills";
        pick = [ "shadcn" ];
      };
      cloudflare = {
        src = inputs.cloudflare-skill;
        subdir = "skills";
        pick = [ "cloudflare" ];
      };
      slidev = {
        src = inputs.slidev-skills;
        subdir = "skills";
        pick = [
          "slidev"
        ];
      };
      simple-english = {
        src = inputs.simple-english-skill;
        subdir = "skills";
        pick = [ "simple-english" ];
      };
      websearch = {
        src = inputs.websearch;
        subdir = "skills";
      };
      impeccable = {
        src = inputs.impeccable-skills;
        subdir = ".agents/skills";
      };
      expo = {
        src = inputs.expo-skills;
        subdir = "plugins/expo/skills";
        pick = [
          "eas-app-stores"
          "eas-simulator"
          "eas-update-insights"
          "eas-workflows"
          "expo-animation"
          "expo-data-fetching"
          "expo-design-system"
          "expo-dev-client"
          "expo-examples"
          "expo-module"
          "expo-native-ui"
          "expo-overview"
          "expo-router"
          "expo-ui"
        ];
      };
      gogcli = {
        src = inputs.gogcli;
        subdir = ".agents/skills";
        pick = [ "gog" "gog-gmail" "gog-calendar" "gog-drive" "gog-sheets" ];
      };
      typesafe-ai = {
        src = inputs.typesafe-ai-skills;
        subdir = "skills";
        pick = [ "typesafe-ai" ];
      };
    };
  };

  home.file = promptEntries;
}
