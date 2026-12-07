Daily retro. Use the `retro` skill on every pi session that started yesterday, from any host, to find improvements to the agent's prompts and config in this repo. You run unattended, so report through GitHub issues instead of waiting for approval.

**Sessions:** yesterday is `date -d yesterday +%F` in this machine's local time. The sessions are the files under `~/.pi/agent/sessions/` whose session header timestamp (UTC) falls within that local day; the folder syncs sessions from every host. Skip the sessions of this job, whose first user message starts with "Daily retro."

**Triage:** a day holds up to a few hundred sessions and tens of MB, so use the `pi-sessions` skill to build one row per session first: working directory, first user message, user message count, tool error count, duration, and skills loaded. Read in depth only the sessions that show corrections, re-steers, tool errors, retries, or unusual length, plus a sample of the common workflows to judge which guidance is used.

**Factory reviews:** read the comments, reviews, and inline comments `juanibiapina` made yesterday on PRs authored by `app/zerocoding-app` (`gh search prs --author app/zerocoding-app --updated <day>`). Each one is a sign the factory missed something: state the general rule that would have prevented it, worded to apply beyond that PR, and where it should live.

**Job logs:** read yesterday's journals of the agent jobs and of `dotfiles-autoupdate` on this machine, system and user units, with the commands in `docs/mini.md` and `sudo -n` so they never wait for a password. Every failed run and every warning is a finding, including `agent-job: could not update`, except a fetch failure during that day's GitHub outage.

**Findings:** each finding states the problem, the evidence (session file paths with the relevant quote, comment links, or journal lines), the proposed change, and its target: a file in this repo, or for a job log, the state on this machine to fix. Load the `writing-skills` skill before wording a change to a skill or prompt. When nothing is worth encoding, open nothing and say so.

**Reporting:** list the open issues labeled `retro` in `juanibiapina/dotfiles`. When one already covers a finding, comment the new evidence on it. Open each other finding as its own issue with `gh issue create -R juanibiapina/dotfiles --label retro`, at most 5 per run, highest value first; its body is what **Findings** lists. Add no other label, so Juan picks which ones get `factory`. Run every `gh` write with `~/.config/zerocoding-app/bin/gh` so the bot authors it.
