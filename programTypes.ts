import { type Top } from 'kehikot-agent-kit/serve/top'

/**
 * The contract for one agent. program.ts assembles the implementation from
 * programDiscovery.ts (finding and checking the CLI) and programSessions.ts
 * (reading its conversations), and supplies launch and installation details.
 *
 * What a program has to answer, and it is the whole list:
 *
 *  1. **Where is the binary?** (`find`) The desktop app starts modules with a thin PATH.
 *  2. **Can this copy do what is asked of it?** (`supports`)
 *  3. **How is a new session started, and how is one resumed?** (`fresh`, `resume`) As argv.
 *  4. **Does a session exist yet, and under which id?** (`settled`) Vibe chooses a new session's
 *     id itself; the session's own hooks name it (`learnSession`).
 *  5. **Which sessions does it hold for a folder?** (`sessions`)
 *  6. **How is it installed?** (`install`)
 *  7. **Can it say what it is doing?** (`signal`) Vibe's own terminal status reports (OSC 7501,
 *     status.ts), which the pty this module holds asks for, as a terminal that supports them does.
 *  8. **Is a session already open in another process?** (`active`) Vibe holds a lease per
 *     conversation while a process runs it, with the process's id beside it.
 *
 * ## What is never here
 *
 * A prompt of anybody's but the person's: the person types. What this module sends by itself is its
 * own fixed sentence to a conversation a restart cut off mid-turn, when the person opens it again,
 * behind a setting they can turn off (`RESUME_LINE` in live.ts), and the brief of a task Kehikot
 * starts (`startTask`), as the first prompt of the conversation started for it. And no flag that widens
 * what the program may do: never `--auto-approve`/`--yolo`, never `--trust`. A session opened here
 * has exactly the permissions `vibe` would have in any terminal in that folder, with the agent the
 * person chose in Settings (`--agent`, never `auto-approve`). A conversation Kehikot starts for a
 * space runs with the approval policy the person chose for those instead ("Permission mode for runs
 * that spaces start", `--approval-policy smart-approve` unless changed; `permits`), never one they
 * open; one that only reads stays held to reading whatever that says.
 *
 * ## Every command line this module ever runs, and it is the whole list
 *
 *     vibe --help                                      once per binary: which flags it has
 *     vibe [<brief>] --add-dir <kit> [--agent <a>]     a new session
 *     vibe --resume <id> [<line>] --add-dir <kit> …    a session nothing else holds
 *
 * A run for a space has `--approval-policy <p>` in place of `--agent <a>` (`smart-approve` or
 * `accept-edits`, only one this copy's help lists).
 *
 * Everything per run rides on two of Vibe's own mechanisms, and `~/.vibe` is never written:
 *
 *  - `--add-dir <kit>`: the session's own folder (skills.ts). Vibe trusts an added directory for
 *    that session and reads its `.vibe/hooks.toml`, `.vibe/skills/` and `AGENTS.md` beside the
 *    project's own (read in Vibe 3.0.4's source: `HarnessFilesManager.project_roots`).
 *  - `VIBE_MCP_SERVERS` in the process's environment: Vibe's `VIBE_<KEY>` layer, which sits over
 *    the person's `config.toml` and is merged with it by server name (`WithUnionMerge`).
 *
 * Read in Vibe 3.0.4's source (github.com/mistralai/mistral-vibe at 338ad4b) and its docs at
 * docs.mistral.ai/vibe/code/cli, 2026-10-31. No copy was run against Mistral's API.
 */

export interface Found {
  /** The binary, absolute, or null when no candidate is an executable file. */
  file: string | null
  /** Every directory looked in, in the order it was looked in. */
  looked: string[]
  /** The ones among them that are not from PATH: the usual places an install lands. */
  usual: string[]
}

export interface Able {
  ok: boolean
  /** What this copy lacks, for the sentence on screen. Null when ok, or when nothing could be told. */
  missing: string | null
  /** Whether this copy runs hooks given for one process (`--add-dir` with `.vibe/hooks.toml`): how a session names its conversation. */
  tells: boolean
  /** Whether this copy can be asked which process holds a conversation (its leases). */
  lists: boolean
  /** Whether this copy takes a display name for a session. Vibe does not, at start. */
  names?: boolean
  /** Whether this copy takes MCP servers for one process (`VIBE_MCP_SERVERS`): how a session is given its place. */
  configures?: boolean
  /** Whether a session can be given this module's skills (`--add-dir` with `.vibe/skills/`). */
  plugins?: boolean
  /** Whether this copy runs a session in the background that outlives this process. Vibe does not. */
  backgrounds?: boolean
  /** Whether this copy can be held to reading (`--disabled-tools`): what a conversation that only reads is run with (`readOnly`, protocol 2.126.0). */
  reads?: boolean
  /** The approval policies this copy's `--approval-policy` lists, as its help spells them: what `permits` may pass. */
  policies?: string[]
}

