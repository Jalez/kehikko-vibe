import { checkPosting, type Posting, type PostingAsked } from 'kehikot-agent-kit/serve/posting'
import { spaceOf } from 'kehikot-agent-kit/page/place'
import { subSpacesNote } from 'kehikot-agent-kit/serve/sub-spaces'
import type { SpaceNode } from 'kehikot-module-protocol'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

import { checkToolCall, checkoutOf } from 'kehikot-module-protocol/serve'
import { NOTICE_LIMITS, type BoardTold, CLI_TOOLS, doorCarriesPlace, guardSays, toolReading, researchLine, sessionNotes, subagentNotes, type NotesPlace, type NotesTold, type PlacedGuard, type WorkQueue } from 'kehikot-module-protocol'

import type { DoorsAsked, HostPlace } from './doorConfig.ts'
import { ID } from './manifest.ts'
import { placeKey } from './place.ts'
import { folderOf, postingPort } from './posting.ts'
import type { Program } from './program.ts'
import { BOOT, restartedSince } from './restarted.ts'
import { restartNote, unguardedSaid } from './workQueue.ts'
import { heldSkills, kitSkills, skillsText, writeNotes } from './skills.ts'
import { PLACE_TOKEN, born, byToken, homeOf, isPlaceless, placeAt, projectRoot, readPlaces, readSettings, type NamedPlace, type Places } from './record.ts'

/**
 * What a session this module started is told of where it is, without anybody typing anything:
 * its place, and the modules on its kehikko. And the session filed under that place, as
 * `/kehikot-here` would file it.
 *
 * ## How it is told
 *
 *  - **At its start** — a new conversation, or one `/clear` makes in the same process — the whole
 *    of it: the place, one line per module on the kehikko, with its MCP server's name in this
 *    session and its skills, and the skills given to it, as `/name` entries (`skillsText`). This
 *    module writes it into the `AGENTS.md` of the session's own folder before the session starts
 *    (`startText`, called by live.ts), and Vibe puts an added directory's `AGENTS.md` into the
 *    session's instructions (its harness's `load_project_docs` over `--add-dir` roots). A resumed
 *    conversation keeps the instructions it was made with (Vibe stores them with it), so it hears
 *    of a change only as below.
 *  - **After a tool call**, only what changed since the session was last told: modules put on the
 *    kehikko or taken off it, or the conversation moved to another place by the person. Vibe has
 *    no hook at a prompt; its `post_tool` hook runs `context.sh` from the session's folder, which
 *    posts the session's id and its place token to `POST /api/context` and prints what comes
 *    back, and Vibe appends that (`hook_specific_output.additional_context`) to the tool's result.
 *    Nothing when nothing changed. A conversation never told anything (resumed from before Kehikot)
 *    is told the whole of it the first time. What it was told is kept beside its doors
 *    (`toldFile`), so a restart of this module does not tell it twice; and the folder's
 *    `AGENTS.md` is written again, so a `/clear` starts from what is true now.
 *
 * The modules are the host's to say (`modules` in its answer to `POST /host/place`, asked again
 * with the session's own token each time). A host too old to list them, or one that does not
 * answer, gets the place said and the modules left to `read_canvas`. What a module calls itself
 * and its one line are its own words: quoted, one line each, and said to be text.
 *
 * ## The filing
 *
 * A conversation this module started is filed under the place it was started at as soon as it is
 * a conversation — Vibe holds a record of it — exactly as `/kehikot-here` files one: it
 * belongs there, and is that kehikko's own when the kehikko had none (`born`). `settle` in
 * live.ts does this while this process holds the run; the hook does it whatever happened to the
 * run in between (this module restarted, the view closed, the conversation cleared into a new
 * one). Never for a conversation the record already files somewhere — it stays where the person
 * put it — nor one a person took off its place (`detached`) or said is not a Kehikot one
 * (`ignored`).
 */

/** Where a token's conversation was started, as this module gave it out. */
export interface Started {
  projectPath: string
  projectId: string | null
  place: NamedPlace
  /** A task the host started with no place (Jalez/kehikko#827): filed as listed there, never as its home or own. */
  placeless?: true
}

