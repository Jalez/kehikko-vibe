import { topOf } from 'kehikot-agent-kit/serve/top'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { runnable, toolDirs, installPath, sessionsRoot, BINARY, find, supports, READ_ONLY_DISABLED, spaceRunFlags, environment } from './programDiscovery.ts'
import { type Install, type HookEvent, type HookGroup, type State, type Running, type Active, type Program } from './programTypes.ts'
import { folderOfRecord, SESSION_ID, settled, lineageOf, sessions } from './programSessions.ts'
export { type Found, type Able, type Backgrounded, type Active, type ActiveStatus, type Running, type State, STATES, type Recorded, type Install, type HookEvent, type HookGroup, type Program } from './programTypes.ts'
export { home, vibeHome, sessionsRoot, READ_ONLY_DISABLED, approvalPolicies, spaceRunFlags } from './programDiscovery.ts'
export { unifiedRoot, recordFile, LABEL_CHARS, type Meta, metaOf, projectionAt, describe, labelOf, firstPrompt, folderOfRecord, headOf, learnSession, learnedSession, lineageOf } from './programSessions.ts'

/** A place's name: one line, no control characters, never starting with a dash, short (the agent kit's). */
export { sessionName } from 'kehikot-agent-kit/serve/names'

/* ------------------------------------------------------------------------ *
 * How it is installed
 * ------------------------------------------------------------------------ */

/**
 * How the Vibe CLI is installed, from the vendor's own page.
 *
 *   Source: https://docs.mistral.ai/vibe/code/cli/install-setup — "curl -LsSf
 *   https://mistral.ai/vibe/install.sh | bash" (installs uv when needed, then `mistral-vibe` with
 *   `uv tool`); manual: `uv tool install mistral-vibe` (Python 3.12+, which uv fetches). Read
 *   2026-10-31.
 *
 * Neither asks for admin rights: `uv tool` installs into the home folder (`~/.local/bin`). When
 * `uv` is here its own command is run; otherwise the vendor's installer.
 *
 * It is DATA. Nothing in this file runs it: `live.ts` does, in a pty the person is looking at, and
 * only after a press in the page. Signing in is Vibe's own first screen afterwards (`vibe` runs
 * its setup on first launch).
 */
const SOURCE = 'https://docs.mistral.ai/vibe/code/cli/install-setup'
const CHECKED = '2026-10-31'

/** Whether `uv` is here: on PATH, or in one of the usual places. */
export function hasUv(env: NodeJS.ProcessEnv = process.env): boolean {
  for (const dir of (env.PATH ?? '').split(delimiter).filter(Boolean)) if (runnable(join(dir, 'uv'))) return true
  return toolDirs(env).some((dir) => runnable(join(dir, 'uv')))
}

const UV_LINE = 'uv tool install mistral-vibe'
const SCRIPT_LINE = 'curl -LsSf https://mistral.ai/vibe/install.sh | bash'

/** The install command, the first that applies, none of which asks for admin rights. */
export function installFor(env: NodeJS.ProcessEnv = process.env): Install {
  return hasUv(env)
    ? { line: UV_LINE, lands: '~/.local/bin', source: SOURCE, checked: CHECKED }
    : { line: SCRIPT_LINE, lands: '~/.local/bin', source: SOURCE, checked: CHECKED }
}

/** The install command, or the stand-in a test names (`KEHIKOT_VIBE_INSTALL_LINE`, from the environment of whoever started this server). */
function install(env: NodeJS.ProcessEnv = process.env): Install {
  const said = env.KEHIKOT_VIBE_INSTALL_LINE
  const chosen = installFor(env)
  return said ? { ...chosen, line: said } : chosen
}

function installEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, PATH: installPath(env) }
}

/* eslint-disable-next-line no-control-regex */
const ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g

/** Terminal output as plain text. */
export function plain(output: string): string {
  return output.replace(ESCAPES, '').replace(/\r/g, '')
}

/** Whether the installer failed for lack of permission to write where it was asked to. */
export function deniedWrite(output: string): boolean {
  return /\bEACCES\b|permission denied/i.test(plain(output))
}

