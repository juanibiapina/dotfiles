# Juan's rules for hasi work

These are Juan's personal rules for the hasi projects under this folder, such as `gitbutler.com/hasi`. Where they differ from a repo's own `AGENTS.md`, follow these.

- Put every piece of work in a topic, even a single changeset: start it with `hasi topic new "<name>" --tag <tag> -d "<what it is for>"`, or join one with `hasi new --topic <name>` or `hasi edit <id> --topic <name>`. Split the work into small changesets inside the topic.
- Create every changeset in the `team` namespace: pass `-n team` to every `hasi new`. hasi has no setting for a default namespace and a topic has none of its own, so a changeset without `-n team` lands in `~<you>`. If you find one there, move it with `hasi move <id> team`.
- Run `cargo test -p <crate>` for each crate you changed instead of `cargo test --workspace`, which has run for over 30 minutes here and blocks the session. Keep clippy and `scripts/e2e.sh` as the repo's `AGENTS.md` asks, run long checks in the background with `gob`, and put the crates you tested in the `tests` attestation's title.
- Work in the checkout the session started in, and use no other worktree. When the repo's `AGENTS.md` says to run `hasi worktree add` (CLI releases), ask Juan instead.
- Other sessions work in this checkout at the same time, so work in parallel with them instead of waiting or unapplying their changesets. Keep your changes apart: start a changeset with `hasi new --empty` or name your paths after the title, and record with `hasi record -c <id> <paths or hunk ids>` rather than a bare `hasi record`. Leave other sessions' files, applied changesets and unrecorded edits as they are. Format only your own files, with `rustfmt --edition 2024 <file>...`, since `cargo fmt` formats theirs too.
- Land only when Juan asks for that landing ("land", "land when ready"). Landing deploys hasi.ai. Marking ready and moving to `team` don't need to wait for him.
- Before you fix a bug or build a feature, find its task with `hasi task list` or create it with `hasi task new`, claim it with `hasi task claim <n>`, and link the changeset with `--task <n> --completes`.
- Before you call a change to hasi.ai's server ready, run that server (`hasi-hosted`) locally against a throwaway Postgres with test data, and check the pages it changes. `scripts/e2e.sh` runs `hasi serve` only.
- Where one of Juan's skills says commit, branch or `but`, use hasi changesets and topics instead.