export interface ContextNeeds {
  program: Pick<Program, 'isId' | 'settled'>
  /** Where the conversation behind a token was started: from the runs, what was issued, or its kept folder. Null for a token this module did not give out. */
  startedOf(token: string): Started | null
  /** The host's answer for this token now (`hostPlace`): its doors and the modules on its kehikko. */
  host(asked: DoorsAsked): Promise<HostPlace | null>
  /** The names of the doors the conversation was started with, when known. */
  doorsOf(token: string): string[] | null
  /** Where what the conversation was last told is kept. */
  toldFile(token: string): string
  /** The record changed under this project: what `/kehikot-here` calls after it files one. */
  told(projectPath: string, assigned?: { key: string; session: string }): void
  log(line: string): void
  /**
   * The project's tree of spaces (`spaces.tree`, `spaces:read`), for the line a start is told about sub-space-driven
   * work (`kehikot-agent-kit/serve/sub-spaces`): the space's sub-spaces by path. Absent or null: no line.
   */
  spacesTree?(projectPath: string): Promise<readonly SpaceNode[] | null>
  /** The session's own folder, which holds the skills it was given (skills.ts), while it runs. */
  kitOf?(token: string): string | null
  /** Run something a moment later: the filing is tried again while Vibe writes its record. Absent: not again. */
  later?(run: () => void, ms: number): void
  /** Keep the guards the host handed for a token's session (protocol 2.61.0), for its pre-tool hook (`guard`). Absent: not kept. */
  keepGuards?(token: string, guards: PlacedGuard[]): void
  /** The guards last kept for a token's session, for its guard hook when the host does not answer yet. */
  keptGuards?(token: string): { at: number; guards: PlacedGuard[] } | null
  /** The work queue the host names (`services.find`, protocol 2.81.0), for the note after a restart. Absent or null: none, and no queue is mentioned. */
  workQueue?(): Promise<WorkQueue | null>
  /** This process's start (`BOOT`), for the marker that says a session outlived a restart; a test passes its own. */
  boot?: string
}

export type ContextEvent = 'SessionStart' | 'PostToolUse'
const EVENTS: readonly ContextEvent[] = ['PostToolUse']

/** What a `post_tool` hook prints for Vibe to append to the tool's result. */
export interface HookAnswer {
  hook_specific_output: { additional_context: string }
}

/**
 * What a conversation was last told (the protocol's `NotesTold`: its place by key, the modules on it
 * and the installed ones absent from it), and the words themselves: the last full notes and what
 * was added at prompts since, which the page shows the person ("What this conversation was told").
 */
export interface Told extends NotesTold {
  said?: Said
}

/** The words a conversation was told: the last full notes, and each change told at a prompt after them. */
export interface Said {
  start: { at: number; text: string }
  changes: { at: number; text: string }[]
}

/** How many changes after the last full notes are kept to show. */
const SAID_CHANGES = 20

/** How often, and how far apart, a filing waits for Vibe's record of a prompt just sent. */
const FILE_TRIES = 10
const FILE_EVERY = 500

/**
 * This module, as the notes name it: it is not listed among the modules around its own session, and
 * its door is where "Research complete" is said. The words themselves are the protocol's
 * (`sessionNotes`), the same for every module that runs agent sessions.
 */
export const SELF = { module: ID, name: 'Vibe', door: 'kehikko-vibe' } as const

/**
 * What a session is told about "Research complete" (research.ts): how it says that a finished turn,
 * or a subagent's, was research. An explorer subagent, or one whose task reads as research, is
 * noticed anyway.
 */
export const RESEARCH_LINE = researchLine(SELF)

export function readTold(file: string): Told | null {
  try {
    const said = JSON.parse(readFileSync(file, 'utf8')) as { key?: unknown; version?: unknown; modules?: unknown; absent?: unknown; names?: unknown; said?: unknown; kehikkoSkills?: unknown; lines?: unknown; act?: unknown; versions?: unknown; host?: unknown; board?: unknown }
    const ids = (list: unknown): string[] | null => (Array.isArray(list) ? list.filter((one): one is string => typeof one === 'string') : null)
    const names = said.names && typeof said.names === 'object' && !Array.isArray(said.names) ? Object.fromEntries(Object.entries(said.names).filter((pair): pair is [string, string] => typeof pair[1] === 'string')) : undefined
    return {
      key: typeof said.key === 'string' ? said.key : null,
      /* A record kept before the notes had a version has none: the protocol reads that as the old wording, so the full new notes are said once. */
      ...(typeof said.version === 'number' && Number.isFinite(said.version) ? { version: said.version } : {}),
      modules: ids(said.modules),
      ...(said.absent !== undefined ? { absent: ids(said.absent) } : {}),
      ...(names ? { names } : {}),
      ...(marks(said.kehikkoSkills) ? { kehikkoSkills: marks(said.kehikkoSkills)! } : {}),
      /* What each module said to agents, and the versions told (protocol 2.50.0, 2.62.0): kept, or a reworded line or an update is never told. */
      ...(marks(said.lines) ? { lines: marks(said.lines)! } : {}),
      ...(typeof said.act === 'boolean' ? { act: said.act } : {}),
      ...(marks(said.versions) ? { versions: marks(said.versions)! } : {}),
      ...(typeof said.host === 'string' ? { host: said.host } : {}),
      /* What it was told of the notice board (protocol 2.114.0): kept, or the whole board is said again at every prompt. */
      ...(boardToldOf(said.board) ? { board: boardToldOf(said.board)! } : {}),
      ...(saidOf(said.said) ? { said: saidOf(said.said)! } : {}),
    }
  } catch {
    return null
  }
}

