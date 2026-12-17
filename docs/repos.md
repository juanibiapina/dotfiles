# Repos

## Personal

- `juanibiapina/dotfiles`: Nix flakes, Home Manager and Stow config for Juan's macOS and NixOS hosts, plus his agent skills, prompts, pi config and the `dev` CLI
- `juanibiapina/Oura-Home-Assistant-Integration`: fork of `louispires/Oura-Home-Assistant-Integration`, the Oura Ring integration on mini's Home Assistant; branch `oura-intraday-history` adds hourly statistics and a history calendar, offered upstream in louispires/Oura-Home-Assistant-Integration#93
- `juanibiapina/feedo`: Feedo, a daily developer newsletter that a pi agent writes each weekday from RSS feeds, Hacker News and TLDR emails
- `juanibiapina/deltoids`: Rust code review toolkit: a diff pager with tree-sitter context, a TUI over the working tree, and a browser PR reviewer
- `juanibiapina/todo`: `todo` CLI and TUI, a per-directory todo list stored in one Markdown file
- `juanibiapina/zero`: Zero, Juan's todo assistant (API on Cloudflare Workers, web app, Expo mobile agent), plus the ZeroApps platform (Vault, Errors, dashboard, docs, landing at zeroapps.dev)
- `juanibiapina/jobs`: scheduled GitHub Actions jobs for Juan's GitHub account
- `juanibiapina/cragstronauts`: Cragstronauts, a web app for coordinating one group climbing trip (Cloudflare Worker, Durable Object, React). Origin is `cgcess/cragstronauts`
- `juanibiapina/juanibiapina.github.io`: Juan's blog at juanm.dev (Astro, GitHub Pages)
- `juanibiapina/minecraft`: Claudia, a Minecraft bot whose mind is a pi session, controlled through mineflayer
- `juanibiapina/finance`: monthly personal finance review with pi, using N26 transactions and Google Sheets
- `juanibiapina/websearch`: `websearch` CLI for multi-provider web search and page extraction, used by the `web-search` skill
- `juanibiapina/trading`: day trading plan, rules and journal that an agent works from
- `juanibiapina/browse-cli`: `browse` CLI and Chrome extension that let agents control Chrome, used by the `browse` skill
- `juanibiapina/gob`: `gob`, a process manager that lets agents start background jobs and read their logs and status later
- `juanibiapina/juanibiapina`: Juan's GitHub profile README
- `juanibiapina/bahratal`: static, mobile-first bouldering guide for Bahratal in Saxon Switzerland, at juanm.dev/bahratal
- `juanibiapina/kao`: experiment that records which files each command changes, for agents working in a Git repository
- `juanibiapina/lovely-girl-house`: 3D model and browser viewer of a house in Berlin, built from CAD plans, a Matterport scan and photos
- `juanibiapina/do-orm`: minimal type-safe ORM for SQLite in Cloudflare Durable Objects
- `juanibiapina/bmo`: `bmo`, a host where agents build native macOS desktop apps (Rust, on gpui-shell); apps live in `~/.config/bmo/apps`
- `juanibiapina/gpui-kit`: fork of `longbridge/gpui-kit` that bmo builds against; a GitButler workspace over upstream `main` with one branch per fix

## Work (GitButler)

- `gitbutlerapp/gitbutler`: the GitButler monorepo: desktop app (Tauri, Rust, Svelte), `but` CLI, and shared packages such as `design-core`
- `gitbutlerapp/but-dev`: but.dev, the GitButler mesh: site, mesh server and `but mesh` for moving unfinished work between machines and agents
- `gitbutlerapp/grit`: Grit, a Git engine in Rust (`grit-lib` and the `grit` client)
- `gitbutlerapp/butler-prototype`: Butler, a prototype of a version control model with immutable commits, branches applied in parallel and conflicts kept as versions (Rust, `butler` CLI and playground)
- `gitbutlerapp/gitbutler-code`: GitButler Code, code hosting at code.gitbutler.com built on Grit
- `gitbutlerapp/gitwal`: Narwal, Git hosting over smart HTTP with an S3 write-ahead log as the source of truth
- `gitbutlerapp/web`: GitButler web services: the API (butler), Rails app and workers
- `gitbutlerapp/gitbutler-docs`: GitButler documentation at docs.gitbutler.com
- `gitbutlerapp/blogerator`: GitButler blog (Next.js, MDX posts)
- `gitbutlerapp/diffy`: Briefs, a Rust CLI that publishes focused code reviews from local git to a hosted web app
- `gitbutlerapp/gist`: gist.pub, which publishes a file or folder to a secret URL (`gpub` CLI, Next.js app on Vercel)
- `gitbutlerapp/test-results`: test result collection and flaky-test analysis for GitButler's CI, at tests.but.dev
- `gitbutlerapp/but-industries`: But Industries, a software factory where Claude Code agents take issues through a defined process
- `gitbutlerapp/grit-maintainer`: Grit Factory, Cursor cloud agents on Vercel that build the Grit roadmap and dogfood it
- `gitbutlerapp/meshy`: meshie, a Slack bot in #meshy that runs a Cursor cloud agent per thread for but-dev ops and PRs
- `gitbutlerapp/hermes-setup`: jobs, scripts and skills for Hermes, GitButler's automation machine
- `gitbutlerapp/hermes-setup-web`: internal dashboard for the Hermes paper-cut catalog, at butnet.gitbutler.com
- `gitbutlerapp/butgym-setup`: Butgym, an environment that turns real agent problems with `but` into test and benchmark scenarios
- `gitbutlerapp/but-bench`: behavioral benchmark measuring how well agents operate the `but` CLI
- `gitbutlerapp/version-control-bench`: benchmark comparing git, Jujutsu and GitButler as agent tooling, at vcbench.dev
- `gitbutlerapp/agent-traces-donation-box`: share.gitbutler.com, where people donate agent transcripts that used `but`, for benchmark mining
- `gitbutlerapp/skill-soup`: shared Claude Code skills for the GitButler team
- `gitbutlerapp/butscale`: GitButler product explorations, discussion notes and research
- `gitbutlerapp/discord-slack`: bridge that mirrors Discord community channels into Slack and relays replies back
- `gitbutlerapp/slop-gb`: Rust prototype of a tool built on git, written as small verifiable units
- `gitbutlerapp/stack-testing`: scratch repo for testing stacked branches and PRs in GitButler
- `gitbutlerapp/design-core`: old home of the GitButler design tokens, now in `gitbutlerapp/gitbutler` at `packages/design-core`

## Open source

- `earendil-works/pi`: pi, the coding agent Juan uses: agent loop, LLM API, TUI and CLI
- `herdrdev/herdr-core`: herdr-core (`hc`), a runtime that keeps terminals and coding agents alive and lets agents start and message each other
- `herdrdev/herdr-app`: Herdr, the GPUI desktop app over herdr-core that Juan runs on his Macs
- `backnotprop/plannotator`: Plannotator, a tool to annotate agent plans, review diffs and PRs, and send feedback to the agent
- `git/git`: Git
- `GitoxideLabs/gitoxide`: gitoxide, Git in Rust (`gix` crate and CLI)
- `jj-vcs/jj`: Jujutsu, a Git-compatible VCS
- `moonframehq/moonframe`: Moonframe, a desktop app framework in Rust and Luau where an agent reshapes the running app
- `ivankovic/omnidiff`: OmniDiff, a content-aware diffing library
- `moritzwilksch/diffle`: diffle, a browser diff reviewer that sends line comments to an agent or to GitHub
- `tridactyl/tridactyl`: Tridactyl, a Vim-like Firefox extension