/**
 * What the person is told when the installer ended and no binary was found: plain words and the
 * next step, never a stack. The whole output stays in the terminal ("See the log").
 */
function explain(output: string, exitCode: number, ran: string): string {
  const text = plain(output)
  if (exitCode === 0) return `The installer finished, but Vibe was not found afterwards. Make sure ~/.local/bin is on your PATH, or see ${SOURCE}`
  if (deniedWrite(text)) return `The installer can't write where it was asked to. Check that the .local folder in your home is yours, or install Vibe another way: ${SOURCE}`
  if (exitCode === 127 || /(uv|curl|bash): (command )?not found/i.test(text)) {
    return ran.startsWith('uv') ? `uv was not found. Install Vibe with its installer instead: ${SCRIPT_LINE}` : `The installer could not be fetched or run. See the log, or install Vibe by hand: ${SOURCE}`
  }
  if (/requires-python|No interpreter found|Python 3\.1[2-9]/i.test(text)) return `Vibe needs Python 3.12 or newer, which uv could not set up. See the log, or ${SOURCE}`
  return `The installer exited with ${exitCode}. See the log, or run ${ran} in a terminal.`
}

/* ------------------------------------------------------------------------ *
 * Its hooks, and its status reports
 * ------------------------------------------------------------------------ */

/**
 * The hooks `tell.sh` is run at, and the word it says. Vibe 3.0.4 hands every hook `session_id`,
 * `parent_session_id`, `transcript_path`, `cwd` and `hook_event_name` on standard input, and
 * `post_agent` also `agent_name` (docs: "Hooks", "Hook contract"; harness `_foreign_hooks.py`):
 *
 *     a tool has run                        post_tool    → `Tool`: names the conversation early
 *     an agent's turn ended (no tool left)  post_agent   → `Stop`, or `SubagentStop` when the
 *                                                          payload has a parent session (tell.sh)
 *
 * What a session is DOING is not heard here: Vibe says it on its terminal (status.ts). Vibe has
 * no hook at a prompt, at a session's start, or when an approval is put up.
 */
export const TELLS: readonly { event: HookEvent; matcher?: string; says: string }[] = [
  { event: 'post_tool', matcher: '*', says: 'Tool' },
  { event: 'post_agent', says: 'Stop' },
]

/** A TOML basic string: JSON's spelling is TOML's for everything this module writes. */
const tomlString = (text: string): string => JSON.stringify(text)

/** The prefix of every hook name this module writes: Vibe drops a second hook by the same name. */
export const HOOK_PREFIX = 'kehikot-vibe'

/**
 * The `.vibe/hooks.toml` of a session's kit: one `[[hooks]]` table per command, each named
 * `kehikot-vibe-<event>-<n>`. Vibe loads a `--add-dir` folder's hooks file as a project one (no
 * trust asked: an added directory is trusted for its session), beside the project's and the
 * person's own, and runs every one; on a name it already loaded it keeps the first, so the names
 * are this module's own.
 */
function hooksFile(groups: readonly HookGroup[]): string {
  const out: string[] = ['# Written by Kehikot for one Vibe session; removed when it ends.', '']
  let n = 0
  for (const group of groups) {
    for (const one of group.commands) {
      n += 1
      out.push('[[hooks]]')
      out.push(`name = ${tomlString(`${HOOK_PREFIX}-${group.event.replace('_', '-')}-${n}`)}`)
      out.push(`type = ${tomlString(group.event)}`)
      if (group.matcher !== undefined) out.push(`match = ${tomlString(group.matcher)}`)
      else if (group.event !== 'post_agent') out.push('match = "*"')
      out.push(`command = ${tomlString(one.command)}`)
      out.push(`timeout = ${Math.max(1, Math.min(60, one.timeout)).toFixed(1)}`)
      out.push('')
    }
  }
  return out.join('\n')
}

/** What each status word means (status.ts). `idle` is not here: it means different things after a turn and before one (live.ts). */
const SIGNALS: Record<string, State> = {
  working: 'working',
  blocked: 'needs-you',
  done: 'finished',
  error: 'finished',
}