/** The kehikko's skills a conversation was told of, by name with each text's mark (protocol 2.53.0); null when none were kept. */
function marks(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return Object.fromEntries(Object.entries(raw).filter((pair): pair is [string, string] => typeof pair[1] === 'string').slice(0, 64))
}

/** What a conversation was told of the notice board (the protocol's `BoardTold`): each notice's `rev` by id, the overlaps, the notices it was warned of. Null when none was kept. */
export function boardToldOf(raw: unknown): BoardTold | null {
  const it = raw as { notices?: unknown; overlaps?: unknown; warned?: unknown } | null
  if (!it || typeof it !== 'object' || !it.notices || typeof it.notices !== 'object' || Array.isArray(it.notices)) return null
  return {
    notices: Object.fromEntries(Object.entries(it.notices).filter((pair): pair is [string, number] => Number.isInteger(pair[1]))),
    overlaps: Array.isArray(it.overlaps) ? it.overlaps.filter((one): one is string => typeof one === 'string') : [],
    warned: Array.isArray(it.warned) ? it.warned.filter((one): one is number => Number.isInteger(one) && one >= 1).slice(-NOTICE_LIMITS.WARNED) : [],
  }
}

const text = (one: unknown): { at: number; text: string } | null => {
  const it = one as { at?: unknown; text?: unknown } | null
  return it && typeof it.at === 'number' && typeof it.text === 'string' ? { at: it.at, text: it.text } : null
}

function saidOf(raw: unknown): Said | null {
  const it = raw as { start?: unknown; changes?: unknown } | null
  const start = it ? text(it.start) : null
  if (!start) return null
  return { start, changes: Array.isArray(it!.changes) ? it!.changes.flatMap((one) => text(one) ?? []).slice(-SAID_CHANGES) : [] }
}

/** What the conversation behind a token was last told, in words, to show the person; null when nothing is kept. */
export function toldWords(file: string): Said | null {
  return readTold(file)?.said ?? null
}

function writeTold(file: string, told: Told): void {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    chmodSync(dirname(file), 0o700)
    const temporary = `${file}.${process.pid}.tmp`
    writeFileSync(temporary, JSON.stringify(told), { mode: 0o600 })
    renameSync(temporary, file)
  } catch {
    /* Not kept: the next prompt says it again, which is the most that costs. */
  }
}

/** A place filed under a key, with the names the record and the place it was started at know it by. */
function named(key: string, places: Places, started: NamedPlace): NamedPlace | null {
  const read = placeAt(places, key)
  /* The kehikko it was started on, when the record has none beside the space's key yet. */
  const place = read && read.kehikko === null && placeKey(started) === key ? { ...read, kehikko: started.kehikko } : read
  if (!place) return null
  const entry = Object.hasOwn(places.places, key) ? places.places[key] : undefined
  const same = placeKey(started) === key
  return {
    ...place,
    ...(entry?.kehikko?.name || (same && started.kehikkoName) ? { kehikkoName: entry?.kehikko?.name || started.kehikkoName } : {}),
    ...(same && started.partNames ? { partNames: started.partNames } : {}),
  }
}

/**
 * File a conversation this module started under the place it was started at, when the record
 * files it nowhere and nobody said otherwise (see "The filing"). True when nothing is left to file:
 * filed now, or a sub-agent's thread whose conversation is filed already.
 */
export async function autoFile(projectPath: string, place: NamedPlace, said: string, token: string, needs: ContextNeeds): Promise<boolean> {
  const read = readPlaces(projectPath)
  if (!read.ok || leftAlone(read.value, said)) return false
  /* What it settles as: a sub-agent's thread (a hook run inside it) is the conversation that spawned it. */
  const session = await needs.program.settled(projectPath, said, 0)
  if (!session) return false
  /* A sub-agent's thread whose conversation is filed already, or kept out: nothing is left to file, nor to wait for. */
  if (session !== said && leftAlone(read.value, session)) return true
  /* One token, one conversation: a conversation cleared into a new one in the same process is filed without it. */
  const free = !byToken(read.value, token)
  const before = ownOfKey(read.value, placeKey(place))
  /* A task started with no place is listed where it opened and nothing more (Jalez/kehikko#827). */
  const written = born(projectPath, place, session, free ? token : null, needs.startedOf(token)?.placeless ? { placeless: true } : {})
  if (!written.ok) {
    needs.log(`vibe: ${session} could not be filed under the place it was started at — ${written.error}`)
    return false
  }
  needs.log(`vibe: ${session} filed under the place it was started at${before ? '' : ', as its kehikko’s own (it had none)'} — no /kehikot-here needed`)
  needs.told(projectPath, { key: placeKey(place), session })
  return true
}

