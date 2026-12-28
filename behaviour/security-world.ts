import { securityProgram, SecurityFixtureWorld, sessionDoor } from 'kehikot-agent-kit/behaviour/security-steps'
import { fixtureModule } from './repositories.ts'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'

import { LAUNCH_SECRET_ENV, doorUrl, doorsFetch, mintLaunchSecret } from 'kehikot-module-protocol/serve'
import { AgentBench } from 'kehikot-module-protocol/testing'

import { guard } from '../context.ts'
import { MCP_ENV, doorEnv, launchKey, type SessionDoor } from '../doorConfig.ts'
import { BUILD, MANIFEST, MOST_READ, TICKET, answer, ours, stream } from '../doors.ts'
import { here } from '../here.ts'
import { Runs, headless } from '../live.ts'
import { ID } from '../manifest.ts'
import { PROGRAM, unifiedRoot, type Active, type Program } from '../program.ts'
import { BRING_PATH, FIND_PATH, serviceDoor } from '../services.ts'
import { assign, flushRecord, homeOf, readPlaces } from '../record.ts'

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

/** One door of `VIBE_MCP_SERVERS`, as Vibe reads it. */
interface VibeServer {
  name: string
  url: string
  api_key_env?: string
  api_key_header?: string
  api_key_format?: string
}

export class SecurityWorld extends SecurityFixtureWorld {
  protected readonly running: Active[] = []
  private readonly program: Program
  protected readonly runs: Runs
  /** The environment the module gives a conversation's Vibe process: its doors and the rest. */
  sessionEnv: Record<string, string | undefined> | null = null

  constructor() {
    super({
      folders: fixtureModule.folders('security'),
      before: (request, url) => serviceDoor()(request, { url } as never),
      here: (id, holds) => here(id, '', this.placement(holds, this.program, this.runs)),
      doorsFetch, routes: { stream, build: BUILD, page: { title: 'Vibe', ticket: TICKET }, maxBodyBytes: MOST_READ, ours },
      ...fixtureModule.security, guardModule: 'kehikot.worktrees', otherModule: 'kehikot.queue',
      bench: AgentBench, manifest: MANIFEST, answer,
      module: ID, origin: MODULE_ORIGIN, kehikko: KEHIKKO, env: process.env, secretName: 'KEHIKOT_LAUNCH_SECRET',
      mintLaunchSecret, join, assign,
    })
    /* The stand-in `vibe` on PATH, so the module finds a program. */
    const path = process.env.PATH
    process.env.PATH = `${join(import.meta.dir, '..', 'test', 'stand-in')}${delimiter}${path ?? ''}`
    this.undo.push(() => {
      process.env.PATH = path
    })
    const running = this.running
    /* A Vibe whose leases can be read (`active`): what it says holds a conversation is all `/kehikot-here` believes. */
    this.program = securityProgram(PROGRAM, '/fake/bin/vibe', running)
    this.runs = new Runs({ program: this.program, spawn: () => { throw new Error('nothing is started here') }, screen: headless, every: null, watchEvery: null })
  }

  private nextId(): string {
    this.n += 1
    return `${String(this.n).padStart(8, '0')}-0000-4000-8000-${String(this.n).padStart(12, '0')}`
  }

  /** A conversation of the project's, with its session where Vibe keeps one (`unified/<id>`): it has been spoken to. */
  protected conversation(title: string): string {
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

  // ------------------------------------------------------------------ the launch key


  /**
   * The doors Kehikot hands a conversation, as the module gives them to one Vibe process: in its environment
   * (`VIBE_MCP_SERVERS`, `doorEnv`) over the session's own environment (`environment` in program.ts), as `live.ts`
   * spawns it. Nothing is written to a file.
   */
  handsDoors(): void {
    const doors: SessionDoor[] = [sessionDoor('kehikot.notes', 'notes', doorUrl)]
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

  /** `bring` through the module's door: `as` is who calls, and with what pass. */
  async brings(title: string, space: string, as: 'nobody' | 'another module' | 'an unminted pass' | 'Kehikot'): Promise<void> {
    const headers = await this.headers(as)
    const to = { epic: space.toLowerCase(), parts: [], kehikko: KEHIKKO.key }
    const url = new URL(BRING_PATH, MODULE_ORIGIN)
    const response = await serviceDoor()(new Request(url, { method: 'POST', headers, body: JSON.stringify({ project: this.project, session: this.id(title), to, from: null }) }), { url } as never)
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  async finds(as: 'nobody' | 'Kehikot'): Promise<void> {
    const headers = await this.headers(as)
    const url = new URL(FIND_PATH, MODULE_ORIGIN)
    const response = await serviceDoor()(new Request(url, { method: 'POST', headers, body: JSON.stringify({ project: this.project, refs: ['#9'] }) }), { url } as never)
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  filedUnder(title: string): string | null {
    flushRecord()
    return this.filed(title, existsSync, readPlaces, homeOf)
  }

  // ------------------------------------------------------------------ /kehikot-here

  /** A conversation id nothing has seen: Vibe holds no lease on it, and no project has its record. */
  stranger(title: string): void {
    this.ids.set(title, this.nextId())
  }



  // ------------------------------------------------------------------ edit guards

  /** Vibe's `pre_tool` hook for one file tool, as `guard.sh` hands it to the module (`POST /api/guard`). */
  async edits(title: string, tool: string, file: string, where: string, relative = false): Promise<void> {
    const path = this.fileIn(where, file)
    const cwd = relative ? path.slice(0, -file.length - 1) : this.project
    const input = { session_id: this.id(title), hook_event_name: 'pre_tool', tool_name: tool, cwd, tool_input: { file_path: relative ? file : path, content: 'x' } }
    const token = this.keys.get(title)!
    const said = await guard(
      { session: this.id(title), token, input },
      this.guardNeeds(token, this.program, async () => ({ doors: [], modules: [], absent: [], everywhere: null, messages: null, messagesMore: 0, guards: this.guards })),
    )
    const denied = Boolean(said && typeof said === 'object' && 'decision' in said && said.decision === 'deny')
    this.said = { status: denied ? 403 : 200, text: said ? JSON.stringify(said) : '' }
  }

  async end(): Promise<void> {
    /* What the module holds is on disk before its project goes. */
    flushRecord()
    await this.closeScenario()
  }
}
