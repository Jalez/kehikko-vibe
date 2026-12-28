import { capabilityCache, helpProbe, installerPath, machinePath, runnable, sessionEnvironment, findProgram } from 'kehikot-agent-kit/record/program-discovery'
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { SPACE_RUN_MODES } from './settings.ts'
import { type Found, type Able } from './programTypes.ts'

/* ------------------------------------------------------------------------ *
 * Mistral Vibe
 * ------------------------------------------------------------------------ */

export const BINARY = 'vibe'

/** The home folder as the environment names it, which is what the program itself goes by. */
export function home(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOME || homedir()
}

/**
 * Where Vibe keeps what it knows: `~/.vibe`, or wherever `VIBE_HOME` says — the variable the
 * program itself honours, which is also how a test points this at a scratch folder. Read, never
 * written: the conversations and their leases, and nothing else.
 */
export function vibeHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.VIBE_HOME || join(home(env), '.vibe')
}

/**
 * Where Vibe saves its conversations: `[session_logging] save_dir`, `$VIBE_HOME/logs/session` by
 * default. `VIBE_SESSION_LOGGING__SAVE_DIR` (Vibe's own override of the key) is honoured; a
 * `save_dir` written in the person's `config.toml` is not read (this module reads no config file
 * of theirs), and their conversations are then not listed here.
 */
export function sessionsRoot(env: NodeJS.ProcessEnv = process.env): string {
  const said = env.VIBE_SESSION_LOGGING__SAVE_DIR
  if (said && said.startsWith('/')) return said
  if (said && said.startsWith('~/')) return join(home(env), said.slice(2))
  return join(vibeHome(env), 'logs', 'session')
}

/**
 * The places an install usually lands that a thin PATH leaves out: `uv tool`'s bin folder (where
 * the official installer puts `vibe`), Homebrew's, and Cargo's.
 */
/**
 * A place outside the home folder (Homebrew's prefixes). `KEHIKOT_VIBE_ROOT` puts them under a folder of
 * its own, so a test looks in places that are empty rather than in this machine's real Homebrew (the home
 * folder is already the test's own). Unset, as it is in the app, they are the real places.
 */
function onThisMachine(env: NodeJS.ProcessEnv, path: string): string {
  const root = env.KEHIKOT_VIBE_ROOT ?? process.env.KEHIKOT_VIBE_ROOT
  return machinePath(root, path)
}

function usualDirs(env: NodeJS.ProcessEnv): string[] {
  const at = home(env)
  return [join(at, '.local', 'bin'), onThisMachine(env, '/opt/homebrew/bin'), onThisMachine(env, '/usr/local/bin'), join(at, '.cargo', 'bin')]
}

/**
 * Where `uv` and `curl` usually are, beside PATH. `KEHIKOT_VIBE_TOOL_DIRS` (a PATH-style list,
 * empty for none) replaces them, which is how a test keeps this machine's real tools out of what it
 * checks.
 */
export function toolDirs(env: NodeJS.ProcessEnv): string[] {
  const said = env.KEHIKOT_VIBE_TOOL_DIRS
  return said === undefined ? [join(home(env), '.local', 'bin'), join(home(env), '.cargo', 'bin'), onThisMachine(env, '/opt/homebrew/bin'), onThisMachine(env, '/usr/local/bin')] : said.split(delimiter).filter(Boolean)
}

/** PATH with the usual places added after it, so `uv` is found under the desktop app's thin one. */
export function installPath(env: NodeJS.ProcessEnv): string {
  return installerPath(env, toolDirs(env))
}

export { runnable }

export function find(env: NodeJS.ProcessEnv = process.env): Found {
  return findProgram(BINARY, env, usualDirs(env))
}

/**
 * The flags every session needs, checked against Vibe 3.0.4's `vibe --help` (its `cli.rs`):
 *
 *     --resume [SESSION_ID]   Resume a session. Without SESSION_ID, shows an interactive picker.
 *     --add-dir <ADD_DIR>     Additional working directory for file access. Repeat the flag.
 */
const NEEDS: readonly { said: string; test: RegExp }[] = [
  { said: '--resume', test: /--resume\b/ },
  { said: '--add-dir', test: /--add-dir\b/ },
]