/** A place as the notes say it: the folder, the space (or, from an older host, the epic and parts by id and name), the kehikko by key and name. */
function notesPlace(projectPath: string, place: NamedPlace): NotesPlace {
  const kehikko = place.kehikko ? ('key' in place.kehikko ? place.kehikko.key : String(place.kehikko.id)) : null
  return {
    project: projectPath,
    epic: place.epic,
    parts: place.parts.map((id, i) => ({ id, ...(place.partNames?.[i] ? { name: place.partNames[i] } : {}) })),
    kehikko: kehikko ? { key: kehikko, ...(place.kehikkoName ? { name: place.kehikkoName } : {}) } : null,
    ...(place.space?.length ? { space: place.space.map((step) => ({ ...step })) } : {}),
  }
}

/** Filed already, or kept out of filing by a person: never filed by itself. */
function leftAlone(places: Places, id: string): boolean {
  const entry = Object.hasOwn(places.sessions, id) ? places.sessions[id] : undefined
  return Boolean(homeOf(places, id) || entry?.ignored || entry?.detached || isPlaceless(places, id))
}

const ownOfKey = (places: Places, key: string): string | null => (Object.hasOwn(places.places, key) ? (places.places[key]?.own ?? places.places[key]?.current ?? null) : null)

/** File it now, or a moment later while Vibe writes its record of the prompt just sent. */
async function fileSoon(projectPath: string, place: NamedPlace, session: string, token: string, needs: ContextNeeds, left = FILE_TRIES): Promise<void> {
  if (await autoFile(projectPath, place, session, token, needs)) return
  const read = readPlaces(projectPath)
  const entry = read.ok && Object.hasOwn(read.value.sessions, session) ? read.value.sessions[session] : undefined
  if (left <= 1 || !needs.later || (read.ok && homeOf(read.value, session)) || entry?.ignored || entry?.detached) return
  needs.later(() => void fileSoon(projectPath, place, session, token, needs, left - 1).catch(() => {}), FILE_EVERY)
}

/** Where a conversation belongs now: the record's say, else where it was started (it is filed there once it is a conversation). Null place: nowhere. */
function whereNow(projectPath: string, started: Started, session: string | null): { place: NamedPlace | null; kehikko: string | null } {
  const read = readPlaces(projectPath)
  const places = read.ok ? read.value : null
  const home = places && session ? homeOf(places, session) : null
  const entry = places && session && Object.hasOwn(places.sessions, session) ? places.sessions[session] : undefined
  const place = home && places ? named(home, places, started.place) : entry?.detached || entry?.ignored ? null : started.place
  const kehikko = place?.kehikko && 'key' in place.kehikko ? place.kehikko.key : null
  return { place, kehikko }
}

/**
 * Where a conversation belongs now, and what the host says of that place: what both kinds of notes are
 * made of. `messages`: whether these notes are read, so that the host hands the unread messages and the
 * notice board, which count as said once handed.
 */
async function placed(projectPath: string, started: Started, session: string | null, token: string, needs: ContextNeeds, messages = true): Promise<{ input: Parameters<typeof sessionNotes>[0] } > {
  const { place, kehikko } = whereNow(projectPath, started, session)
  const key = place ? placeKey(place) : null
  const answer = place ? await needs.host({ projectPath, projectId: started.projectId, token, kehikko, messages, notices: messages }).catch(() => null) : null
  /* The guards of the modules placed there (protocol 2.61.0), for the pre-tool hook: kept fresh at every ask. */
  if (answer) needs.keepGuards?.(token, answer.guards ?? [])
  const hostDoor = answer?.doors.find((door) => door.module === 'kehikko')?.name ?? null
  /* What the session has loaded: the skills its folder holds, written once at its start (skills.ts). */
  const kit = needs.kitOf?.(token) ?? null
  return {
    input: {
      place: place ? notesPlace(projectPath, place) : null,
      /* A kehikko this record names only by its old row number was not asked about: its modules are read_canvas's to say. */
      modules: place?.kehikko && !kehikko ? null : (answer?.modules ?? null),
      absent: answer?.absent ?? null,
      hostDoor,
      self: SELF,
      connected: needs.doorsOf(token),
      key,
      /* Unread messages from other agent sessions, handed by the host and now delivered (protocol 2.41.0). */
      messages: answer?.messages ?? null,
      messagesMore: answer?.messagesMore ?? 0,
      /* Only a door that carries the token lists the message tools; one without is told so, and how to get them (protocol 2.66.0, Jalez/kehikko-claude#80). */
      messaging: answer?.messages ? { session, listed: doorCarriesPlace(needs.doorsOf(token), SELF) } : null,
      /* The person's standing permission to act on messages (protocol 2.43.0), this project's setting. */
      actOnMessages: readSettings(projectPath).actOnMessages,
      /* The skills the person wrote for this kehikko (protocol 2.53.0): written into the session's folder
         at its start; one added since, or hidden by a skill of the person's own by its name, is said
         with where to read it. A session with no folder loads none of them. */
      kehikkoSkills: place?.kehikko && !kehikko ? null : (answer?.kehikkoSkills ?? null),
      /* Kehikot's own changes for agents (protocol 2.62.0); each module's are on it in `modules`. Said once after an update. */
      host: answer?.host ?? null,
      /* The project's notice board (protocol 2.114.0): what other sessions and the person say is true there now, quoted, to read. Whole at a start, then each change once. */
      board: answer?.notices ?? null,
      holds: kit ? heldSkills(kitSkills(kit)) : null,
      ...(kit ? {} : { loadsKehikkoSkills: false }),
    },
  }
}

