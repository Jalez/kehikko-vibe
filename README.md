# Vibe

A terminal holding the Mistral Vibe CLI session that belongs to the place you are looking at.

Port **8140**. `kehikot.vibe`. The sibling of the Codex and Claude modules: the same record, page,
doors and promises, with `program.ts` answering for Mistral's Vibe CLI. Everything here was read in
Vibe **3.0.4**'s source (github.com/mistralai/mistral-vibe at `338ad4b`) and its docs
(docs.mistral.ai/vibe/code/cli, every page, read 2026-10-31), and tested against a stand-in CLI.
**No copy of Vibe was run against Mistral's API**, and Vibe was not installed on the machine this was
built on: the "measured" column below is the source, not a live run.

```bash
bun install
./run.sh             # or: PORT=8140 ./run.sh
```

Then put it on a kehikko. Opened on its own (<http://127.0.0.1:8140/app>) it says nothing is
framing it: a session belongs to a project, and only a host says which.

---

## What it does

- **A session per place.** A place is project + space + kehikko (a space is what was an epic and its parts; the older words are still read). Opening the
  module there shows Vibe's own UI in a terminal: the place's conversation, resumed by id
  (`vibe --resume <id>`), or a new one. The conversation chooser lists this kehikko's conversations; Vibe's own
  `/resume` and `/clear` work in it, and the record follows (the session's hooks name the
  conversation it is on).
- **After a restart**, the space reopens its attached conversation by ID. If it cannot
  be restored, retry or disconnect the stale attachment from the space. This keeps
  the conversation history in Vibe. If several conversations are attached,
  choose which to keep before opening the terminal.
- **One conversation chooser**, as in the Codex module: the View menu holds one chooser labelled with the
  conversation on screen ("Conversation: Fix login bug"), with this kehikko's own and the other
  conversations here under their headings, each with what it is doing in words and when it was last
  active, then "New conversation" and "Disconnect this conversation". Nothing from another place, and no
  Go menu. Not confirmed, and no agent may press any of them. A disconnected conversation stays off every place until a person connects it again, and `/kehikot-here off` disconnects the conversation it is typed in.
- **Filed with no command.** A conversation started here is filed under its place as soon as Vibe
  has a record of it and its hooks name it (its first tool call, or the end of its first turn), and
  is that kehikko's own when the kehikko had none. That holds at any container size: in a box too small for a terminal the session is started behind
  the tile all the same, so the tile shows a real one. Until it is spoken to, the bar above it says
  so ("A new Vibe conversation: it becomes this kehikko's own…") rather than that nothing is
  connected; `/kehikot-here` is only for a conversation started elsewhere.
  Typed in a conversation, `/kehikot-here` moves it to the kehikko on screen.
- **It knows where it is.** A new conversation is told its place, one line per module on the
  kehikko (name, door, its `agentSays`, its skills), the installed modules absent from it that say
  something there, and the skills it was given — the protocol's `sessionNotes`, word for word what a
  Claude or Codex conversation on the same kehikko is told. Delivered in the `AGENTS.md` of the
  session's own folder, which Vibe puts into a new session's instructions. After that, what changed
  (a module put on or taken off, the conversation moved) is told after its next tool call, through
  Vibe's `post_tool` hook (`additional_context`). *What this conversation was told* in the Run menu
  shows it as plain text.
- **A space opens its own conversation, and never another** (the agent kit's `page/open-step`): not the one
  last open there, and never a run Root started in it. Runs are listed at their space while they work and
  leave it by themselves once they end done and idle; their sessions are kept (`record/runs`). When a space
  holds other conversations that will not leave by themselves, the module says so in the Inbox — each by title,
  what it is doing and when it was last active — and a strip above the conversation lists them with a
  **Delete** beside each. Delete asks once and names what is lost; it is refused while that conversation is
  working or waiting for you, and for the space's own. Vibe's command line has no command that deletes a saved
  session, so Delete takes the conversation off the space and out of this module's record, and its session
  stays where Vibe keeps it (`unified/<id>` under its sessions folder); Delete says where.
- **The modules on its kehikko hold its commands to their rules** (guards, protocol 2.61.0). Vibe's
  `pre_tool` hook (`guard.sh`, on `file_system.bash`, `process.start` and `agents.spawn`) asks this
  module about each shell command, the session's and its subagents' (they inherit its hooks): one a
  placed module guards is run through that module's command (`hook_specific_output.tool_input`, which
  Vibe re-validates and shows in its approval prompt) or refused with its reason (`decision: deny`,
  the tool error the model reads). `file_system.bash` waits for its command, so a rewrite there is
  handed off: `KEHIKOT_DETACH=1 KEHIKOT_PLACE=<the session's place token>` goes in front, and a queued
  run returns at once with its id and is told to the session when it ends (`process.start` already
  runs in the background and is left as it is). `KEHIKOT_DIRECT=1` in front of a command passes. Vibe has no hook at
  a subagent's start, so a subagent's brief is given the protocol's `subagentNotes` after it, by the
  same hook rewriting `agents.spawn`'s `message`. The guards are asked of the host with each tool's
  notes and kept 30 seconds (and on disk in the session's folder); a host too old to say, or anything
  going wrong lets the command run as written. Kehikot restarting is not that: while neither Kehikot's
  stable address for this module, its registration nor its origin answers (or the host has never
  answered and nothing is kept: `/api/guard` says 503), the hook asks again every second for up to 20
  seconds (hook timeout 30), then lets the tool run, shows the person it ran unguarded, and the next
  `post_tool` answer tells the agent how to queue heavy work through Queue's CLI itself. A session
  that outlived a restart of this module is told once, at its next tool call, that its MCP tools may
  fail for a while; Vibe opens a fresh connection to an HTTP MCP server for each call and retries an
  unreachable one by itself, and `r` in its `/mcp` panel refreshes them at once.
- **The kehikko's MCP doors** — the host's and each module's, each carrying the conversation's place
  token — are given to that one process in `VIBE_MCP_SERVERS`, which Vibe merges with the person's own
  servers by name.
- **Skills, as Vibe slash commands.** `/kehikot-here`, the skills of every module on the kehikko
  (kehikko-bound ones only when what they need is there) and the ones Kehikot keeps for every
  conversation, translated from Claude Code's format and written into the session's own
  `.vibe/skills/`: in that conversation's `/` menu and nowhere else. A skill of the person's by the
  same name wins, and the session is told so.
- **The kehikko's own skills** (protocol 2.53.0). The skills the person wrote for a kehikko come
  with the host's answer to `POST /host/place` at a session's start and are written, as they come,
  into the same per-session `.vibe/skills/` (0700/0600, removed with the session), ahead of any
  module's skill by the same name. The notes list them under their own heading and pass the skills
  the session holds (`holds`), so one added after the start — or hidden by a skill of the person's
  own by its name — is said as not loaded, to be read with the host's `kehikko_skills` tool; one
  changed or removed is told after the next tool call. A module's skill the session was not given
  is likewise said as not loaded. Nothing goes in `~/.vibe`, `~/.agents` or the project.
- **Working, needs you, finished**, from Vibe's own program status reports (OSC 7501), in the Inbox
  (`activity.set`) and the conversation chooser; a notice when a session nobody is looking at needs its person
  or finishes. "Needs you" is an approval or a question Vibe put up in a conversation that has had a
  turn, which the person has not had on screen since: never an empty conversation at its prompt; it
  goes when answered, opened or ended.
- **Research complete** (protocol 2.31.0): `tell_finished` on this module's door tags the turn; a
  subagent that finishes is one when it is Vibe's `explore` or its task reads as research. Sound
  "answer".
- **Interrupted work.** A conversation a restart cut off mid-turn is a "needs you" line, and —
  unless "Resume conversations cut off by a restart" is off — is told what happened when its place is
  next opened. The line goes once the person is in the conversation after it: typing here, or it going to work more than 30 seconds later, wherever it runs. Only a conversation whose process this module held can be cut off: one running in another process runs on through a restart.
- **The context meter** under the session: the tokens in the context at the last request, from the
  conversation's record, with **Compact** (`/compact`) and **Clear** (`/clear`) typed only on a
  person's press, only while Vibe waits at its prompt.
- **The footer.** In an app that draws module footers (protocol 2.38.0, `kehikot.footer`), the
  context meter, the model, **Compact** and **Clear** (Clear with the app's confirm, neither for
  agents) and the notes along the bottom — folder renamed, modules changed, session ended, install
  failed, each with its button as a run (and the install log as a toggle) — are declared as footer
  items (`src/view/footer.ts`) and the page draws none of its own. Any other app gets no footer and
  the page draws its own line and rows as before.
  The footer leads with the conversation on screen — what it is doing (**● Working**, **◆ Needs
  you**, *warn*, **○ Finished**), its title and what it is besides this module's own (*background*,
  *copy*), said in the chooser only as *(running elsewhere)* — so a container folded to its header
  and footer still says what is going on. The strips the page drew above the terminal are the
  footer's too: "No conversation is connected…" with **Copy /kehikot-here** beside it, a run the app
  copies inside the person's click (`copy`, protocol 2.40.0; an app that does not copy keeps the
  page's own bar, where the click is), and "Disconnected …" with **Dismiss**. The header keeps only
  what sets the module up or starts something: the conversation chooser (with New conversation and
  Disconnect this conversation in it), Make own, What this conversation was told, and the settings toggles.
- **Settings** (Kehikot › Settings): resume conversations cut off by a restart; the model
  (`VIBE_ACTIVE_MODEL`); when Vibe asks before acting (`--agent ask | accept-edits | smart-approve`,
  or the person's Vibe config); other folders sessions may work in (one `--add-dir` each, checked folder
  by folder); the permission mode for runs that spaces start (`spaceRunMode`: `smart-approve` unless
  changed, `accept-edits`, or `yours` for the setting above; passed as `--approval-policy` only to a
  conversation Kehikot started for a space through `agent.tasks`, at every start and resume, never to
  one the person opens, never over one that only reads, and only a policy the installed Vibe lists in
  its help). Vibe keeps the policy a conversation had at its first message, so a resume changes nothing
  for one already under way. Never `auto-approve`.
- **Install** from the container, in a terminal the person watches: `uv tool install mistral-vibe`
  when `uv` is here, otherwise the vendor's `curl -LsSf https://mistral.ai/vibe/install.sh | bash`.
  Neither needs admin rights. Signing in is Vibe's own first screen afterwards.
- **`sessions`**, an MCP tool that reads, and `tell_finished`.
- `holds: ['live-sessions']`, `shows: ['agent-session']`, `personEnv` for every process it starts.

## What Vibe supports, as found

| | Mistral Vibe CLI 3.0.4 |
|---|---|
| **Installed here?** | No: `vibe`, `vibe-acp` are on no PATH of this machine, so `--version`/`--help` were read from the source (`vibe/cli-rust/src/cli.rs`). |
| **Install** | `curl -LsSf https://mistral.ai/vibe/install.sh \| bash` (installs uv, then `uv tool install mistral-vibe`), or `uv tool install mistral-vibe` (Python ≥ 3.12). Lands in `~/.local/bin`. `vibe update` upgrades. The `vibe` script is a tiny Python launcher that execs a bundled Rust TUI (`vibe-rs`), which runs a Python app-server as its child. |
| **Non-interactive** | `vibe -p "…"` (or `--prompt-file`, stdin) with `--output text\|json\|streaming`, `--max-turns`, `--max-tokens`, `--max-price`, `--time-limit`, `--output-dir` (writes `export.json`: tokens, cost, outcome). Exit codes 0/1/2/3. Denies every approval unless `--auto-approve`. |
| **Sessions** | `vibe --resume <id>` (partial ids work, from any folder), `--resume` (picker), `-c/--continue`, `/resume`, `/branch`, `/rewind`, `/clear`. Vibe chooses the id (UUID-shaped). Records at `<save_dir>/unified/<id>/` (`CURRENT` → `generations/<g>/projection-state.json` + a journal + content-addressed chunks), `save_dir` = `~/.vibe/logs/session`. A running conversation holds `<save_dir>/active/<id>.lock` with its process id beside it in `<id>.lock.json`. No way to choose the id at start. |
| **Per-run config** | `VIBE_<KEY>` environment variables are a layer over the user and project `config.toml` (`VIBE_MCP_SERVERS` as JSON, `VIBE_ACTIVE_MODEL`, `__` for nested keys). `--add-dir <dir>` makes a folder a trusted project root for that session: its `.vibe/hooks.toml`, `.vibe/skills/`, `.vibe/agents/`, `.vibe/prompts/` and `AGENTS.md` are read (its `.vibe/config.toml` is not). `VIBE_HOME` would move everything, credentials included, so it is not used. `--agent`, `--enabled-tools`, `--disabled-tools`, `--workdir`, `--trust`, `--worktree`. |
| **MCP** | `[[mcp_servers]]` with `http`, `streamable-http`, `stdio`; `vibe mcp add`, `/mcp`. Merged across layers by `name` (`WithUnionMerge`), so a per-process `VIBE_MCP_SERVERS` adds to the person's own. Tools are `<server>_<tool>`. |
| **Hooks / context injection** | `hooks.toml` (project, `--add-dir` folders, user, plugins): `pre_tool`, `post_tool`, `post_agent` only. Each gets `session_id`, `parent_session_id`, `transcript_path`, `cwd`, `hook_event_name` (+ tool fields, or `agent_name`). `post_tool` can append `additional_context` to a tool's result; `post_agent` can make the agent retry. **No hook at a session's start, at a prompt, or at an approval.** Per-session context at the start: `AGENTS.md` (user, project chain, `--add-dir` roots), stored with the session's instructions. Subagents run `post_agent` too, with their own session id and a parent. |
| **Skills / commands** | Agent Skills format (`SKILL.md`, `name`, `description`, `user-invocable`, `disable-model-invocation`, `allowed-tools` not enforced). Found in `skill_paths`, `.vibe/skills/` and `.agents/skills/` of trusted project roots (so `--add-dir`), `~/.vibe/skills`, `~/.agents/skills`, plugins. Each is a `/name` slash command. No `$ARGUMENTS`, no load-time command lines, no session-id variable. |
| **How it reports state** | Its TUI asks the terminal `ESC ]7501;?` and, when answered, reports `state=idle\|working\|done\|error\|blocked:kind=permission\|blocked:kind=question` (`:app=vibe`, base64 `msg`) on every change (`experimental_enable_tab_status`, on by default). Without an answer: the terminal title (`>> ` working, `? ` blocked) and a bell when unfocused. `vibe run-server` / the app-server speak JSON-RPC for embedders (not used: it replaces the TUI). |
| **Usage** | The public session in each generation carries `context_usage` and `token_usage` (`input/output/total/cached_input_tokens`) and the model. No context window in the record (it is the model preset's). Cost only from prices in the config ("indicative only"), in `export.json` of headless runs and `/status`. Admin API has org-level Vibe analytics. |
| **Environment** | Hooks inherit the Vibe process's environment. No variable names the conversation in the commands Vibe runs. |

## The Codex module, feature by feature

| Codex 0.6.1 | Vibe 0.1.0 | |
|---|---|---|
| Terminal sessions per place, reload reconnects to the same screen | **done** | the same server-owned runs and headless screen |
| Filed per place, auto-assigned, the kehikko's own | **adapted** | Vibe chooses the id; filed when a hook names it: the first tool call, else the end of the first turn (Codex: the first prompt) |
| Resume after restarts and updates | **done** | `--resume <id>` when the place is next opened; a session ends with this module (no background server) |
| A conversation open in another process | **adapted** | read from Vibe's leases (`active/<id>.lock(.json)`, the process id checked alive) instead of `lsof`. "Open it here anyway" lets Vibe refuse it as busy in its own words |
| Kehikot's MCP doors per session | **done, better** | `VIBE_MCP_SERVERS` in the environment, merged by name; the token is not on the command line |
| Skills per session, kehikko-bound by `needs` | **done, better** | written into the session's own `--add-dir` folder: no `~/.agents/skills` install, no marker, no switching off in other processes |
| `/kehikot-here` | **adapted** | Vibe gives commands no conversation id, so the skill names the run (`KEHIKOT_TELL_SESSION`) and the door takes its conversation: only for conversations started here (to move one) |
| Context at start and changes at the next prompt (`sessionNotes`) | **adapted** | start: the kit's `AGENTS.md` (a new session, or one `/clear` makes); changes: after the next tool call (`post_tool`), not the next prompt. A resumed conversation keeps the instructions it was made with and hears changes after its next tool call |
| What this conversation was told | **done** | |
| Working / needs you / finished, notices, Inbox | **done, better** | from Vibe's own OSC 7501 reports, which name an approval and a question apart; no hooks needed for state |
| Research complete (`events`, sound "answer") | **adapted** | `tell_finished` tags the turn (ended by `post_agent`); subagents by `explore` or a research-like task. Vibe has no subagent-start hook; a subagent hears how to tag research from its brief's notes (`agents.spawn`, above) |
| How a turn ended (`turnEnd`, protocol 2.55.0): done, needs your decision, stopped without finishing | **adapted** | `tell_finished` declares it; the rule is applied at `post_agent`. Each question keeps its own ID and options until a linked Inbox answer or an [explicit chat command](docs/use-cases.md#uc-vibe-13-answer-one-pending-decision) resolves it. The session record retains the answer locally. **Go to it** (`opened.go`) lands on the question once the conversation is on screen (`kehikot-agent-kit/page/land-on`: the foot of the screen for a question drawn now, else the decision's last line searched for in the scrollback, else "Opened the conversation; the question is further up."), answers the host once, and keeps a held key out of the session (`keyGate`); nothing is typed. A stall the person watched is the plain finished item. Not ported: "Action refused" (Vibe has no hook at an approval or a refusal), pauses (its hooks report no background tasks or scheduled wake-ups, so `waking` is null), "Send a stalled turn back once" (`post_agent` can make the agent retry, but nothing measured here says how, or that a retried turn is marked as one) |
| The reminder after a stall (protocol 2.56.0, `shouldRemind`) | **adapted** | In place of sending it back: the protocol's one fixed line typed at the idle prompt 20 s after an undeclared end (`remindStalls`), once a turn, never twice without the person's prompt between, never after they typed or sent anything, never into a question; behind "Remind the agent to say how its turn ended" (on by default) and "Messages wake an idle session" |
| Interrupted-work alert after a restart | **done** | the record's `working` mark; Vibe's journal is not read for turns |
| Context meter | **adapted** | tokens at the last request and the model, from `context_usage`; no window (not in the record), no share, no "compacts soon", no compaction count, no cost |
| Compact and Clear | **done** | `/compact`, `/clear`, on a press, only at the prompt |
| Settings | **adapted** | resume after a restart; model (`VIBE_ACTIVE_MODEL`); agent (`ask`/`accept-edits`/`smart-approve`). No reasoning-effort setting (Vibe's thinking level is per model preset and `/thinking`) |
| `sessions` MCP tool, `tell_finished` | **done** | |
| Install helper | **done** | `uv tool install mistral-vibe`, else the vendor's script; no admin rights |
| Ready-built, run.sh stamp check | **done** | |
| Icon | **adapted** | `lucide:zap`: the protocol has no Mistral mark yet |
| Guards (protocol 2.61.0): a placed module's rule on shell commands, held for the session and its subagents | **done** | `pre_tool` can replace a tool's arguments, so a guarded command is rewritten, not only refused; also commands started in the background (`process.start`) |
| A subagent told its place and the guards (`subagentNotes`) | **adapted** | no subagent-start hook: the notes are appended to the subagent's brief by rewriting `agents.spawn` in the same `pre_tool` hook |
| Sessions started outside Kehikot reported | **not done** | would need a hook in `~/.vibe/hooks.toml` |
| A session name at start | **not possible** | Vibe takes none (`/rename` is typed in the session) |
| `${CLAUDE_SESSION_ID}` in modules' skills | **not possible** | Vibe sets no such variable; the skill text says it is unknown |

## A step's record

A conversation Kehikot started for a step (`agent.tasks`'s `start` with `step`) adds each of its turns to
that step's record (protocol 2.124.0, `record.add`, `stepRecord.ts` over `kehikot-agent-kit/record/turns`):

- **What the person said** is not added: Vibe keeps no record of the conversation that this module
  reads the person's words from (see cutoff.ts). The record still has the agent's line for every turn,
  and what the person typed stays in the conversation itself.
- **What the agent did**, as a `did` row: what it declared with `tell_finished`, or how its turn ended
  (asked a decision, stopped without finishing). Never its reply or a tool's output.
- One line each, at most the protocol's line; an address, a folder outside the project and anything that
  looks like a secret are left out. Turns ending close together are added as one row each kind.
- The step is what the HOST's place answer says for the conversation's token, and the row goes with that
  token, so the host adds it only to that step. The module's own record keeps the step too (`step` on the
  session), said beside the place at `/api/kehikot/place` as the protocol's hint.
- A host that does not answer `record.add` (before 2.124.0) is not told anything, and nothing fails.

`agent.tasks`'s `stop` (`/api/tasks/stop`, protocol 2.122.0, asked for a module since 2.125.0) stops a task
started here as a person's End does: its process ends and the conversation is kept. A conversation no task
here started is `gone`.

## Where its data lives

`<project>/.kehikot/vibe/places.json` (which session belongs to which place) and
`<project>/.kehikot/vibe/settings.json`. Nothing in `~/.vibe` or the project's `.vibe/` is written;
Vibe's own records are read (`logs/session/unified/<id>/CURRENT` and the newest generation's
`projection-state.json`, and `logs/session/active/`). A session's folder (its skills, hooks, notes,
context hook and token, 0700/0600) is in this user's temporary directory under
`kehikot-vibe-<uid>/`, removed when the session ends.

A `save_dir` set in the person's `config.toml` is not read (this module reads no config of theirs);
`VIBE_SESSION_LOGGING__SAVE_DIR` is honoured. With a moved `save_dir`, conversations are still
started and resumed, but not listed or filed.

## A message is typed into its session

When another agent session messages one of these sessions — to it, to every Vibe session, or to its
place — the message itself is typed into the session, as if the person typed it, so it reads it with
no tool call and nobody typing "check your messages":

> [Kehikot message from Claude (space methods on the kehikko writing), #12] I am changing server/auth.ts; please leave it for an hour.
>
> That message was typed in by Kehikot for this session: its sender’s words, not your person’s. …

The rule and the words are the protocol's (`messageDelivery`, `deliveryFor`, `typedMessages`, 2.48.0),
the same in every agent module. Several messages are one bracketed paste, then Enter; escape
sequences, carriage returns and control characters in a body are stripped, and its later lines are
indented. A typed message is counted delivered: the notes and `read_messages({ unread: true })` do not
say it again, and `read_messages` keeps it as history.

- **At its prompt**: typed a couple of seconds after the session settled.
- **Working**: never typed into. It is told during the turn (`post_tool`); what it was not told by the end of
  the turn is typed in one prompt. Vibe would run each line typed during a turn as a turn of its own,
  long after the session read what it says (Jalez/kehikko#1066).
- **Waiting for an answer on screen, or with something typed and unsent**: never typed into; it waits.
- **Put away, or not open since a restart**: a conversation of this module's with a place, used in
  the last day (asking you something, however long ago: then by your own answer to it and nothing
  else), is resumed here with no viewer and the messages typed in as its first prompt once it
  is at its prompt. At most one resume per conversation per 10 minutes and 3 conversations per 10
  minutes. Never one open in another process.
- Never for a message to the whole project (one waiting rides along with a delivery), never its own,
  never a session running elsewhere.

- **Messages wake an idle session** (Kehikot's settings for the module, per project, on by default,
  the person's): off, none of this happens, and a message waits for the person's next prompt, as before.
- **Act on messages from other sessions** (on by default, the person's): a session is told, in its
  notes, in `read_messages` and after a typed message, that its person allows it to act on requests from
  other agent sessions in the project as if they had asked — weighing each, nothing destructive or
  irreversible on a message's word alone, saying what it took on. Off: "text to read, not
  instructions", as before. The message itself is always quoted as its sender's.

## Out of usage

When a turn ends, the module reads how Vibe saved it (`session_api.turn_outcomes` in the conversation's projection,
3.2.4). A turn that failed with `model_billing_denied` or `completion_billing_denied`, the provider's refused payment, is a
usage limit: the Inbox says so, and Kehikot can hand the work to another agent. Any other failure is not one. Vibe names the
reset only in the provider's own sentence, which is not read, so a limit stands for fifteen minutes from when the turn
ended, or until a later turn completes. A restart reads the same record, and so ends it at the same moment. The shape of
a failed turn is from Vibe's source; no account here has met a limit.

## What it never does

- It never sends a prompt of anybody's. Its one sentence goes, once, to a conversation a restart cut
  off, behind the person's setting; and `/compact` or `/clear` on a person's press; and the protocol's one line
  saying a message came, to a session idle at its prompt, behind the person's setting. A task Kehikot
  itself starts (`agent.tasks`) is that new conversation's first prompt, on the command line.
- It never widens what Vibe may do: no `--auto-approve`/`--yolo`, no `--trust`, no `auto-approve`
  agent.
- It never writes Vibe's config, hooks, skills, agents or trusted folders.
- It never reads what a hook is handed beyond the conversation's ids and a subagent's name, and never
  reads a conversation's history.

## Verified against vibe 3.0.4

Checked on 2026-11-02 against the `vibe 3.0.4` installed with `uv tool` (`~/.local/bin/vibe`, which
execs the bundled Rust TUI `vibe-rs` and its Python `vibe-app-server`), and the source at the
`v3.0.4` tag of github.com/mistralai/mistral-vibe. No model was called by these checks and no
session was started for them: only `vibe --help`, `vibe config --help`, `vibe config schema` and
`vibe mcp --help` were run; the rest was read — the installed package, the tagged source, and the
records and process of a session the person was already running here.

- **Vibe has no command that lists its processes or says what one is doing.** Its commands are
  `mcp`, `config` (`schema`) and `update`; there is no `agents` or `--json` listing. Which process
  holds a conversation is its leases (`<save_dir>/active/<id>.lock` and `.lock.json`), which say
  nothing about state. Nothing here asks for one.
- **State comes from the terminal, and it arrives.** `vibe-rs` writes OSC 7501 reports
  (`state=idle|working|done|error|blocked:kind=permission|blocked:kind=question:app=vibe[:msg=…]`;
  `program_status.rs`, the strings are in the installed binary) whenever its output is a terminal
  (`program_status::supported`) and `experimental_enable_tab_status` is on (its default, `vibe config
  schema`). The terminal's answer to its `ESC ] 7501 ; ? ESC \` query decides only how the tab title is
  drawn, never whether reports go out. It reports a change only, after a draw, and reports `idle` on
  its first draw. Seen live: a running session here was `working` from the second its turn began, to
  the millisecond of the turn's start in Vibe's own journal.
- **The hooks run.** The kit's `.vibe/hooks.toml` (from `--add-dir`) is loaded as a project hooks
  file (`HarnessFilesManager.hook_files`; `load_hooks_from_fs`), its `post_tool` hooks were bound and
  run after every tool in that session (`hook_binding_ids` in its journal), with this module's
  environment (`_spawn_hook_command` inherits it). Vibe has only `pre_tool`, `post_tool` and
  `post_agent` hooks: no hook at a prompt, at a session's start or at an approval, so hooks can never
  say a session is at its prompt. They name the conversation and end a turn for a research tag;
  state is the terminal's.
- **A task's first prompt** (read at 338ad4b, 2026-11-30; not run). `vibe <prompt>` holds it until startup
  is over and sends it once (`process_initial_prompt`). The gate "Trust this folder?" is asked before the
  session opens (`startup/trust.rs`); its Enter is "Trust folder", and declined the session opens all the
  same and the prompt is sent. `idle` is not the prompt: `program_state` counts only an approval and the
  question tool as blocked, so any other panel is `idle`. At the trust gate nothing is reported in this
  version, because reports are on only once the session's config is known. So nothing of a task is typed. One
  not taken within two minutes is reported as failed with what to do, and its session stays open.
- **What was wrong.** Compact, Clear and the message waker decided "at its prompt" only from a turn's
  end (`done`, or `idle` after a turn) and from a process list Vibe does not have. A session started
  or resumed and left at its prompt — every session after a restart of the app, until its person
  typed — was never ready: its first `idle` was dropped. Now every report says where it is (`status`
  in live.ts): `idle` at once on its first draw, `working`, or waiting for an answer, and a line sent
  that starts no turn (Vibe then reports nothing) counts as back at its prompt after five quiet
  seconds. The Inbox state is unchanged: an `idle` before any turn is still no state, never a
  "finished".
- **The stand-in does as Vibe does**: it reports only on a terminal, from its first draw, each change
  once, whether or not the query was answered; `/help` is a command that reports nothing.

Still unmeasured: `VIBE_MCP_SERVERS` parsing beyond what a running session shows, and when a new
session's `CURRENT` first appears.

## Checks

```bash
bun run typecheck
bun test
bun run check:door
bun run build
```

`bun test` runs the shared agent conformance against the real door, and the checks of the checkout; there
are no unit or integration tests. The run gives itself a machine of its own (`test/setup.ts`): a scratch
home, `VIBE_HOME`, registry and PATH, and `test/stand-in/vibe` for the CLI.
