# Vibe — notes for agents

A Kehikot module: a terminal holding the Mistral Vibe CLI session that belongs to a place (project,
space, kehikko). The sibling of the Codex and Claude modules: the same record, page and
doors, with `program.ts` answering for Vibe. README.md says what it does and why, and what Vibe can
and cannot do here.

## Behaviour is tested end to end

- What the module does is tested by end-to-end scenarios against the real module, and by the protocol's
  shared `agent-conformance.feature` (its steps are the protocol's, given this module's door in `behaviour/conformance.ts`).
  The scenarios are hand-written Gherkin in `behaviour/*.feature`,
  bound to step definitions (the agent kit's shared steps, and this module's own) and run by
  `behaviour/features.test.ts` in the world of `behaviour/world.ts`. A sentence with no definition, or a definition
  no feature uses, fails. There are no unit or integration tests: new behaviour
  comes with its scenario.
- `test/` holds only the stand-in the scenarios run (`test/stand-in/vibe`), the shared preload
  (`test/setup.ts`), and checks of the checkout: rows, the agent kit's pin.

## The rules

- **Nothing in `~/.vibe` (or `$VIBE_HOME`) is written**, and nothing in the project's `.vibe/`. Everything a
  session is given is per run: its own folder (`sessionKit` in skills.ts, 0700 under this user's
  temporary directory), passed with `--add-dir`, holding `.vibe/hooks.toml`, `.vibe/skills/<name>/`,
  `AGENTS.md` and the context hook; and `VIBE_MCP_SERVERS` / `VIBE_ACTIVE_MODEL` in the process's
  environment. The folder goes with the session (`removeKit`), and a stopped process's folders at the
  next start (`sweepKits`).
- **Never** `--auto-approve`, `--yolo`, `--trust`, or the `auto-approve` agent. The person's Settings
  choose `ask`, `accept-edits` or `smart-approve`, or leave it to their Vibe config; and, for runs
  Kehikot starts for a space only (`task` in the record), `--approval-policy smart-approve` or
  `accept-edits` (`spaceRunMode`), never over a read-only run.
- **State is what Vibe says on its terminal** (OSC 7501, `status.ts`): the pty answers its query and
  reads its reports. Hooks (`post_tool`, `post_agent`) only name the conversation, end a turn for a
  research tag, and carry what changed (`context.sh`). Never read the screen to guess a state.
  Every report also sets where it is (`run.status`): what Compact, Clear and the message waker wait on
  (`readiness`), the first `idle` before any turn included. Vibe has no command that lists processes
  or their state (README, "Verified against vibe 3.0.4"); never write one in.
- **Guards** (protocol 2.61.0) are the `pre_tool` hook (`guard.sh` → `/api/guard` → `guard` in
  context.ts), every call decided only by the protocol's `checkToolCall` (2.80.0: every guard kind, the
  tools from its `CLI_TOOLS.vibe`; never pick tools or kinds here); the words are `guardSays` and
  `subagentNotes`. It fails open: any doubt is an empty answer, and the hook is never `strict` — except that Kehikot not answering (a restart) is waited out for up to 20 s first (guard.sh; `UNKNOWN` → 503), then said (restarted.ts).
- **Vibe's records are read, never written**: `<save_dir>/unified/<id>/CURRENT` and the generation's
  `projection-state.json` (title, preview, cwd, model, `context_usage`), and the leases in
  `<save_dir>/active/`. The history chunks and the journal are never read.
- **The notes are the protocol's** (`sessionNotes`), delivered at the start in the kit's `AGENTS.md`
  (`startText`) and as changes after a tool call (`context`). Never word them here.
- **Project data** lives only in `<project>/.kehikot/vibe/` (`record.ts`, the protocol's
  `moduleDir`/`moduleFile`).
- **Tests never reach the real machine**: `test/setup.ts` points HOME, `VIBE_HOME`, the registry and
  PATH at scratch. `test/stand-in/vibe` (a Bun script) imitates the CLI as read in Vibe 3.0.4's source:
  its flags, its records and leases, its hooks file and its status reports. It never calls a model.
- **Never a browser on this Mac.**

## Working on it

```
bun run typecheck
bun test            # the conformance and the checks: through the Queue on a shared machine
bun run check:door
bun run build
```

## Releasing

Kehikot installs and updates this module from its GitHub releases, not from `main`.
Nobody tags by hand: merging the version bump is the release.

1. Bump `version` in `package.json` (semver). It is the only place the version is written.
2. Write `notes/<version>.md`: what a person notices (see `notes/README.md`).
3. Open a PR with both; merge it.
4. On that push to `main`, `.github/workflows/release.yml` (the shared `module-release.yml` in
   Jalez/kehikko-desktop) sees that `package.json`'s version is newer than the latest `v*` tag and that
   the notes exist, creates the annotated tag `v<version>` on the merge commit, checks the notes,
   typechecks and tests, then publishes the release "Vibe <version>" in the same run.

## Ready-built

`run.sh` serves the built page (`serve.ts`, the protocol's `run`) when `dist/.kehikot-built` names
the commit checked out, and Vite otherwise. `bun run build` makes it; a host runs that at install
and update, never at start. Under Bun the pty is Bun's own (`pty.ts`).