/** The whole of what a session is told at its start, with the skills it was given. */
function withSkills(text: string, token: string, needs: ContextNeeds): string {
  /* The skills it was given, each a `/name` (skills.ts): Vibe lists them in its own menu too. */
  const kit = needs.kitOf?.(token) ?? null
  const catalog = kit ? skillsText(kitSkills(kit)) : null
  return catalog ? `${text}\n\n${catalog}` : text
}

/**
 * What a session is told at its start, for its folder's `AGENTS.md`: the protocol's notes, whole,
 * and its skills. Kept as what the conversation was told when `record` (a new conversation, which
 * will read it); a resumed one keeps the instructions it was made with, so nothing is kept for it.
 * Null for a token this module did not give out.
 */
export async function startText(asked: { session: string | null; token: string | null; record: boolean }, needs: ContextNeeds): Promise<string | null> {
  const { session, token } = asked
  if (!token || !PLACE_TOKEN.test(token)) return null
  const started = needs.startedOf(token)
  if (!started) return null
  const root = projectRoot(started.projectPath)
  if (!root.ok) return null
  /* Messages and the notice board are handed (and counted as said) only for a new conversation, which reads this; a resumed one does not. */
  const { input } = await placed(root.value, started, session && needs.program.isId(session) ? session : null, token, needs, asked.record)
  const notes = sessionNotes(input, 'start', null)
  if (notes.text === null) return null
  const text = withSkills(notes.text, token, needs)
  /* A session started now has its tools: marked, so only a restart after this is told (restarted.ts). */
  restartedSince(bootFile(needs.toldFile(token)), needs.boot ?? BOOT)
  if (asked.record) writeTold(needs.toldFile(token), { ...notes.told, said: { start: { at: Date.now(), text }, changes: [] } })
  return text
}

/**
 * Answer one hook (`post_tool`): file the conversation where it was started if it belongs nowhere
 * yet, and say what changed since it was last told — or nothing (null). When something changed, the
 * session's `AGENTS.md` is written again with the whole of it, for a `/clear`.
 */
export async function context(asked: { event: string; session: string; token: string | null }, needs: ContextNeeds): Promise<HookAnswer | null> {
  const event = EVENTS.find((one) => one === asked.event)
  const { session, token } = asked
  if (!event || !needs.program.isId(session) || !token || !PLACE_TOKEN.test(token)) return null
  const started = needs.startedOf(token)
  if (!started) return null
  const root = projectRoot(started.projectPath)
  if (!root.ok) return null
  const projectPath = root.value
  /* A tool ran: the conversation exists, or is about to. */
  await fileSoon(projectPath, started.place, session, token, needs)
  const { input } = await placed(projectPath, started, session, token, needs)
  /* The words are the protocol's, the same for every agent module; this module only delivers them. */
  const file = needs.toldFile(token)
  const told = readTold(file)
  const notes = sessionNotes(input, 'prompt', told)
  /* A session that outlived a restart of this module (and so of its door, and likely Kehikot's) is told once, at the first hook call after it, that its tools may fail for a while and how to hand heavy work to the work queue from the shell, when one is provided (restarted.ts, workQueue.ts). Vibe has no hook at a prompt: this one is its first chance. */
  const restarted = restartedSince(bootFile(file), needs.boot ?? BOOT)
  const note = restarted ? restartNote((await needs.workQueue?.().catch(() => null)) ?? null, RECONNECT) : null
  if (notes.text === null) return note ? { hook_specific_output: { additional_context: note } } : null
  /* Sub-space-driven work (Jalez/kehikko#579): a start names the space's sub-spaces by path and where work that belongs to one goes, the same line in every agent module (`kehikot-agent-kit/serve/sub-spaces`). */
  const where = input.place ? spaceOf({ epic: input.place.epic, parts: input.place.parts.map((one) => one.id), space: input.place.space ?? null }) : null
  const subSpaces = where ? subSpacesNote((await needs.spacesTree?.(projectPath).catch(() => null)) ?? null, where, input.hostDoor ?? null) : null
  const withSubSpaces = (said: string): string => (subSpaces ? `${said}\n${subSpaces}` : said)
  const text = notes.kind === 'start' ? withSkills(withSubSpaces(notes.text), token, needs) : notes.text
  const at = Date.now()
  const said: Said = notes.kind === 'start' || !told?.said ? { start: { at, text }, changes: [] } : { start: told.said.start, changes: [...told.said.changes, { at, text }].slice(-SAID_CHANGES) }
  writeTold(file, { ...notes.told, said })
  /* For a /clear: the session made next reads its folder's AGENTS.md again. */
  /* Without the messages, and what its work met on the board: they were said once, at this prompt, and a /clear must not say them again. */
  const whole = sessionNotes({ ...input, messages: null, messagesMore: 0, board: input.board ? { ...input.board, met: [] } : null }, 'start', null).text
  if (whole !== null) writeNotes(needs.kitOf?.(token) ?? null, withSkills(withSubSpaces(whole), token, needs))
  return { hook_specific_output: { additional_context: note ? `${text}\n\n${note}` : text } }
}

