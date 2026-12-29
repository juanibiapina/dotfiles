# Qwen3.8 27B with the pi adapter, served by llama.cpp for pi.
{ config, pkgs, ... }:

let
  model = "qwen3.8-27b-pi";
  port = 9931;
  # 131072 takes about 9 GB of memory on top of the 22 GB of weights.
  contextWindow = 65536;
  log = "${config.home.homeDirectory}/Library/Logs/llama-server.log";

  # The adapter was trained with thinking off, temperature 0.8 and top-p 1.0:
  # https://huggingface.co/harness-hub/Qwen3.8-27B-pi-adapted
  presets = pkgs.writeText "llama-presets.ini" ''
    version = 1

    [*]
    dedup-cache-models = true

    [${model}]
    hf-repo = Belluxx/Qwen3.8-27B-pi-adapted-GGUF-UD:UD-Q6_K
    ctx-size = ${toString contextWindow}
    parallel = 1
    cache-ram = 2048
    temp = 0.8
    top-p = 1.0
    min-p = 0
    spec-type = draft-mtp
    sleep-idle-seconds = 900
  '';
in
{
  home.packages = [ pkgs.llama-cpp ];

  # The router starts empty and loads the model on the first request.
  launchd.agents.llama-server = {
    enable = true;
    config = {
      ProgramArguments = [
        "${pkgs.llama-cpp}/bin/llama-server"
        "--host" "127.0.0.1"
        "--port" (toString port)
        "--models-preset" "${presets}"
      ];
      RunAtLoad = true;
      KeepAlive = true;
      StandardOutPath = log;
      StandardErrorPath = log;
    };
  };

  # pi's own llama.cpp provider needs network refreshes to list models, and
  # PI_OFFLINE turns those off.
  home.file.".pi/agent/models.json".text = builtins.toJSON {
    providers.local = {
      name = "Local";
      baseUrl = "http://127.0.0.1:${toString port}/v1";
      api = "openai-completions";
      apiKey = "local";
      compat = {
        supportsStore = false;
        supportsDeveloperRole = false;
        supportsReasoningEffort = false;
        maxTokensField = "max_tokens";
        thinkingFormat = "chat-template";
        chatTemplateKwargs = {
          enable_thinking."$var" = "thinking.enabled";
          reasoning_effort."$var" = "thinking.effort";
        };
      };
      models = [
        {
          id = model;
          name = "Qwen3.8 27B pi (local)";
          inherit contextWindow;
          maxTokens = 16384;
          reasoning = true;
          # The chat template accepts these three efforts. With thinking off, pi's
          # prompt makes the model leak a stray </think> into its replies.
          thinkingLevelMap = {
            off = null;
            minimal = null;
            low = "low";
            medium = "medium";
            high = null;
            xhigh = "xhigh";
          };
        }
      ];
    };
  };
}
