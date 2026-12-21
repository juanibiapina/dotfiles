{
  modules.agent-jobs.jobs.feedo = {
    calendar = [ "Mon..Fri 09:00 America/New_York" ];
    persistent = true;
    cwd = "/home/juan/workspace/juanibiapina/feedo";
    promptFile = "prompts/daily.md";
    pull = true;
    extensions = true;
  };

  modules.agent-jobs.jobs.retro = {
    calendar = [ "*-*-* 04:00 Europe/Berlin" ];
    persistent = true;
    cwd = "/home/juan/workspace/juanibiapina/dotfiles";
    promptFile = "agents/jobs/retro.md";
    pull = true;
    model = "openai-codex/gpt-6.2-sol";
    thinking = "high";
  };

  modules.agent-jobs.jobs.inbox = {
    calendar = [ "*:0/15" ];
    user = true;
    extensions = true;
    cwd = "/home/juan/workspace/juanibiapina/dotfiles";
    promptFile = "agents/jobs/inbox.md";
    gate = "agents/jobs/inbox-gate";
    pull = true;
    timeout = "30m";
  };

  modules.agent-jobs.jobs.notifications = {
    calendar = [ "*-*-* 05:00 Europe/Berlin" ];
    persistent = true;
    cwd = "/home/juan/workspace/juanibiapina/dotfiles";
    promptFile = "agents/jobs/clean-notifications.md";
    pull = true;
    model = "openai-codex/gpt-6.2-sol";
    timeout = "30m";
  };
}