/** The marker beside what a session was told that names the process that last told it (restarted.ts). */
const bootFile = (toldFile: string): string => join(dirname(toldFile), 'boot')

/**
 * How the person brings back MCP servers Vibe could not reach, said in the note after a restart. Vibe
 * opens a fresh connection to an HTTP MCP server for every call, keeps the tools it listed, and
 * retries an unreachable server by itself (3.1.1); `r` in its `/mcp` panel refreshes them at once.
 */
export const RECONNECT = 'Vibe reaches the tools again by itself once Kehikot is back; the person can refresh them at once by opening /mcp and pressing r.'

/* ------------------------------------------------------------------------ *
 * Guards and subagents (protocol 2.61.0)
 * ------------------------------------------------------------------------ */

/**
 * Tools the module treats on its own (Vibe's qualified names, docs "Hooks", `pre_tool`): the shell
 * tool, a command started in the background (which `bash` does not catch, and whose rewrite is not
 * handed off), and a subagent's start. Subagents inherit the session's hooks, so their calls are held too.
 */
export const GUARD_TOOLS = { shell: 'file_system.bash', background: 'process.start', spawn: 'agents.spawn' } as const

/** This CLI's name in the protocol's table of agent CLIs' tools. */
export const CLI = 'vibe'

/**
 * The `match` of the pre-tool hook, by qualified name: every Vibe tool the protocol's table says a guard
 * kind holds (`CLI_TOOLS.vibe`: the shell tool, a background start and the file tools, at protocol
 * 2.80.0), and a subagent's start. A tool the table gains later is hooked on the next protocol pin.
 */
export const GUARD_MATCH = `re:${[...Object.keys(CLI_TOOLS[CLI]), GUARD_TOOLS.spawn].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}`

/** What the answer reads of this computer: the home folder for `~/` patterns, and which kind of git checkout a file is in (`checkoutOf`). */
export interface EditFiles {
  home: string | null
  checkoutOf(path: string): 'main' | 'linked' | null
}

export const EDIT_FILES: EditFiles = {
  home: homedir(), // kehikot-storage: allow read-only: the home folder an edit guard's ~/ patterns name
  checkoutOf: (path) => checkoutOf(path),
}

/** How long the guards kept for a session are used before the host is asked again. */
export const GUARDS_FRESH_MS = 30_000

/**
 * What a Vibe `pre_tool` hook prints (docs "Hooks", `pre_tool`; harness `_foreign_hooks.py`
 * `_interpret_stdout`): `hook_specific_output.tool_input`, the FULL replacement of the tool's
 * arguments — what the approval prompt shows, what runs and what the model sees on its own call —
 * with `system_message` shown to the person; or `decision: deny` with `reason`, which becomes the
 * tool error the model reads.
 */
export type GuardAnswer =
  | { hook_specific_output: { tool_input: Record<string, unknown> }; system_message: string }
  | { decision: 'deny'; reason: string }

/** What the person is shown when a subagent's brief was given the notes. */
export const SPAWN_SAID = 'Kehikot told the subagent where it is and what the modules on this kehikko hold commands to.'

const toolOf = (input: unknown): { name: string; args: Record<string, unknown> } | null => {
  const said = input && typeof input === 'object' ? (input as { tool_name?: unknown; tool_input?: unknown }) : null
  if (!said || typeof said.tool_name !== 'string' || !said.tool_input || typeof said.tool_input !== 'object' || Array.isArray(said.tool_input)) return null
  return { name: said.tool_name, args: said.tool_input as Record<string, unknown> }
}

/**
 * THE ANSWER to one tool call, from Vibe's `pre_tool` input and the session's guards: pure but for what
 * `files` reads. Every call goes through the protocol's one check (`checkToolCall`, protocol 2.80.0),
 * which applies every guard kind the placed modules declare to whichever of Vibe's tools it holds
 * (`CLI_TOOLS.vibe`): a shell guard to `file_system.bash` and `process.start` (with a background
 * command's own `env`), an edit guard to the file `file_system.write_file`, `file_system.edit` or
 * `file_system.search_replace` writes (a relative path read against the hook's `cwd`).
 *
 * A rewrite gives the WHOLE input back with only `command` changed, and nothing about permission, so
 * the person's approval rules judge the command that will run. A deny refuses with the module's words
 * (`guardSays`). Null: run it as written — a tool no guard holds, no guard, or `direct` (KEHIKOT_DIRECT
 * in the session's environment, or in a background command's own `env`). A rewritten
 * `file_system.bash` command is handed off (`handedOff`); `process.start` already runs in the background.
 */
