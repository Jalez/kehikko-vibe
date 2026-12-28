import { settledTop, type Lineage } from 'kehikot-agent-kit/serve/top'
import { realpathSync } from 'node:fs'
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { sessionsRoot } from './programDiscovery.ts'
import { type Recorded } from './programTypes.ts'
import { outcomeOf, type Outcome } from './usage.ts'

/* ------------------------------------------------------------------------ *
 * Its records: <save_dir>/unified/<id>/CURRENT → generations/<g>/projection-state.json
 * ------------------------------------------------------------------------ */

/**
 * A session id as Vibe spells one: UUID-shaped, twenty random hex digits and a stable suffix of
 * twelve (`generate_session_id` in its harness).
 */
export const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const GENERATION = /^[0-9]{16}$/

/** Where the unified sessions are: one folder per conversation. */
export function unifiedRoot(env: NodeJS.ProcessEnv = process.env): string {
  return join(sessionsRoot(env), 'unified')
}

/**
 * Where Vibe keeps the record of session `id` — its `CURRENT` pointer, which names the newest
 * generation — or null when this computer has none.
 */
export async function recordFile(_projectPath: string, id: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  if (!SESSION_ID.test(id)) return null
  const file = join(unifiedRoot(env), id, 'CURRENT')
  try {
    return (await stat(file)).isFile() ? file : null
  } catch {
    return null
  }
}

export const LABEL_CHARS = 80
const TITLE_CHARS = 120
/** A generation's projection is small: the history is held apart, in chunks (`_detach_projection_history`). */
const PROJECTION_BYTES = 4 * 1024 * 1024

const line = (text: unknown, most: number): string => {
  const first = typeof text === 'string' ? (text.split('\n').map((one) => one.trim()).find(Boolean) ?? '') : ''
  return first.length > most ? `${first.slice(0, most - 1).trimEnd()}…` : first
}

const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null)

/**
 * What a generation's public session says: the folder, whether it is a person's own conversation,
 * its title and preview, when it changed, the model, and the tokens in its context.
 */
export interface Meta {
  id: string
  cwd: string
  /** A subagent's session, or one another session started, is not a conversation of the person's. */
  person: boolean
  /** The session that spawned it, when it is a subagent's (`parent_session_id`): the kit's sub-agent rule opens that one. */
  parent: string | null
  title: string
  preview: string
  updatedAt: number | null
  model: string | null
  /** `context_usage`: what was in the window at the last request. */
  context: { input: number; cached: number; output: number; total: number } | null
  /** What its newest telling turn says of usage (usage.ts). */
  outcome: Outcome | null
}

/** The public session out of a projection state (`snapshot.session`), or null for anything else. */
export function metaOf(projection: unknown): Meta | null {
  const root = projection && typeof projection === 'object' ? (projection as Record<string, unknown>) : null
  const snapshot = root?.snapshot && typeof root.snapshot === 'object' ? (root.snapshot as Record<string, unknown>) : null
  const s = snapshot?.session && typeof snapshot.session === 'object' ? (snapshot.session as Record<string, unknown>) : null
  if (!s || typeof s.id !== 'string' || !SESSION_ID.test(s.id)) return null
  const usage = s.context_usage && typeof s.context_usage === 'object' ? (s.context_usage as Record<string, unknown>) : null
  const total = usage ? (count(usage.total_tokens) ?? 0) || (count(usage.input_tokens) ?? 0) + (count(usage.output_tokens) ?? 0) : 0
  return {
    id: s.id,
    cwd: typeof s.cwd === 'string' ? s.cwd : '',
    person: !s.parent_session_id && !s.started_by_session_id,
    parent: typeof s.parent_session_id === 'string' && SESSION_ID.test(s.parent_session_id) ? s.parent_session_id : null,
    title: typeof s.title === 'string' ? s.title : '',
    preview: typeof s.preview === 'string' ? s.preview : '',
    updatedAt: count(s.updated_at),
    model: typeof s.model === 'string' && s.model.trim() ? s.model.trim().slice(0, 80) : null,
    context: usage && total > 0 ? { input: count(usage.input_tokens) ?? 0, cached: count(usage.cached_input_tokens) ?? 0, output: count(usage.output_tokens) ?? 0, total } : null,
    outcome: outcomeOf(projection),
  }
}