/* ------------------------------------------------------------------------ *
 * Which process holds which conversation
 * ------------------------------------------------------------------------ */

const LEASE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.lock\.json$/

/** Whether a process by this id is running (and is this user's to ask about). */
export function alive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM'
  }
}

/**
 * Every conversation a Vibe process holds now, in any folder: one per lease whose lock file is
 * there and whose process (`process_id` in `<id>.lock.json`) is alive. Reads; starts nothing. A
 * lease left behind by a process that ended is not a conversation running. A folder that cannot be
 * read is `failed`, never an empty list.
 */
async function active(_file: string, env: NodeJS.ProcessEnv = process.env): Promise<Running> {
  const dir = join(sessionsRoot(env), 'active')
  let names: string[]
  try {
    names = await readdir(dir)
  } catch (error) {
    return (error as { code?: string }).code === 'ENOENT' ? { known: true, active: [] } : { known: false, why: 'failed' }
  }
  const out: Active[] = []
  for (const name of names.slice(0, 512)) {
    const session = LEASE.exec(name)?.[1]
    if (!session || !names.includes(`${session}.lock`)) continue
    let pid: number | null = null
    let startedAt: number | null = null
    try {
      const said = JSON.parse(await readFile(join(dir, name), 'utf8')) as { process_id?: unknown; acquired_at?: unknown }
      pid = typeof said.process_id === 'number' ? said.process_id : null
      const at = typeof said.acquired_at === 'string' ? Date.parse(said.acquired_at) : NaN
      startedAt = Number.isFinite(at) ? at : null
    } catch {
      /* Torn while it is written: the next asking reads it. */
      continue
    }
    if (pid === null || !alive(pid)) continue
    out.push({ session, kind: 'interactive', called: 'a Vibe process', handle: null, pid, cwd: (await folderOfRecord(session, env)) ?? '', startedAt, name: '', state: null, status: null })
  }
  return { known: true, active: out }
}

/* ------------------------------------------------------------------------ *
 * The arguments
 * ------------------------------------------------------------------------ */

/**
 * A new session: no arguments of its own — Vibe chooses the id. Everything per run (`--add-dir`,
 * `--agent`) is added by whoever starts it.
 *
 * A session is a child of this module's process and ends with it: Vibe runs its back end (the
 * app-server) as a child of the terminal program, with nothing that outlives it. The next open of
 * its place resumes it by id.
 */
const fresh = (_id?: string, _name?: string, said?: string): string[] => (said && said.trim() ? [briefArg(said)] : [])

/**
 * A first prompt as the one positional argument `vibe [INITIAL_PROMPT]` takes. One that starts with a
 * dash would be read as an option and a single word as one of Vibe's commands (`mcp`, `config`,
 * `update`), so each is led by a word instead.
 */
export function briefArg(said: string): string {
  const text = said.trim()
  return text.startsWith('-') || /^\S+$/.test(text) ? `Task: ${text}` : text
}

/** A recorded session, with a sentence of this module's own as its first prompt when there is one. */
const resume = (id: string, _name?: string, said?: string): string[] => {
  if (!SESSION_ID.test(id)) throw new Error('that is not a session id')
  return ['--resume', id, ...(said && !said.startsWith('-') ? [said] : [])]
}

export const PROGRAM: Program = {
  name: 'Vibe',
  binary: BINARY,
  find,
  supports,
  readOnly: () => READ_ONLY_DISABLED.flatMap((tool) => ['--disabled-tools', tool]),
  permits: spaceRunFlags,
  newId: () => randomUUID(),
  isId: (id) => SESSION_ID.test(id),
  fresh,
  resume,
  settled,
  topOf: (projectPath, id) => topOf(id, (one) => lineageOf(projectPath, one)),
  sessions,
  install,
  installEnvironment,
  explain,
  environment,
  hooksFile,
  signal: (event) => (Object.hasOwn(SIGNALS, event) ? SIGNALS[event]! : null),
  active,
}
