---
name: commit
description: Use when a change you made works and is not committed yet, or when the user asks to commit, merge or "land".
---

# Commit

Commit each small change as soon as it works, without waiting for the user to ask. Give each commit one purpose, and split changes that serve several.

Review the uncommitted changes and recent commit style. Load the `documentation` skill and write the message by its rules. Commit only the changes that belong to the request. Other sessions edit this checkout too. Read each file's diff and leave out lines this session did not write, including lines inside a hunk you changed.

Always use GitButler. Load the `but` skill and commit with `but` directly. Commit to a new branch named after the ticket if one exists (e.g. `PROJ-123-short-description`), otherwise after the change. Put later commits for the same task on the branch the session already created.

When the user asks to merge, run the `ship-checklist` skill, then `but merge <branch> --yes` for each branch this session created. It pushes to the target branch. Other sessions' applied branches are theirs, whatever the wording ("all branches", "everything"): list them and ask before merging one.

When the user says "land", commit, then merge as above.

When a `but` command fails with `Setup required`, run `but setup`, tell the user the repository was converted, and retry the command. Setup keeps the current branch and uncommitted changes.

Amend an unpublished local commit when a small fix clearly belongs with that commit's intent. Ask before rewriting pushed, reviewed, or shared history.

## Guardrails

- Push or force push only when the user asks.
- Use non-interactive commands; no terminal is attached to answer prompts.
- Run destructive commands (`reset --hard`, `clean`, `branch -D`, `but discard`) only on request.
- Leave out files that likely hold secrets, and skip empty commits.