/** A session started or woken in the background, or why not. Vibe never is: the type stays for the interface. */
export type Backgrounded = { ok: true; handle: string; active: Active } | { ok: false; why: string }

/**
 * One conversation a process holds now, as its lease says.
 *
 * Vibe 3.0.4 keeps `<save_dir>/active/<session id>.lock` locked by the process running the
 * conversation, and writes `<id>.lock.json` beside it with that process's id (`SessionLease` in
 * its harness). Both go when the conversation is let go.
 */
export interface Active {
  session: string
  /** Always `interactive` for Vibe: nothing it runs can be attached to. */
  kind: 'background' | 'interactive' | 'other'
  called: string
  /** What `attach` would take. Null: Vibe has no attach. */
  handle: string | null
  pid: number | null
  cwd: string
  startedAt: number | null
  name: string
  state?: State | null
  status?: ActiveStatus | null
}

export type ActiveStatus = 'idle' | 'busy' | 'waiting' | 'shell'

export type Running = { known: true; active: Active[] } | { known: false; why: 'too-old' | 'failed' }

/** What a session is doing, as far as its program says. */
export type State = 'working' | 'needs-you' | 'finished'
export const STATES: readonly State[] = ['working', 'needs-you', 'finished']

/** One session as the program's own records describe it. */
export interface Recorded {
  id: string
  /** What the session is called: its title, else its first prompt, one line, cut short. `''` when nothing readable was found. */
  label: string
  firstPrompt?: string
  lastPrompt?: string
  prs?: { number: number; url: string }[]
  /** The sessions this conversation was carried on in. Vibe resumes a conversation under its own id, so none. */
  next?: string[]
  /** When the record last changed, in milliseconds. */
  lastActive: number
}

export interface Install {
  line: string
  lands: string
  source: string
  checked: string
}

/** Vibe's hook kinds (`HookType` in its source): before a tool, after a tool, after an agent's turn. */
export type HookEvent = 'pre_tool' | 'post_tool' | 'post_agent'

/** One group of hook handlers for one Vibe event: every command runs, in order. */
export interface HookGroup {
  event: HookEvent
  /** A glob (or `re:` regex) Vibe matches against the tool name, or the agent name for `post_agent`. Absent: every one. */
  matcher?: string
  commands: { command: string; timeout: number }[]
}

export interface Program {
  name: string
  binary: string
  find(env?: NodeJS.ProcessEnv): Found
  supports(file: string): Promise<Able>
  newId(): string
  isId(id: string): boolean
  fresh(id: string, name?: string, said?: string): string[]
  resume(id: string, name?: string, line?: string): string[]
  /** Protocol 2.126.0: the flags that hold a run to reading, added to every start and resume of a conversation that only reads. */
  readOnly?(): string[]
  /**
   * The flags that run a conversation Kehikot started for a space with the approval policy the person chose for those
   * (`spaceRunMode`): none for a policy this copy does not list (`Able.policies`), and never `auto-approve`.
   */
  permits?(mode: string, able: Pick<Able, 'policies'>): string[]
  settled(projectPath: string, id: string, since: number): Promise<string | null>
  /** The top-level conversation a recorded id belongs to (the kit's sub-agent rule, `topOf`): a sub-agent's is opened as its parent's; `orphan` when that is not here. */
  topOf(projectPath: string, id: string): Promise<Top | null>
  sessions(projectPath: string, also?: readonly string[]): Promise<Recorded[]>
  install(env?: NodeJS.ProcessEnv): Install
  /** The environment the installer runs in: the one given, with the places `uv` and `curl` live added to PATH. */
  installEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** What to tell the person when the installer ended without a binary: plain words and the next step. */
  explain(output: string, exitCode: number, ran: string, env?: NodeJS.ProcessEnv): string
  environment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** The `.vibe/hooks.toml` that gives one process these hooks (written into its kit, skills.ts). */
  hooksFile(groups: readonly HookGroup[]): string
  /** What a status report's word means (status.ts): `working`, `blocked`, `done`, `error`; null for the rest. */
  signal(event: string): State | null
  /** Enter right after a backslash is a new line of the prompt and sends nothing. Absent: it sends. */
  escapedEnter?: true
  active(file: string, env?: NodeJS.ProcessEnv): Promise<Running>
}