/**
 * Protocol 2.126.0: how a conversation that only reads is run, on every start and resume. Vibe's own `--disabled-tools`,
 * once per tool, for every built-in tool that writes or runs a command (read in Vibe's own `config schema`): the shells
 * and their input (bash, git_bash, powershell), edit and write_file, and task, whose subagent would have its own tools.
 * What is left reads: read_file, grep, todo, the shells' output, web_fetch and web_search, ask_user_question, skills. Its
 * MCP tools are held by Kehikot's doors (only tools that read are listed to it). From the help:
 *
 *     --disabled-tools <DISABLED_TOOLS>   Disable specific tools after --enabled-tools filtering. Repeat the flag
 */
const READS = /--disabled-tools\b/
export const READ_ONLY_DISABLED = ['bash', 'bash_stdin', 'bash_log_file', 'git_bash', 'git_bash_stdin', 'git_bash_log_file', 'powershell', 'powershell_stdin', 'powershell_log_file', 'edit', 'write_file', 'task'] as const

/**
 * The approval policies a copy's help lists for `--approval-policy` (Vibe 3.2.0, where agents and approval policies were
 * split). From the help of the copy installed on 2026-12-10:
 *
 *     --approval-policy <NAME>
 *             Approval policy to use (ask, accept-edits, smart-approve, auto-approve, or custom). Defaults to the 'default_approval_policy' config setting
 *
 * The list may wrap over lines, so everything up to the closing parenthesis is read; "or custom" is no policy. None for
 * a help without the flag (Vibe 3.0.4 had only `--agent`).
 */
export function approvalPolicies(help: string): string[] {
  const listed = /--approval-policy <[^>]*>[^(]*\(([^)]*)\)/.exec(help)?.[1] ?? ''
  return listed
    .split(/,|\bor\b/)
    .map((one) => one.trim())
    .filter((one) => /^[a-z][a-z-]{0,31}$/.test(one) && one !== 'custom')
}

/**
 * `--approval-policy <mode>` for a conversation Kehikot started for a space (`spaceRunMode` in settings.ts): nothing for
 * a policy this copy does not list, and never `auto-approve`, which approves every call.
 */
export function spaceRunFlags(mode: string, able: Pick<Able, 'policies'>): string[] {
  if (mode === 'auto-approve' || !(SPACE_RUN_MODES as readonly string[]).includes(mode) || !able.policies?.includes(mode)) return []
  return ['--approval-policy', mode]
}

const capabilities = capabilityCache<Able>()

/**
 * What the program prints for a command that only answers, read through a real pipe, whole.
 * Standard input closed; `''` for anything that went wrong.
 */
const answered = helpProbe((args, options, done) => execFile('/bin/sh', args, options, done), false)

/**
 * Whether this copy has what is used, asked once per binary per build. A copy whose help cannot be
 * read at all is NOT called too old: nothing was learned, and nothing extra is passed either.
 */
export async function supports(file: string): Promise<Able> {
  const { known, remember } = capabilities(file)
  if (known) return known
  const help = await answered(file, ['--help'], environment())
  let said: Able
  if (!help) said = { ok: true, missing: null, tells: false, lists: false, names: false, configures: false, plugins: false, backgrounds: false, reads: false, policies: [] }
  else {
    const missing = NEEDS.find((one) => !one.test.test(help))?.said ?? null
    const adds = /--add-dir\b/.test(help)
    said = { ok: missing === null, missing, tells: adds, lists: true, names: false, configures: adds, plugins: adds, backgrounds: false, reads: READS.test(help), policies: approvalPolicies(help) }
  }
  remember(said)
  return said
}

/**
 * The variables a Vibe process, or a module host, may have set that a session opened here must
 * not inherit: `VIBE_CWD` moves its working folder (it is `--workdir`), and the app-server ones
 * point its back end somewhere else.
 */
const NESTED = ['VIBE_CWD', 'VIBE_APP_SERVER_CMD', 'VIBE_APP_SERVER_BIN', 'VIBE_APP_SERVER_CWD']

/**
 * A session's environment: the person's (`personEnv`, without the host's own `bun` this module was
 * started with first on its PATH and `BUN_BE_BUN`), without the variables above.
 */
export function environment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return sessionEnvironment(env, NESTED)
}