export function guardAnswer(input: unknown, guards: readonly PlacedGuard[], direct = false, token: string | null = null, files: EditFiles = EDIT_FILES): GuardAnswer | null {
  const tool = toolOf(input)
  if (!tool) return null
  const cwd = (input as { cwd?: unknown }).cwd
  const decision = checkToolCall({ cli: CLI, tool: tool.name, input: tool.args, cwd: typeof cwd === 'string' ? cwd : null }, guards, { home: files.home, checkoutOf: files.checkoutOf, env: direct ? { KEHIKOT_DIRECT: '1' } : {} })
  if (decision.action === 'pass') return null
  if (decision.action === 'deny') return { decision: 'deny', reason: guardSays(decision) }
  if (tool.name === GUARD_TOOLS.background) return { hook_specific_output: { tool_input: { ...tool.args, [decision.field]: decision.command } }, system_message: guardSays(decision) }
  return { hook_specific_output: { tool_input: { ...tool.args, [decision.field]: handedOff(decision.command, token) } }, system_message: `${guardSays(decision)} ${HANDED_OFF}` }
}

/**
 * The command a guard rewrote, as it runs here. Vibe's `file_system.bash` waits for its command to exit, up to its `timeout`, and a guard's command may wait its turn for
 * many minutes — a work queue's guarded run waits in line. So it is asked to hand the work off and return
 * at once (`KEHIKOT_DETACH=1`), and the module that took it tells this session when it ends, by the
 * session's place token (`KEHIKOT_PLACE`, as a session hands its token to every door it calls). A
 * command that heeds neither runs as before.
 */
export function handedOff(command: string, token: string | null): string {
  return `KEHIKOT_DETACH=1 ${token && PLACE_TOKEN.test(token) ? `KEHIKOT_PLACE=${token} ` : ''}${command}`
}

/** What the agent is told beside a handed-off command. */
export const HANDED_OFF = "Queued work returns at once with its run's id; you'll be notified here when it finishes."

/**
 * A subagent's brief with what a subagent is told (the protocol's `subagentNotes`) after it, as a
 * rewrite of `agents.spawn`: Vibe has no hook at a subagent's start, but its `pre_tool` hook may
 * replace the spawn's `message`, the child's whole task. The brief stays first, so the child's first
 * line (what research.ts reads) is what it was asked. Null: no notes, or not a spawn.
 */
export function spawnAnswer(input: unknown, notes: string | null): GuardAnswer | null {
  const tool = toolOf(input)
  if (!tool || tool.name !== GUARD_TOOLS.spawn || typeof tool.args.message !== 'string' || !tool.args.message.trim() || !notes) return null
  return { hook_specific_output: { tool_input: { ...tool.args, message: `${tool.args.message}\n\n${notes}` } }, system_message: SPAWN_SAID }
}

/**
 * What `context.sh` tells the agent after `guard.sh` let a tool call run unguarded because Kehikot did
 * not answer: the text, escaped to go inside a JSON string as it is (`kehikot/unguarded-says`, beside
 * the session's token), rewritten when the work queue the host names changes, so its words are that
 * queue's own. Without the file the script says only that the guards were not asked.
 */
export function unguardedHook(queue: WorkQueue | null): string {
  return JSON.stringify(unguardedSaid(queue, 'that tool call')).slice(1, -1)
}

/** A command that may post was checked and runs as written. The session's hook lets such a command run on nothing less: not on an empty answer, not on none. */
export const CLEAR = { clear: true } as const

export interface GuardNeeds extends Pick<ContextNeeds, 'program' | 'startedOf' | 'host' | 'kitOf'>, Partial<Pick<ContextNeeds, 'toldFile'>> {
  /** The guards kept for a token's session, and when; null when none are kept. */
  keptGuards(token: string): { at: number; guards: PlacedGuard[] } | null
  keepGuards(token: string, guards: PlacedGuard[]): void
  now?(): number
  /** Whether a command posts a text that names another project of the person's (the kit's `checkPosting`). */
  posting?(command: string, cwd: string | null, vars: PostingAsked['vars']): Promise<Posting>
}