/** The projection a `CURRENT` pointer names, parsed, or null. Only that one small file is read. */
export async function projectionAt(current: string): Promise<unknown> {
  try {
    const pointer = JSON.parse(await readFile(current, 'utf8')) as { generation?: unknown }
    if (typeof pointer.generation !== 'string' || !GENERATION.test(pointer.generation)) return null
    const file = join(current, '..', 'generations', pointer.generation, 'projection-state.json')
    const handle = await open(file, 'r')
    try {
      const size = (await handle.stat()).size
      if (size > PROJECTION_BYTES) return null
      const buffer = Buffer.alloc(size)
      await handle.read(buffer, 0, size, 0)
      return JSON.parse(buffer.toString('utf8'))
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

const described = new Map<string, { stamp: string; meta: Meta | null }>()

/** A session's meta from its record, read again only when its `CURRENT` changed. */
export async function describe(current: string): Promise<{ meta: Meta | null; lastActive: number } | null> {
  let info: { size: number; mtimeMs: number; ino: number }
  try {
    info = await stat(current)
  } catch {
    return null
  }
  const stamp = `${info.ino}@${info.size}@${info.mtimeMs}`
  const known = described.get(current)
  if (known?.stamp === stamp) return { meta: known.meta, lastActive: known.meta?.updatedAt ?? info.mtimeMs }
  const meta = metaOf(await projectionAt(current))
  described.set(current, { stamp, meta })
  while (described.size > 2048) described.delete(described.keys().next().value!)
  return { meta, lastActive: meta?.updatedAt ?? info.mtimeMs }
}

/** What a session is called: its title (Vibe writes one in the background), else its preview. */
export function labelOf(meta: Meta | null): string {
  if (!meta) return ''
  return line(meta.title, LABEL_CHARS) || line(meta.preview, LABEL_CHARS)
}

/** The first line of what a session's preview says: what a subagent was asked, for research.ts. */
export function firstPrompt(meta: Meta | null): string {
  return meta ? line(meta.preview, LABEL_CHARS) || line(meta.title, LABEL_CHARS) : ''
}

/** A folder as the program would name it: Vibe writes the path it resolved (`/tmp` is `/private/tmp`). */
function spellings(path: string): Set<string> {
  const out = new Set([path])
  try {
    out.add(realpathSync(path))
  } catch {
    /* Not there. */
  }
  return out
}

/** Every conversation folder under the unified root, by id. */
async function sessionDirs(env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  const names = await readdir(unifiedRoot(env)).catch(() => [] as string[])
  return names.filter((one) => SESSION_ID.test(one))
}

export async function sessions(projectPath: string, also: readonly string[] = []): Promise<Recorded[]> {
  const folders = spellings(projectPath)
  const wanted = new Set(also.filter((id) => SESSION_ID.test(id)))
  const found: Recorded[] = []
  for (const id of await sessionDirs()) {
    const said = await describe(join(unifiedRoot(), id, 'CURRENT'))
    if (!said?.meta) continue
    const here = folders.has(said.meta.cwd) || [...spellings(said.meta.cwd)].some((one) => folders.has(one))
    /* A project's own record names it, whatever folder it ran in (a project whose folder was renamed). */
    if (!wanted.has(id) && (!here || !said.meta.person)) continue
    const label = labelOf(said.meta)
    found.push({ id, label, firstPrompt: line(said.meta.preview, LABEL_CHARS) || label, lastPrompt: line(said.meta.title, TITLE_CHARS), prs: [], next: [], lastActive: said.lastActive })
  }
  return found.sort((a, b) => b.lastActive - a.lastActive)
}

/** What a recorded session ran in: what `/kehikot-here` takes as its folder. */
export async function folderOfRecord(id: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const file = await recordFile('', id, env)
  if (!file) return null
  return (await describe(file))?.meta?.cwd || null
}

/** Where a conversation is now, from an id it was once under. Vibe keeps one id per conversation, so it is that id. */
export function headOf(id: string, _held?: ReadonlyMap<string, Recorded>, _live?: ReadonlySet<string>): string {
  return id
}

/* ------------------------------------------------------------------------ *
 * A new session's id, which Vibe chooses
 * ------------------------------------------------------------------------ */

/**
 * The id Vibe gave each new session this module started, by the id this module opened it under.
 *
 * Vibe takes no session id on its command line. Its hooks name it — every hook is handed
 * `session_id` — and `tell.sh` passes it here (`learnSession`) beside the run's own id, which only
 * this module and the session's environment know. A `/clear` is a new session id in the same
 * process, said the same way.
 */
const LEARNED = new Map<string, string>()

export function learnSession(opened: string, session: string): void {
  if (!SESSION_ID.test(opened) || !SESSION_ID.test(session)) return
  LEARNED.delete(opened)
  LEARNED.set(opened, session)
  while (LEARNED.size > 1024) LEARNED.delete(LEARNED.keys().next().value!)
}

/** The conversation a run's own id was said to be (`learnSession`), or null. */
export const learnedSession = (opened: string): string | null => LEARNED.get(opened) ?? null

/** A recorded conversation's parent: the session that spawned it, when its meta names one (`parent_session_id`, a subagent's). */
const LINEAGE = async (_projectPath: string, id: string): Promise<Lineage | null> => {
  const file = await recordFile('', id)
  const parent = file ? (await describe(file))?.meta?.parent : null
  return parent ? { parent, root: null } : null
}

/**
 * Whose a recorded conversation is, for the kit's sub-agent rule: `undefined` when there is no record of it,
 * `null` for a top-level conversation, its parent for a sub-agent's (`LINEAGE`).
 */
export async function lineageOf(projectPath: string, id: string): Promise<Lineage | null | undefined> {
  const one = id
  if (!((await recordFile(projectPath, one)))) return undefined
  return LINEAGE(projectPath, one)
}

/** The conversation `id` is, once there is a record of it: its top-level conversation (the kit's rule), never a sub-agent's. */
export async function settled(projectPath: string, id: string): Promise<string | null> {
  return settledTop(LEARNED.get(id) ?? id, (one) => lineageOf(projectPath, one))
}
