import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { HOST_CALLER, SERVICE_CALLER_HEADER, SERVICE_PASS_HEADER, placedGuardsSchema } from 'kehikot-module-protocol'
import { LAUNCH_SECRET_ENV, doorUrl, doorsFetch, mintLaunchSecret } from 'kehikot-module-protocol/serve'
import { AgentBench } from 'kehikot-module-protocol/testing'

import { guard } from '../context.ts'
import { MCP_ENV, doorEnv, freshToken, launchKey, type SessionDoor } from '../doorConfig.ts'
import { BUILD, MANIFEST, MOST_READ, TICKET, answer, ours, stream } from '../doors.ts'
import { here, type HereNeeds } from '../here.ts'
import { Runs, headless } from '../live.ts'
import { ID } from '../manifest.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, unifiedRoot, type Active, type Program } from '../program.ts'
import { BRING_PATH, FIND_PATH, serviceDoor } from '../services.ts'
import { assign, flushRecord, homeOf, readPlaces, tokenFor, type NamedPlace } from '../record.ts'

/**
 * The world of the security scenarios (`@world:security`): the real module's doors as its server mounts them
 * (`serve.ts` / `vite.config.ts`: the protocol's doors over `answer`, and `serviceDoor()` before them), its
 * `/kehikot-here`, its guard hook and the doors it hands a session (`VIBE_MCP_SERVERS`, `doorEnv`); a stand-in Kehikot
 * of the protocol's (`AgentBench`: a host on 127.0.0.1 that issues keys, mints passes and answers messages only for
 * what the module's record still places); and a temporary project that is a git repository with a worktree beside it.
 * The stand-in `vibe` (`test/stand-in/vibe`) is on PATH, as in the module's other world; no real Vibe is run.
 *
 * Conversations are named by title in the sentences; this keeps which id and key each one is.
 */

const KEHIKKO = { key: 'k1a2b3c4' }
const MODULE_ORIGIN = 'http://127.0.0.1:9040'
const HOST_ORIGIN = 'http://127.0.0.1:4170'