/**
 * The session's pre-tool hook (`guard.sh` → `POST /api/guard`): what becomes of one shell command, the
 * session's own or a subagent's, under the guards of the modules placed on its kehikko — or, for a
 * subagent's start, its brief with the notes after it. `session` is the conversation the place is read
 * for (guard.sh sends a subagent's parent). The guards kept from the last ask of the host are used
 * while fresh (`GUARDS_FRESH_MS`), else the host is asked again, without messages. Any doubt — no
 * place, no host, a token this module did not give out — is null: the tool runs as asked.
 *
 * First, and whatever the guards and `direct` say: a command that posts (`gh`, `git push`) is held to the kit's
 * `checkPosting`. Refused when its text names another project of the person's or cannot be read; unknown while the
 * host does not answer.
 */
export async function guard(asked: { session: string; token: string | null; input: unknown; direct?: boolean; posting?: PostingAsked }, needs: GuardNeeds): Promise<GuardAnswer | typeof CLEAR | null | typeof UNKNOWN> {
  const { session, token } = asked
  if (!needs.program.isId(session) || !token || !PLACE_TOKEN.test(token)) return null
  const tool = toolOf(asked.input)
  if (!tool || (tool.name !== GUARD_TOOLS.spawn && !toolReading(CLI, tool.name))) return null
  const reading = toolReading(CLI, tool.name)
  const args = tool.args ?? {}
  const command = reading?.kind === 'shell' ? args[reading.command] : undefined
  if (typeof command === 'string') {
    const posting = await (needs.posting ?? ((text, folder, vars) => checkPosting(text, folder, postingPort(vars))))(command, folderOf(args, typeof (asked.input as { cwd?: unknown }).cwd === 'string' ? (asked.input as { cwd: string }).cwd : null), asked.posting?.vars)
    if (posting.action === 'refuse') return { decision: 'deny', reason: posting.why }
    if (posting.action === 'unknown') return UNKNOWN
  }
  const started = needs.startedOf(token)
  const root = started ? projectRoot(started.projectPath) : null
  const where = started && root?.ok ? { projectPath: root.value, ...whereNow(root.value, started, session) } : null
  /* `notices`: only for a subagent's notes, which say the board. A guard lookup says none, so it asks for none. */
  const ask = (notices: boolean) => (started && where?.place ? needs.host({ projectPath: where.projectPath, projectId: started.projectId, token, kehikko: where.kehikko, messages: false, ...(notices ? { notices } : {}) }).catch(() => null) : Promise.resolve(null))
  const now = needs.now?.() ?? Date.now()
  const kept = needs.keptGuards(token)

  if (tool.name === GUARD_TOOLS.spawn) {
    if (!where?.place) return null
    const answer = await ask(true)
    /* The host did not answer (Kehikot restarting) and nothing was kept: the subagent cannot be told what holds its commands yet. guard.sh asks again. */
    if (!answer && !kept) return UNKNOWN
    if (answer) needs.keepGuards(token, answer.guards ?? [])
    const guards = answer ? (answer.guards ?? null) : (kept?.guards ?? null)
    const unread = Boolean(where.place.kehikko && !where.kehikko)
    const kit = needs.kitOf?.(token) ?? null
    const notes = subagentNotes(
      {
        place: notesPlace(where.projectPath, where.place),
        modules: unread ? null : (answer?.modules ?? null),
        absent: answer?.absent ?? null,
        hostDoor: answer?.doors.find((door) => door.module === 'kehikko')?.name ?? null,
        self: SELF,
        holds: kit ? heldSkills(kitSkills(kit)) : null,
        kehikkoSkills: unread ? null : (answer?.kehikkoSkills ?? null),
        /* Kehikot's own changes for agents (protocol 2.62.0), told to a subagent as to its session. */
        host: answer?.host ?? null,
        /* The project's notice board (protocol 2.114.0): a subagent edits files too. Nothing is kept as told. */
        board: answer?.notices ?? null,
        ...(kit ? {} : { loadsKehikkoSkills: false }),
      },
      guards,
      /* What the session was last told: what changed since then is said to the subagent too (protocol 2.62.0). Nothing is written. */
      needs.toldFile ? readTold(needs.toldFile(token)) : null,
    )
    return spawnAnswer(asked.input, notes)
  }

  let guards = kept && now - kept.at < GUARDS_FRESH_MS ? kept.guards : null
  if (guards === null) {
    const answer = await ask(false)
    /* The session has a place, the host did not answer (Kehikot restarting) and nothing was kept: not known, so not "no guards". guard.sh asks again. */
    if (where?.place && !answer && !kept) return UNKNOWN
    /* No answer: the last guards heard stand, for a conversation that still belongs somewhere. */
    guards = answer ? (answer.guards ?? []) : where?.place ? (kept?.guards ?? []) : []
    needs.keepGuards(token, guards)
  }
  return guardAnswer(asked.input, guards, Boolean(asked.direct), token) ?? (asked.posting?.sure && typeof command === 'string' ? CLEAR : null)
}

/** What `guard` answers when the session's guards cannot be known now: `/api/guard` says 503, and the hook asks again while Kehikot restarts. */
export const UNKNOWN = 'unknown' as const
