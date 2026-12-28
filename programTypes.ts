import type * as Shared from 'kehikot-agent-kit/run/program-types'
import type { Found, State } from 'kehikot-agent-kit/run/program-types'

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

export type { Found }

export interface Able extends Shared.Able {
  /** The approval policies this copy's `--approval-policy` lists, as its help spells them: what `permits` may pass. */
  policies?: string[]
}

/** A session started or woken in the background, or why not. Vibe never is: the type stays for the interface. */
export type Backgrounded = Shared.Backgrounded

/**
 * One conversation a process holds now, as its lease says.
 *
 * Vibe 3.0.4 keeps `<save_dir>/active/<session id>.lock` locked by the process running the
 * conversation, and writes `<id>.lock.json` beside it with that process's id (`SessionLease` in
 * its harness). Both go when the conversation is let go.
 */
export type { Active } from 'kehikot-agent-kit/run/program-types'

export type { ActiveStatus } from 'kehikot-agent-kit/run/program-types'

export type { Running } from 'kehikot-agent-kit/run/program-types'

/** What a session is doing, as far as its program says. */
export type { State }
export const STATES: readonly State[] = ['working', 'needs-you', 'finished']

/** One session as the program's own records describe it. */
export type Recorded = Shared.Recorded

export type { Install } from 'kehikot-agent-kit/run/program-types'

/** Vibe's hook kinds (`HookType` in its source): before a tool, after a tool, after an agent's turn. */
export type HookEvent = 'pre_tool' | 'post_tool' | 'post_agent'

/** One group of hook handlers for one Vibe event: every command runs, in order. */
export type HookGroup = Shared.HookGroup<HookEvent>

export interface Program extends Shared.Program<Able, Recorded> {
  find(env?: NodeJS.ProcessEnv): Found
  fresh(id: string, name?: string, said?: string): string[]
  resume(id: string, name?: string, line?: string): string[]
  /**
   * The flags that run a conversation Kehikot started for a space with the approval policy the person chose for those
   * (`spaceRunMode`): none for a policy this copy does not list (`Able.policies`), and never `auto-approve`.
   */
  permits?(mode: string, able: Pick<Able, 'policies'>): string[]
  /** The environment the installer runs in: the one given, with the places `uv` and `curl` live added to PATH. */
  installEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** What to tell the person when the installer ended without a binary: plain words and the next step. */
  explain(output: string, exitCode: number, ran: string, env?: NodeJS.ProcessEnv): string
  /** The `.vibe/hooks.toml` that gives one process these hooks (written into its kit, skills.ts). */
  hooksFile(groups: readonly HookGroup[]): string
}