/** The guard a module like Worktrees places on a kehikko (protocol 2.78.0): no edit in a main checkout. */
const WORKTREES_GUARD = (why: string) =>
  placedGuardsSchema.parse([{ module: 'kehikot.worktrees', name: 'Worktrees', guard: { id: 'main-checkout', tool: 'edit', match: { checkouts: ['main'] }, action: 'deny', why } }])

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' }
function git(cwd: string, ...args: string[]): void {
  const done = Bun.spawnSync(['git', ...args], { cwd, env: GIT_ENV })
  if (done.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${done.stderr.toString()}`)
}

export interface Said {
  status: number
  text: string
}

/** One door of `VIBE_MCP_SERVERS`, as Vibe reads it. */
interface VibeServer {
  name: string
  url: string
  api_key_env?: string
  api_key_header?: string
  api_key_format?: string
}

export class SecurityWorld {
  readonly project: string
  private readonly made: string[] = []
  private readonly undo: (() => unknown)[] = []
  private readonly ids = new Map<string, string>()
  private readonly keys = new Map<string, string>()
  private readonly running: Active[] = []
  private readonly program: Program
  private readonly runs: Runs
  private bench: AgentBench | null = null
  private secret: string | null = null
  private n = 0
  /** What the last ask was answered. */
  said: Said | null = null
  /** The environment the module gives a conversation's Vibe process: its doors and the rest. */
  sessionEnv: Record<string, string | undefined> | null = null
  /** The guards Kehikot says are placed on the conversation's kehikko. */
  private guards: ReturnType<typeof WORKTREES_GUARD> = []
  /** The project's worktrees, by name. */
  private readonly worktrees = new Map<string, string>()

  constructor() {
    this.project = this.dir('project')
    /* The stand-in `vibe` on PATH, so the module finds a program. */
    const path = process.env.PATH
    process.env.PATH = `${join(import.meta.dir, '..', 'test', 'stand-in')}${delimiter}${path ?? ''}`
    this.undo.push(() => {
      process.env.PATH = path
    })
    const running = this.running
    /* A Vibe whose leases can be read (`active`): what it says holds a conversation is all `/kehikot-here` believes. */
    this.program = {
      ...PROGRAM,
      find: () => ({ file: '/fake/bin/vibe', looked: ['/fake/bin'], usual: [] }),
      supports: async () => ({ ok: true, missing: null, tells: false, lists: true, names: false, configures: false, plugins: false }),
      active: async () => ({ known: true, active: running }),
    }
    this.runs = new Runs({ program: this.program, spawn: () => { throw new Error('nothing is started here') }, screen: headless, every: null, watchEvery: null })
  }

  private dir(what: string): string {
    const one = realpathSync(mkdtempSync(join(tmpdir(), `kehikko-vibe-security-${what}-`)))
    this.made.push(one)
    return one
  }

  private place(space: string): NamedPlace {
    return { epic: space.toLowerCase(), parts: [], kehikko: KEHIKKO, kehikkoName: 'Development' }
  }

  private nextId(): string {
    this.n += 1
    return `${String(this.n).padStart(8, '0')}-0000-4000-8000-${String(this.n).padStart(12, '0')}`
  }

  /** A conversation of the project's, with its session where Vibe keeps one (`unified/<id>`): it has been spoken to. */
  private conversation(title: string): string {
    const id = this.nextId()
    this.ids.set(title, id)
    const folder = join(unifiedRoot(), id)
    const generation = String(1).padStart(16, '0')
    mkdirSync(join(folder, 'generations', generation), { recursive: true })
    const at = Date.now()
    const session = { id, parent_session_id: null, title, preview: title, status: { type: 'idle' }, created_at: at, updated_at: at, cwd: this.project, model: 'mistral-medium-3.5' }
    writeFileSync(join(folder, 'generations', generation, 'projection-state.json'), JSON.stringify({ projection_state_version: 1, session_id: id, snapshot_sequence: 1, watermark: 0, snapshot: { format: 'vibe.public-session-state/v1', event_id: 0, session, history: null } }))
    writeFileSync(join(folder, 'CURRENT'), JSON.stringify({ store_format: 'mistral.vibe.unified-session-store/v1', session_id: id, generation, snapshot_sequence: 1, manifest_sha256: '0'.repeat(64) }))
    this.undo.push(() => rmSync(folder, { recursive: true, force: true }))
    return id
  }

  id(title: string): string {
    const id = this.ids.get(title)
    if (!id) throw new Error(`no conversation is called ${JSON.stringify(title)} here`)
    return id
  }

  /** The stand-in Kehikot, the only host the module can reach while the scenario runs. */
  private async host(): Promise<AgentBench> {
    if (this.bench) return this.bench
    const door = (method: string, path: string, query: URLSearchParams, body: Record<string, unknown> | null) => answer(method, path, query, body, null)
    this.bench = await AgentBench.open({ manifest: MANIFEST, door, project: this.project } as never)
    return this.bench
  }

  // ------------------------------------------------------------------ the launch key

  kehikotStartsWithKey(): void {
    this.secret = mintLaunchSecret()
    const had = process.env.KEHIKOT_LAUNCH_SECRET
    process.env.KEHIKOT_LAUNCH_SECRET = this.secret
    this.undo.push(() => {
      if (had === undefined) delete process.env.KEHIKOT_LAUNCH_SECRET
      else process.env.KEHIKOT_LAUNCH_SECRET = had
    })
  }

  /** A request to the module's server, mounted as `serve.ts` mounts it: the host's services first, then the doors. */
  private async server(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const before = await serviceDoor()(request.clone(), { url } as never)
    if (before) return before
    const doors = doorsFetch({ manifest: MANIFEST, answer, stream, build: BUILD, page: { title: 'Vibe', ticket: TICKET }, maxBodyBytes: MOST_READ, ours })
    return (await doors(request)) ?? new Response('not found', { status: 404 })
  }

  async asksForTools(withKey: boolean): Promise<void> {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...(withKey && this.secret ? { authorization: `Bearer ${this.secret}` } : {}) }
    const response = await this.server(new Request(new URL('/mcp', MODULE_ORIGIN), { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) }))
    this.said = { status: response.status, text: await response.text() }
  }

  /**
   * The doors Kehikot hands a conversation, as the module gives them to one Vibe process: in its environment
   * (`VIBE_MCP_SERVERS`, `doorEnv`) over the session's own environment (`environment` in program.ts), as `live.ts`
   * spawns it. Nothing is written to a file.
   */
  handsDoors(): void {
    const doors: SessionDoor[] = [{ module: 'kehikot.notes', name: 'notes', url: doorUrl(HOST_ORIGIN, 'kehikot.notes', 't'.repeat(22)), transport: 'http' }]
    this.sessionEnv = { ...PROGRAM.environment(), ...doorEnv(doors, PROGRAM.environment(), launchKey()) }
  }

  private servers(): VibeServer[] {
    const raw = this.sessionEnv?.[MCP_ENV]
    if (!raw) throw new Error(`the session is given no ${MCP_ENV}`)
    const servers = JSON.parse(raw) as VibeServer[]
    if (!servers.length) throw new Error('the session is given no door')
    return servers
  }

  doorsSendKey(): void {
    for (const server of this.servers()) {
      const sends = { env: server.api_key_env ?? null, header: server.api_key_header ?? null, format: server.api_key_format ?? null }
      if (sends.env !== LAUNCH_SECRET_ENV || sends.header !== 'Authorization' || sends.format !== 'Bearer {token}') throw new Error(`the door ${server.name} does not send the launch key from ${LAUNCH_SECRET_ENV}: ${JSON.stringify(sends)}`)
    }
  }

  keyInNoDoor(): void {
    const raw = this.sessionEnv?.[MCP_ENV] ?? ''
    if (this.secret && raw.includes(this.secret)) throw new Error(`the launch key is written in the doors: ${raw.slice(0, 300)}`)
  }

  sessionHasKey(): void {
    const has = this.sessionEnv?.[LAUNCH_SECRET_ENV]
    if (has !== this.secret) throw new Error(`the session's ${LAUNCH_SECRET_ENV} is ${has === undefined ? 'not set' : 'another key'}`)
  }

  // ------------------------------------------------------------------ Kehikot's services: find and bring

  unplaced(title: string): void {
    this.conversation(title)
  }

  placedIn(title: string, space: string): void {
    const id = this.conversation(title)
    const written = assign(this.project, this.place(space), id, { own: true })
    if (!written.ok) throw new Error(written.error)
  }

  /** `bring` through the module's door: `as` is who calls, and with what pass. */
  async brings(title: string, space: string, as: 'nobody' | 'another module' | 'an unminted pass' | 'Kehikot'): Promise<void> {
    const host = await this.host()
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (as === 'another module') Object.assign(headers, { [SERVICE_CALLER_HEADER]: 'kehikot.queue', [SERVICE_PASS_HEADER]: host.host.mintPass() })
    if (as === 'an unminted pass') Object.assign(headers, { [SERVICE_CALLER_HEADER]: HOST_CALLER, [SERVICE_PASS_HEADER]: 'q'.repeat(40) })
    if (as === 'Kehikot') Object.assign(headers, { [SERVICE_CALLER_HEADER]: HOST_CALLER, [SERVICE_PASS_HEADER]: host.host.mintPass() })
    const to = { epic: space.toLowerCase(), parts: [], kehikko: KEHIKKO.key }
    const url = new URL(BRING_PATH, MODULE_ORIGIN)
    const response = await serviceDoor()(new Request(url, { method: 'POST', headers, body: JSON.stringify({ project: this.project, session: this.id(title), to, from: null }) }), { url } as never)
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  async finds(as: 'nobody' | 'Kehikot'): Promise<void> {
    const host = await this.host()
    const headers: Record<string, string> = { 'content-type': 'application/json', ...(as === 'Kehikot' ? { [SERVICE_CALLER_HEADER]: HOST_CALLER, [SERVICE_PASS_HEADER]: host.host.mintPass() } : {}) }
    const url = new URL(FIND_PATH, MODULE_ORIGIN)
    const response = await serviceDoor()(new Request(url, { method: 'POST', headers, body: JSON.stringify({ project: this.project, refs: ['#9'] }) }), { url } as never)
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  filedUnder(title: string): string | null {
    flushRecord()
    if (!existsSync(join(this.project, '.kehikot'))) return null
    const read = readPlaces(this.project)
    if (!read.ok) throw new Error(read.error)
    const home = homeOf(read.value, this.id(title))
    if (home === null) return null
    for (const space of ['Auth', 'Docs', 'Billing']) if (placeKey(this.place(space)) === home) return space
    return home
  }

  // ------------------------------------------------------------------ /kehikot-here

  private hereNeeds(holds: boolean): HereNeeds {
    return {
      program: this.program,
      showingIn: (path) => this.runs.showingIn(path),
      knownProjects: () => [this.project],
      hostHas: async (folder) => holds && folder === this.project,
      told: (path, assigned) => this.runs.told(path, assigned),
    }
  }

  /** A conversation id nothing has seen: Vibe holds no lease on it, and no project has its record. */
  stranger(title: string): void {
    this.ids.set(title, this.nextId())
  }

  /** The person has `space` on screen in a Vibe container. */
  onScreen(space: string): void {
    const page = `page-${++this.n}-security`
    this.runs.feeds(page)
    this.runs.show(page, { projectPath: this.project, key: placeKey(this.place(space)), place: this.place(space), onScreen: true })
  }

  /** A conversation a Vibe process holds now (its lease), in `folder` ('the project' or a folder of its own). */
  runsIn(title: string, folder: 'the project' | 'elsewhere'): void {
    const id = this.conversation(title)
    const cwd = folder === 'the project' ? this.project : this.dir('elsewhere')
    this.running.push({ session: id, kind: 'interactive', called: 'interactive', handle: null, pid: 4000 + this.n, cwd, startedAt: 1, name: title })
  }

  /** `/kehikot-here` typed in it; `holds` is whether Kehikot holds the conversation's folder as a project. */
  async typesHere(title: string, holds = true): Promise<void> {
    this.said = { status: 200, text: await here(this.id(title), '', this.hereNeeds(holds)) }
  }

  // ------------------------------------------------------------------ messaging

  /** A conversation the module launched at the space: its key is on its own door's URL, and issued to Kehikot. */
  async launchedIn(title: string, space: string): Promise<void> {
    const host = await this.host()
    const id = this.conversation(title)
    const written = assign(this.project, this.place(space), id, { own: false })
    if (!written.ok) throw new Error(written.error)
    const token = tokenFor(this.project, id, freshToken)
    if (!token) throw new Error('no key was given')
    host.host.issued.set(token, { module: ID, project: this.project })
    this.keys.set(title, token)
  }

  /** `send_message` through its own door, giving `other`'s key as `placeToken`. */
  async sendsWithKeyOf(title: string, other: string): Promise<void> {
    const host = await this.host()
    await host.call(this.keys.get(title)!, 'send_message', { body: 'hello', placeToken: this.keys.get(other)! })
    this.said = { status: host.answer?.isError ? 400 : 200, text: host.answer?.text ?? '' }
  }

  sentAs(): string | null {
    const sends = this.bench?.host.asked.filter((one) => one.method === 'messages.send') ?? []
    const token = sends.at(-1)?.params.token
    for (const [title, key] of this.keys) if (key === token) return title
    return token === undefined ? null : String(token)
  }

  // ------------------------------------------------------------------ edit guards

  /** The project is a git repository on main, with a linked worktree beside it. */
  repository(worktree: string): void {
    git(this.project, 'init', '-q', '-b', 'main')
    git(this.project, 'commit', '-q', '--allow-empty', '-m', 'start')
    const folder = join(this.dir('worktrees'), worktree)
    git(this.project, 'worktree', 'add', '-q', '-b', worktree, folder)
    this.worktrees.set(worktree, realpathSync(folder))
  }

  guardedBy(why: string): void {
    this.guards = WORKTREES_GUARD(why)
  }

  /** A conversation the module started at the space, with its token: what the guard hook carries. */
  startedIn(title: string, space: string): void {
    const id = this.conversation(title)
    const written = assign(this.project, this.place(space), id, { own: true })
    if (!written.ok) throw new Error(written.error)
    const token = tokenFor(this.project, id, freshToken)
    if (!token) throw new Error('no token was given')
    this.keys.set(title, token)
  }

  /** Where a file is: in the main checkout, in a worktree, or outside any checkout. */
  private fileIn(where: string, file: string): string {
    if (where === 'the main checkout') return join(this.project, file)
    if (where === 'outside any checkout') return join(this.dir('scratch'), file)
    const worktree = this.worktrees.get(where.replace(/^the worktree /, '').replace(/^"|"$/g, ''))
    if (!worktree) throw new Error(`no ${where} here`)
    return join(worktree, file)
  }

  /** Vibe's `pre_tool` hook for one file tool, as `guard.sh` hands it to the module (`POST /api/guard`). */
  async edits(title: string, tool: string, file: string, where: string, relative = false): Promise<void> {
    const path = this.fileIn(where, file)
    const cwd = relative ? path.slice(0, -file.length - 1) : this.project
    const input = { session_id: this.id(title), hook_event_name: 'pre_tool', tool_name: tool, cwd, tool_input: { file_path: relative ? file : path, content: 'x' } }
    const token = this.keys.get(title)!
    const said = await guard(
      { session: this.id(title), token, input },
      {
        program: this.program,
        startedOf: (asked) => (asked === token ? { projectPath: this.project, projectId: null, place: this.place('Auth') } : null),
        host: async () => ({ doors: [], modules: [], absent: [], everywhere: null, messages: null, messagesMore: 0, guards: this.guards }),
        keptGuards: () => null,
        keepGuards: () => {},
      },
    )
    const denied = Boolean(said && typeof said === 'object' && 'decision' in said && said.decision === 'deny')
    this.said = { status: denied ? 403 : 200, text: said ? JSON.stringify(said) : '' }
  }

  async end(): Promise<void> {
    /* What the module holds is on disk before its project goes. */
    flushRecord()
    await this.bench?.close()
    for (const one of this.undo.reverse()) await one()
    for (const one of this.made) rmSync(one, { recursive: true, force: true })
  }
}
