{ config, lib, ... }:

let
  stateDir = "${config.home.homeDirectory}/.local/state/agenix";
in
{
  # Upstream's Crashed = false restarts the agent after every clean exit, so it
  # decrypts every 10s forever. Restart only on failure.
  # https://github.com/ryantm/agenix/issues/372
  # https://github.com/ryantm/agenix/pull/352 (fix, unmerged)
  launchd.agents.activate-agenix.config.KeepAlive = lib.mkForce {
    SuccessfulExit = false;
  };

  # The default $TMPDIR loses files unread for 3 days (macOS dirhelper). The
  # loop above used to rewrite them; without it, secrets would vanish.
  age.secretsDir = "${stateDir}/secrets";
  age.secretsMountPoint = "${stateDir}/generations";
}
