import { rowPlace } from 'kehikot-agent-kit/record/activity'
import { UsageLimits } from 'kehikot-agent-kit/run/usage-limits'
import { OUTCOME_READS, limitWords } from './usage.ts'
import { sameProject, projectIdAt } from 'kehikot-agent-kit/record/live-files'
import { quoted, TELL_ENV, type UpgradeServer, tellCommand, noticeAsks, terminalLibraries, terminalServer, TERM, RESUME_SETTING } from 'kehikot-agent-kit/serve/session-server'
import { TitledRuns } from 'kehikot-agent-kit/run/session-runs'
import { CLOSED, opening as parseOpening, type Opening as Frame, type TaskFields, type Showing, type Follower as LiveFollower, type Metered as LiveMetered, type RunsOptions as LiveOptions, placedActivity, singlePlace, uncheckedLine as unchecked } from 'kehikot-agent-kit/run/opening'
import { sessionActivity } from 'kehikot-agent-kit/record/activity'
import { type ForegroundRun, openedTurn, foregroundLaunch } from 'kehikot-agent-kit/run/lifecycle'

import { change as changeAttachment } from './recordStorage.ts'
import { attachedIds } from 'kehikot-agent-kit/record/belong'

import { type AgentMessage, PREPARE_SAYS, restartOf, resumeLine, type DeliveryState, DECISION_EVENT, STALLED_EVENT, TURN_KINDS, turnEnd, turnReminder, type TurnKind, type TaskStep } from 'kehikot-module-protocol'
import { ChatCommands, inboxDecisions, decisionRows, decisionPriority } from './decisions.ts'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'

import { saidName } from './names.ts'

import type { PostingAsked } from 'kehikot-agent-kit/serve/posting'
import { inFolders } from 'kehikot-agent-kit/serve/folder'

import { type Notice } from 'kehikot-agent-kit/run/live'

import { hadTurn } from 'kehikot-agent-kit/record/restart'

import { checkFolder } from './runFolder.ts'
import { askHost, mintTicket, pasted, sameTicket } from 'kehikot-module-protocol/serve'

import { Gauges } from './gauges.ts'
import { contextOf, type Context } from './meter.ts'
import { placeKey } from './place.ts'
import { placeSpace } from './spaces.ts'
import { type CutOff, cutOffs, cutOffWords, lastPrompt, midTurn } from './cutoff.ts'
import { LABEL_CHARS, PROGRAM, TELLS, describe, folderOfRecord, headOf, home, learnSession, learnedSession, recordFile, type Active, type ActiveStatus, type HookGroup, type Program, type Running, type State } from './program.ts'
import { PLACE_TOKEN, recordedFolder, assign, attach, born, readsOnly, startedForSpace, byToken, follow, homeOf, isDetached, isPlaceless, placeAt, markSession, markSessions, note, projectRoot, readPlaces, readRefusedFolders, readSettings, recordedIds, sighted, tokenFor, type NamedPlace, type Places } from './record.ts'

import { GUARD_TIMEOUT, contextScriptIn, guardScriptIn, removeKit, sessionKit, sweepKits, writeHooks, writeNotes, writeUnguarded } from './skills.ts'
import { askedProviders, keptAt } from './workQueue.ts'
import { SPACE_RUN_YOURS, sessionEnv, sessionFlags } from './settings.ts'
import { extraFolders, refusedLine } from './folders.ts'
import { REPLY, StatusReader, type Report } from './status.ts'
import { configDirOf, doorEnv, freshToken, hostDoors, withOwnDoor, hostPlace } from './doorConfig.ts'
import { AGENT_ID, AGENT_TYPE, isResearch, subagentTask, type Found, type Told } from './research.ts'
import { CLEAR, type GuardNeeds, GUARD_MATCH, UNKNOWN, context, guard, startText, readTold, unguardedHook, type GuardAnswer, type HookAnswer, type Said } from './context.ts'

import { ID } from './manifest.ts'

import { readKeptGuards, writeKeptGuards } from './restarted.ts'

export { type Fenced, fenced, sayable } from 'kehikot-agent-kit/run/fence'
import { placeOf } from 'kehikot-agent-kit/run/place'

import { type Viewers } from 'kehikot-agent-kit/run/viewers'

export { placeName, readPlace, placeOf } from 'kehikot-agent-kit/run/place'
import { type Refusal } from 'kehikot-agent-kit/run/project'
export { type RecordedPlace, type Refusal, movedWord, runHome, type Elsewhere, elsewhereOf } from 'kehikot-agent-kit/run/project'
import { type ActivityRow, endOf } from 'kehikot-agent-kit/run/rows'
export { type ActivityRow, endOf, needsYou } from 'kehikot-agent-kit/run/rows'

export { type Pty, type Spawn, type Screen, type Viewer, type Connection, type Held } from 'kehikot-agent-kit/run/pty'

/** What git says of one folder's work (the protocol's `SessionFacts`). */

/**
 * The sessions that are running, and the socket a page watches one through.
 *
 * ## What is different from Terminal, and it is the point of this file
 *
 * In `kehikko-terminal` a shell lives exactly as long as its socket: the page
 * closes, the socket closes, the pty is killed. That is right for a shell and
 * wrong here. What runs in this pty is an agent that may be twenty minutes
 * into something, and a page reload — which the plumbing does by itself when
 * it finds the page older than its server, and Vite's client does on its own
 * — would end it mid-edit.
 *
 * So a session is owned by THIS PROCESS, not by a socket. A socket is a
 * viewer: it attaches, is sent the screen as it stands, then follows along,
 * and when it goes away nothing else happens. The screen it is sent comes
 * from a second emulator kept here, headless, fed every byte the pty
 * produces — the same arrangement a code editor uses to bring a terminal back
 * after its window reloads. A viewer that returns sees what it would have
 * seen had it never left.
 *
 * A session ends when the program in it exits, when a person ends it from the
 * list, or when this process stops. Never merely because nobody is looking:
 * an agent at work is left to finish.
 *
 * ## There is no limit, and nothing is ever refused for room
 *
 * A place has its session, and going to the place opens it — every time,
 * however many others are running. There used to be a bound here (six), and
 * at it every open was refused and the person was shown a list and asked to
 * end something. Nobody had asked for that, and it locked a person out of
 * their own work: the app does not make a person do its housekeeping. So
 * there is no count anywhere in this file, and no open is refused because of
 * what else is running.
 *
 * What keeps the number of processes down is quiet, and is not a person's
 * business. Two things are ended without anybody choosing, and neither loses
 * anything:
 *
 *  - what was never a session — opened by looking at a place, never typed
 *    into, never recorded — a moment after nobody is looking
 *    (`UNTOUCHED_GRACE`);
 *  - a session nobody is looking at that has been done with its turn for a
 *    long time (`QUIET_REST`). It is a process put away, not a conversation:
 *    a session is resumable by id, and the next visit to its place starts
 *    the program again on the same one, without a question and without a
 *    message.
 *
 * Never one somebody has on screen, never one that is working, and never one
 * that is waiting for an answer.
 *
 * ## Told, not read
 *
 * Whether a session is working, waiting for the person or done with its turn
 * is something the program SAYS (`reports` in program.ts): at each of those
 * moments it runs `tell.sh`, which posts one word to this process over
 * loopback. Nothing here reads a screen to guess at it.
 *
 * What stands behind that word:
 *
 *  - **A secret per run**, minted here when the pty is started and handed to
 *    it in the environment — never on a command line, never in a file. A
 *    report is taken only when it names a running session AND carries that
 *    session's own secret. Everything the program starts inherits the
 *    environment, so the agent in the pty and whatever a project's own hooks
 *    run can read it: the most either can do with it is misstate the state of
 *    the one session they are already inside. It cannot speak for another
 *    session, and it opens no other door — it is not the page's ticket.
 *  - **Only an event's name is heard.** A name this program does not use is
 *    dropped. Nothing a report carries is stored, shown or logged, so a
 *    report cannot put a sentence in front of a person.
 *  - **A report cannot ask for anything.** The most a false one does is move
 *    a dot, send one notice about its own session, or keep its own process
 *    from being put away. Notices are rationed (`NOTICES_AT_ONCE`), so it cannot
 *    fill a panel either.
 *
 * Two things the program does not report are covered from this side, and
 * both are in `program.ts` at length: a person typing into a session that
 * was waiting for them has answered it, and a session called working that
 * has printed nothing for minutes is not (`STALE_WORK`).
 *
 * A program too old to report, or one whose reports never arrive, has no
 * state. Everything else is as it was, including the rule that used to be
 * the only one: put away after a long silence.
 *
 * When this process stops, what stops with it is the pty of each run, and the
 * Vibe process in it: a session's hooks and doors are per-run settings, and
 * Vibe runs a session with per-run settings in its own process rather than on
 * its shared background server (see `fresh` in program.ts). The next open of
 * the place resumes it by id. What a restart cut off mid-turn is looked for
 * when a project is first named (`recover`).
 *
 * ## A conversation that is already open somewhere else
 *
 * A session this process started is found in `runs`, and a second viewer is
 * put on it. One it did NOT start — open in another terminal, an editor, the
 * Vibe app — is asked about before every resume (`active` in program.ts:
 * which process holds the conversation's lock file). Open elsewhere, nothing
 * is started and the page asks; only a person's "open it here anyway" resumes
 * it, and Vibe itself then says the conversation is busy. When the program cannot be asked, it is resumed
 * as before, and that is SAID. Nothing here stops, signals or takes over a
 * process this module did not start.
 *
 * ## The fence
 *
 * Unchanged from Terminal, whose `shell.ts` argues it at length: loopback
 * bind, `Origin` and `Host` checked on the upgrade, and the ticket this
 * process printed into its own page carried in the socket's first frame, with
 * nothing started until that frame has been read. It keeps other pages out.
 * It does not keep out a program already running as this user, which could
 * run `vibe` itself without asking.
 *
 * What a socket can ask for is narrower than there: not a shell, but this one
 * program, in a folder that exists, on a session id this module minted or the
 * program already holds for that folder — and, once, the vendor's installer
 * when the program is missing. No argument arrives over the wire.
 */

export const TICKET = mintTicket()

/** What the program is told it is running in. */

/** How much of what scrolled past a returning viewer is given back. */

/**
 * How long a session nobody is looking at is left before its process is put
 * away — once it is done.
 *
 * Each running session is an agent holding a few hundred megabytes, and a
 * session keeps running when a person looks elsewhere, so one would
 * accumulate for every place ever worked in. The ones worth keeping are the
 * ones in the middle of something, and which those are is no longer guessed
 * at: the program says (see "Told, not read", and `rest` for the rule). A
 * session that has FINISHED its turn, and has been left alone for this long
 * since, is put away. One that is working, or waiting for an answer, never
 * is.
 *
 * Half an hour, so that a person who stepped away from a place mid-thought
 * comes back to the same process: to the line they had typed and not sent.
 *
 * ## When the program says nothing: silence, as before
 *
 * A copy too old to report, and a session whose reports do not arrive, are
 * judged the way every session used to be — by how long the program has
 * printed nothing:
 *
 *  - Waiting at its prompt, Vibe prints NOTHING. Measured on 2.1.296:
 *    started in a pty, brought to its prompt, nothing typed, and every byte
 *    it printed in twenty minutes timed. There were 1133 of them, and the
 *    last came eleven seconds after it started.
 *  - Working, it draws a spinner and a running clock for as long as a turn
 *    or a tool lasts: several writes a second (the numbers are at
 *    `STALE_WORK`, below).
 *
 * There the time is counted from the last byte the program printed, the last
 * thing a person typed, or the moment the last person looked away —
 * whichever is latest. It is the weaker rule and it is known to be: a
 * question left on screen is as silent as a prompt, and under this rule is
 * put away with it. That is what being told is for.
 *
 * What is put away is the process. The conversation is the program's record,
 * and the next visit to the place resumes it by id (`open`, below).
 * `KEHIKOT_VIBE_QUIET_MS` moves it; it is not a limit anybody can run into.
 */
export const QUIET_REST = Math.max(1_000, Math.trunc(Number(process.env.KEHIKOT_VIBE_QUIET_MS) || 30 * 60_000))
/** The script a session's program runs to report (see "Told, not read"). */
const TELL = join(import.meta.dirname, 'tell.sh')
/** The environment a report is made from. Read by `tell.sh` and by nothing else. */
export { TELL_ENV }

/** A word in single quotes for `/bin/sh`, whatever is in it. Used for one thing: this module's own path. */
export { quoted } from 'kehikot-agent-kit/serve/session-server'

/** The line the program is to run for one event. The event is a name out of `program.ts`, never anything heard. */
export const tellLine = tellCommand(TELL)

/** What Compact and Clear type at the prompt: Vibe's own slash commands, exactly as a person types them (docs: "Commands and shortcuts"). */
export { COMMANDS, type Command, TYPING_QUIET_MS } from 'kehikot-agent-kit/run/live'
/** How long after a command's text its Enter is typed: a slash-command menu settles on what was typed first. */
/** How often sessions are looked at for the reminder after a stall (`remindStalls`), in ms. */

const ENTER_AFTER = 250
/** How recently a conversation was used for a message to resume it when it is asleep: older unread messages are never unread (`MESSAGES_UNREAD_MS`). */

/** How long a session resumed for a message is given to come to its prompt before what came is typed. */

/**
 * How long a task's start waits for Vibe to take the brief. Two minutes, over the minute and 20 s its two
 * steps had: a computer full of builds takes Vibe and its back end long to boot, and a start called failed
 * too early is started again while the first one works. Still bounded, for somebody is to be told that
 * Vibe asks something, and far under the hour the host keeps a task for its report.
 */
export const TASK_SETTLE_MS = 120_000
/**
 * How long after a line is sent a report of the prompt from BEFORE it still counts, when nothing has
 * been reported since. Vibe 3.0.4 reports only a change (`take_program_report` keeps the last one),
 * and works out its state from what is on its own screen (`program_state`: a turn generating, a
 * queued message, a shell command) after every draw — so a line that starts a turn is reported as
 * `working` at once, and a line that does not (`/help`, an empty Enter) is reported as nothing at
 * all. Silence this long after a line means it is still at its prompt.
 */
const TAKEN_AFTER = 5_000

/**
 * The one sentence this module ever sends a conversation, and only one that a restart cut off
 * mid-turn (see `recover`): once per interruption, behind the person's setting "Resume
 * conversations cut off by a restart", which is on unless they turned it off.
 */
export const RESUME_LINE = resumeLine()
/** The setting's words, as the page draws them. */
export { RESUME_SETTING }
/** How much of the end of a transcript is read for it. */

/** How long after an Inbox line's `since` a conversation's going to work is still the program's own answer: the agent kit's. */
export { ENGAGED_GRACE } from 'kehikot-agent-kit/run/watch'

/**
 * Why a socket was closed, as a number the page can act on. The sentence
 * beside it is for a person; the number is what decides what is drawn.
 */
export { CLOSED }

/* ------------------------------------------------------------------------ *
 * The fence, as pure functions (see kehikko-terminal/shell.ts for the essays)
 * ------------------------------------------------------------------------ */

/** The first frame a page sends, before anything is started. */
export type Opening = Frame<TaskFields<'brief'>>

export function opening(raw: unknown, ticket: string = TICKET): Opening | string {
  return parseOpening(raw, ticket, PROGRAM)
}

/* ------------------------------------------------------------------------ *
 * The runs
 * ------------------------------------------------------------------------ */

export interface Run extends ForegroundRun<State, Told, Found, Active, ActiveStatus> {
  switchEpoch?: number
  /** Kehikot started it for a space (`startTask`): the record keeps it once the conversation is recorded (`task`). */
  task?: true
}

/** The id in `<projectPath>/.kehikot/project.json`, read with the protocol's `readProjectFile`, or null. Never throws. */
export { projectIdAt } from 'kehikot-agent-kit/record/live-files'

/** Whether a run belongs to the project at `root` (the kit's `sameProject`, which says how): the project's id and whether its folder is there, read off this disk. */
export { sameProject } from 'kehikot-agent-kit/record/live-files'

/**
 * The line put on a terminal's first row when a session was resumed without
 * the program having been asked whether it was already running. Dim, one
 * line, and only ever for a copy that cannot be asked.
 */
export function uncheckedLine(name: string, why: 'too-old' | 'failed'): string {
  return unchecked(name, why, 'Vibe’s leases could not be read')
}

/**
 * Something worth telling a person who is not looking: a session of theirs
 * came to need them, or finished.
 *
 * It is raised here and said by a page, because only a page can speak to a
 * host (the wire is `postMessage`), and it carries no sentence: the page
 * writes one from these fields. What a person wrote — the session's label,
 * the names of the place — is theirs; nothing in it came from a report.
 */
export type { Notice } from 'kehikot-agent-kit/run/live'

/** One session's state, as a feed says it: the agent kit's. */
export type { Stated } from 'kehikot-agent-kit/run/watch'

/**
 * One session as the host's activity list says it (protocol 1.5.0, `activity.set`): the
 * server knows every running session's state, label and place, so it is the one that
 * writes the list, and a page only passes it on. The shape is the protocol's `ActivityItem`.
 */
/**
 * The keys this process gave conversations it placed but does not run (its adopt command, protocol
 * 2.96.0), by key: the project they are in. How `tell_finished` with a `placeToken` (protocol 2.99.0)
 * finds an adopted conversation's record without being told the project. The records are read too.
 */
export const placeEntryFor = singlePlace<Places>(homeOf, attachedIds)

/** A key given to a conversation placed here (here.ts). */

/**
 * The COMPLETE list of the sessions whose state is known, most urgent first: needs you,
 * working, then finished by recency. A session with no state said is not in it. More than
 * 64 are cut from the end (the finished, oldest first). The label is clipped here, since
 * the protocol refuses a long one; a place with more than 16 parts leaves them out and
 * keeps the epic and the kehikko.
 */
const { placedKeys, rememberPlaced, activityRows, currentActivity, recordRows, tellAdopted, tellVouched, tellUnheard } = placedActivity(sessionActivity<Run, Places, CutOff>, {
  PLACE_TOKEN, readPlaces, byToken, tokenFor, homeOf,
  module: ID, sameProject, saidName, endOf, placeEntryFor, placeAt, placeSpace,
  decisionRows, decisionPriority, cutOffWords,
})
export { rememberPlaced, activityRows, recordRows }

/** A turn's end that needs the person, as a notice says it: the event's words, then its own. */
export { noticeAsks } from 'kehikot-agent-kit/serve/session-server'

/** Whether a conversation has had a turn: heard working or finishing, or recorded by the program, which it is from its first prompt on (the kit's `record/restart`). */
export { hadTurn } from 'kehikot-agent-kit/record/restart'

/** Only the sole attached session can represent a place in the Inbox. */

/** The last `most` bytes of a file, as text. Empty for anything that cannot be read. */

/**
 * A background session that belongs to one of a project's places and that no run here is a view
 * of: the agent kit's (`Unviewed`, run/watch), in the shape the Claude module shares. Vibe runs
 * none: `active` never lists a `background` kind, so this list stays empty.
 */
export type { Unviewed } from 'kehikot-agent-kit/run/watch'

/** One page's place, as it said it (see `Runs.show`). */
export type { Showing } from 'kehikot-agent-kit/run/opening'

/** Something following along: every change of state, and — when it asked for them — notices. */
export interface Follower extends LiveFollower<Context> {}

/** A session's context, as it is said to a page: the session, and its context or null for none known. */
export interface Metered extends LiveMetered<Context> {}

/** What the feed's `sessions` event says: the project whose record changed, and — from `/kehikot-here` — where which conversation was connected. */
export type { SessionsChanged } from 'kehikot-agent-kit/run/opening'

export interface RunsOptions extends LiveOptions<Program, GuardNeeds['posting']> {
  subagentTask?(agent: string): Promise<string | null>
}

export class Runs extends TitledRuns<Run, Places, Context, GuardAnswer | typeof CLEAR, Extract<Opening, { what: 'session' }>> {
  protected readonly titleLimit = LABEL_CHARS
  protected readonly services = { module: ID, token: PLACE_TOKEN, readPlaces, readSettings,
    tokens: { root: projectRoot, placeKey, placeAt, homeOf, byToken, exists: existsSync, readTold },
    files: { headOf, recordRows: (places: Places, projectPath: string, now: number, titles: ReadonlyMap<string, string>) => {
        /* Out of usage before a restart of this module: once a project, then each turn's end says it. */
        if (!this.outcomesRead.has(projectPath)) {
          this.outcomesRead.add(projectPath)
          for (const [id, entry] of Object.entries(places.sessions)) if (!entry.ignored && placeEntryFor(places, id)) void this.readOutcome(projectPath, id)
        }

      return recordRows(places, projectPath, now, titles)
    }, mark: markSession, markAll: markSessions, entryOf: placeEntryFor, idsOf: recordedIds, transcript: recordFile, stat: (file: string) => stat(file), cutOffs, lastPrompt, midTurn },
    readKeptGuards, writeKeptGuards, placedKeys, byToken, markSession, tellAdopted, tellVouched, tellUnheard, currentActivity,
    isDetached, homeOf, assign, attach, subagents: true,  seen: (one: import('kehikot-agent-kit/run/watch').Unviewed) => [one.turned], skipSwitched: true, skipSwitchedDigest: true, freshToken, changeAttachment, learnedSession, isPlaceless, placeEntryFor, removeKit, follow, placeKey, projectRoot, learnSession }
  readonly durable = false as const
  protected readonly program: Program
  /** Who has a run on screen, the pages following along, and what a person's keys and looks do (the kit's `Viewers`, over `viewersPort`). */
  protected readonly viewed: Viewers<Run, Places, Follower, Notice, Showing>
  /** Every session's transcript, read as it grows, for its context (meter.ts). */
  /** The conversations out of usage, and until when (usage.ts, the kit's `UsageLimits`). Vibe's own record keeps it. */
  private readonly limits = new UsageLimits({
    now: () => this.now(),
    changed: () => this.changed(),
    place: (projectPath, id) => {
      const read = readPlaces(projectPath)
      return read.ok ? rowPlace(placeEntryFor(read.value, id)) : undefined
    },
    says: limitWords,
  })
  /** The projects whose conversations' records were read for a limit met before this process (`rows` in `watchPort`). */
  private readonly outcomesRead = new Set<string>()
  /** Whether a conversation's newest turn met its usage limit, as Vibe's record says (usage.ts). An older one read again changes nothing. */
  private async readOutcome(projectPath: string, id: string): Promise<void> {
    const file = await recordFile(projectPath, id)
    const said = file ? (await describe(file))?.meta?.outcome : null
    if (said && said.at <= this.now()) this.limits[said.out ? 'met' : 'clear'](projectPath, id, said.at, null)
  }

  /** A turn ended: its outcome is read now and again shortly, as Vibe may save it a moment after it says so. */
  private async turnOver(run: Run): Promise<void> {
    for (const wait of OUTCOME_READS) {
      if (wait) await new Promise<void>((done) => void setTimeout(done, wait).unref?.())
      if (!run.settled) await this.settle(run).catch(() => {})
      if (run.switchedTo) return
      if (run.settled) await this.readOutcome(run.projectPath, run.settled)
    }
  }


  override activity(project: string | null = null) {
    return this.limits.list(super.activity(project), project ?? undefined)
  }
  override endAll() {
    this.limits.end()
    super.endAll()
  }
  private readonly gauges = new Gauges()
  constructor(protected readonly options: RunsOptions) {
    super(options, { prefix: 'vibe', name: 'Vibe', quiet: QUIET_REST, saidName, noticeAsks })
    /* Every conversation is asked of its program in the folder it ran in (the kit's `inFolders`), the project for one with none. */
    this.program = inFolders(options.program ?? PROGRAM, (projectPath, id) => this.folderFor(projectPath, id))
    this.viewed = this.followSessions({ sameProject, root: projectRoot, sight: sighted, took: hadTurn })
    const listing = this.listing(this.program, hostDoors, withOwnDoor, path => extraFolders(readSettings(path).folders, path))
    this.initialize({
      ...this.guardRecord(),
      /* Beside what the session was told, in its folder: none while no folder is known for it. */
      guardsFile: (token, _to, kit) => this.guardsFileOf(token, kit),
      guarded: (session, token, input, direct, posting) =>
        guard(
          { session, token, input, direct, posting },
          this.fileGuardOptions(this.program, asked => (this.options.place ?? hostPlace)(asked), this.options.posting),
        ),
      guardsWhat: 'command',
    }, listing, options,
      [options.services, () => keptAt(join(configDirOf(options.configBase), 'work-queue.json')), unguardedHook, writeUnguarded])
  }

  /* ---------------------------------------------------------------- *
   * The context meter, and Compact and Clear
   * ---------------------------------------------------------------- */

  /**
   * Where a run's process is, as the program's list of processes said it when it was asked at `at`.
   * Vibe's leases say nothing of what a process is doing (`status` is always null in program.ts):
   * then what its terminal reported (`reported`) stands. Vibe has no command that lists its
   * processes with a status (3.0.4's commands are `mcp`, `config` and `update`).
   */
  protected placed(run: Run, listed: Active | null, at: number): void {
    if (!listed?.status) return
    const before = this.readiness(run)
    run.status = listed.status
    run.statusAt = at
    if (run.status === 'idle') run.idleAt = Math.max(run.idleAt, at)
    if (this.readiness(run) !== before) void this.meter(run)
  }

  /** A session's context, from its transcript (read as it grows) and its own status line. Null when neither says anything. */
  async contextOf(projectPath: string, session: string): Promise<Context | null> {
    if (!this.program.isId(session)) return null
    const file = await recordFile(projectPath, session)
    return contextOf(await this.gauges.read(file))
  }

  /**
   * Where a run stands, for Compact and Clear (`readiness`) and for a message typed into it
   * (protocol 2.48.0, `DeliveryState`): idle at its prompt, busy with a turn (or a line just sent),
   * asking the person, with text the person typed and has not sent, or not known — with the
   * sentence Compact and Clear say for each.
   */
  standing(run: Run): { state: DeliveryState; why: string } {
    if (run.what !== 'session' || run.ended) return { state: 'unknown', why: 'The session is not running.' }
    if (!run.settled) return { state: 'unknown', why: 'Nothing has been said in this conversation yet.' }
    if (run.prompt.chars > 0) return { state: 'typing', why: 'Something is typed at Vibe’s prompt and not sent. Send it or clear it first.' }
    if (run.status === null) return { state: 'unknown', why: 'It is not known yet whether Vibe is waiting at its prompt.' }
    if (run.status === 'waiting') return { state: 'asks', why: 'Vibe is waiting for an answer on screen.' }
    if (run.status === 'shell') return { state: 'unknown', why: 'A shell command is running in it.' }
    if (run.status !== 'idle') return { state: 'busy', why: 'Vibe is working. Compact and Clear wait until it is back at its prompt.' }
    /* At its prompt since the last line: said after it, or nothing said for a while after it. */
    if (run.statusAt <= run.prompt.sentAt && this.now() - run.prompt.sentAt < TAKEN_AFTER) return { state: 'busy', why: 'Vibe has not been seen at its prompt since a line was sent to it.' }
    /* Not what it prints: an idle program redraws when its terminal gains or loses the keyboard (measured), so printing says nothing here. */
    return { state: 'idle', why: '' }
  }

  /**
   * Type messages (`typedMessages`: Kehikot's frame around each sender's words) into a session's
   * prompt as one bracketed paste and send it, through the pty the person's keys go to, exactly as
   * Compact and Clear are typed. Only at its prompt. Never while it works: Vibe would
   * keep each line and run every one as a turn of its own after the turn, when the session had long read
   * what it says (Jalez/kehikko#1066). A working session hears its messages during the turn (`post_tool`),
   * and what it was not told is typed together once it is back at its prompt. Never into a question on
   * screen or text the person has not sent. False when it cannot be now, and the loop tries again later.
   */
  deliver(key: string, text: string, messages: readonly AgentMessage[] = []): boolean {
    const run = this.runOf(key)
    if (run && !this.canDeliver(run)) return false
    if (!run || run.rested) return false
    if (this.deliveryState(run) !== 'idle' || !text.trim()) return false
    this.typeInto(run, text)
    const session = run.settled
    if (session && messages.some(one => one.answerItem)) this.resolve(run.projectPath, session, entry => inboxDecisions(entry, session, messages, this.now()))
    this.log(`vibe: a message came for ${run.settled ?? run.id}, idle at its prompt; typed into it`)
    return true
  }

  /** Text typed at a run's prompt as one bracketed paste, then Enter a moment later: a message (`deliver`). */
  private typeInto(run: Run, text: string): void {
    const now = this.now()
    run.prompt = { chars: 0, sentAt: now + ENTER_AFTER }
    run.stirredAt = now
    run.reminder.typed(now)
    this.typeAtPrompt(run, pasted(text))
  }

  /** The sessions running now, oldest first. */
  sessions(): Run[] {
    return [...this.runs.values()].filter((run) => run.what === 'session' && !run.switchedTo).sort((a, b) => a.startedAt - b.startedAt)
  }

  /** A conversation a host just filed under another place (`bring`, hostServices.ts): the run holding it takes it at once (the kit's `holding`). */
  holding(session: string, place: NamedPlace | null): boolean {
    if (this.find(session)?.switchedTo) return false
    return this.tokens.holding(session, place)
  }

  switchedToken(token: string): boolean {
    for (const run of this.runs.values()) if (!run.ended && run.token === token && run.switchedTo) return true
    return false
  }

  /** The conversation a run this process holds is on, by the run's own id (`/kehikot-here`); null for none. */
  conversationOfRun(id: string): string | null {
    const run = this.runs.get(id)
    return run && run.what === 'session' && !run.ended && !run.switchedTo ? run.settled : null
  }

  /**
   * A session's own hook asking what it is to be told (`POST /api/context`, see context.ts): what
   * changed since it was last told — and the conversation filed under the place it was started at
   * when it belongs nowhere yet. A run here whose process is on another conversation now (`/clear`,
   * `/resume` typed in it) follows it first.
   */
  async context(event: string, session: string, token: string | null): Promise<HookAnswer | null> {
    if (event === 'PostToolUse') this.called(token, 'post')
    const run = token && PLACE_TOKEN.test(token) ? [...this.runs.values()].find((one) => one.what === 'session' && !one.ended && one.token === token) : undefined
    if (run && this.program.isId(session)) {
      if (!run.settled) {
        learnSession(run.id, session)
        await this.settle(run).catch(() => {})
      } else if (session !== (run.switchedTo ?? run.settled)) await this.moveTo(run, session).catch(() => {})
    }
    if (run?.switchedTo) return null
    const epoch = run?.switchEpoch
    const current = () => !run || (!run.ended && !run.switchedTo && run.switchEpoch === epoch && run.token === token)
    const result = await context({ event, session, token }, this.contextNeeds(undefined, undefined, current))
    return current() ? result : null
  }

  /** What context.ts needs of this process; `kit` names a session's folder before its run is held. */
  contextNeeds(kit?: string, doorNames?: string[], current = () => true): Parameters<typeof context>[1] {
    return {
      program: this.program,
      startedOf: (one) => this.startedOf(one),
      current,
      host: async (asked) => {
        if (!current()) return null
        const answer = await (this.options.place ?? hostPlace)(asked)
        if (!current()) return null
        if (answer?.messages) this.received(asked.token, answer.messages)
        return answer
      },
      doorsOf: (one) => doorNames ?? this.doorNamesOf(one),
      toldFile: (one) => (kit ? join(kit, 'kehikot', 'told.json') : this.toldFileOf(one)),
      kitOf: (one) => kit ?? this.kitOf(one),
      told: (projectPath, assigned) => this.told(projectPath, assigned),
      log: this.log,
      later: (run, ms) => setTimeout(run, ms).unref?.(),
      keepGuards: (one, guards) => this.keepGuards(one, guards, kit),
      keptGuards: (one) => this.keptGuards(one, kit),
      workQueue: () => this.workQueue.fresh(),
      spacesTree: (project) => askHost('spaces.tree', {}, { module: ID, project }).then((asked) => (asked.ok ? asked.data.tree : null)),
    }
  }

  /** Where a token's guards are kept on disk: beside what its conversation was told, in its folder. Null while no folder is known for it. */
  private guardsFileOf(token: string, kit?: string): string | null {
    const dir = kit ?? (PLACE_TOKEN.test(token) ? this.kitOf(token) : null)
    return dir ? join(dir, 'kehikot', 'guards.json') : null
  }

  /**
   * A session's own shell hook (`POST /api/guard`, see `guard.sh` and `guard` in context.ts): what
   * becomes of one command under the guards of the modules placed on its kehikko (the kit's `guard`).
   * Null: run it as written — and so on any error.
   */
  async guard(session: string, token: string | null, input: unknown, direct: boolean, posting?: PostingAsked): Promise<GuardAnswer | typeof CLEAR | null | typeof UNKNOWN> {
    // guard.sh sends the parent id for subagents. A cached rewrite still carries
    // the original place token, so check both before and after the async guard.
    const run = token && [...this.runs.values()].find(one => !one.ended && one.token === token)
    const epoch = run ? run.switchEpoch : undefined
    const stale = () => run && (run.ended || run.token !== token || run.switchedTo || run.switchEpoch !== epoch || (run.settled && session !== run.settled))
    const refused = { decision: 'deny' as const, reason: 'Return to the original conversation before using its guarded tools.' }
    if (stale()) return refused
    const said = await this.guards.guard(session, token, input, direct, posting)
    if (stale()) return refused
    /* Asked before a guarded tool runs. A refused one is over already; `UNKNOWN` is asked again. */
    if (said !== UNKNOWN) this.called(token, said && 'decision' in said && said.decision === 'deny' ? 'post' : 'pre')
    return said
  }

  /** Where what the conversation behind a token was last told is kept: beside its kit while it runs. */
  toldFileOf(token: string): string {
    return join(this.kitOf(token) ?? join(this.options.configBase ?? tmpdir(), 'kehikot-vibe-told'), 'kehikot', 'told.json')
  }

  /** What the conversation behind a token was last told (context.ts), in words; null when nothing is kept (the kit's `toldOf`). */
  toldOf(token: string): Said | null {
    if (this.switchedToken(token)) return null
    return this.tokens.toldOf(token)
  }

  /** What a conversation of this project was last told, for the page's "What this conversation was told" (the kit's `toldFor`). */
  toldFor(projectPath: string | null, session: string): Said | null {
    if (this.find(session)?.switchedTo) return null
    return this.tokens.toldFor(projectPath, session)
  }

  /** This program keeps the id of a continued chat (headOf is identity).
   * A real-to-real change is a terminal switch, not proof of lineage. Only
   * topOf can establish a parent and hand its record over through follow. */
  protected async moveTo(run: Run, said: string, _running?: Running): Promise<void> {
    if (run.ended || !this.program.isId(said)) return
    const before = run.settled
    if (before) {
      if (said === before && !run.switchedTo) return
      // Suspend delivery before resolving the id. Keep the original viewer and lookup keys.
      run.switchEpoch = (run.switchEpoch ?? 0) + 1
      this.commands.reset(run)
      run.switchedTo = said
      const resolved = said === before ? before : await this.program.settled(run.projectPath, said, 0)
      if (run.ended || run.switchedTo !== said) return
      if (resolved === before) delete run.switchedTo
      else {
        run.told = null
        run.turnEnd = null
      }
      this.changed()
      return
    }
    const now = await this.program.settled(run.projectPath, said, 0)
    if (!now || run.ended || run.settled) return
    learnSession(run.id, now)
    await this.settle(run)
  }

  protected async launchSession(projectPath: string, id: string, reservedToken: string | undefined, asked: Extract<Opening, { what: 'session' }>): Promise<Run | Refusal> {
    // Vibe reports its permanent id after launch. Only follow the exact alias we learned.
    const learned = asked.session && learnedSession(asked.session)
    const launch = await foregroundLaunch(projectPath, id, learned ? { ...asked, session: learned } : asked, {
      ...this.launchOptions(asked.prepare), runs: this, program: this.program, checkFolder, readsOnly,
      missingMode: "it has no --disabled-tools",
    })
    if ('code' in launch) return launch
    const { file, settled, where, copyOf, unchecked, able, prepare } = launch
    /* Asked to report only when this copy runs per-run hooks and there is somewhere to report to.
       Otherwise the session has no state, and everything else is as it was. */
    const { port, tells, secret, projectId } = this.reporting(able, () => randomBytes(24).toString('hex'), projectPath, asked.projectId)
    const { token, doors, present, everywhere, kehikkoSkills } = await this.launchDoors(
      able.configures, projectPath, projectId, settled, reservedToken, asked.place, undefined,
      { tokenFor, freshToken, hostPlace, hostDoors, withOwnDoor, options: this.options, separateSkills: true, },
    )
    /* Its folder, given with `--add-dir`: the skills the person wrote for the kehikko and those of every module on it, its hooks, its
       context hook and its notes, for this one process, removed with it (skills.ts). Only for a copy
       that takes `--add-dir`. */
    const kit = able.plugins ? await sessionKit(doors, { base: this.options.configBase, fetch: this.options.fetch, log: this.log, token, present, everywhere, kehikkoSkills, projectPath, unguarded: unguardedHook(await this.workQueue.fresh()) }).catch((error: unknown) => {
      this.log(`vibe: the session's folder could not be written — ${error instanceof Error ? error.message : String(error)}`)
      return null
    }) : null
    const hooks: HookGroup[] = tells && kit
      ? TELLS.map((one) => ({ event: one.event, ...(one.matcher ? { matcher: one.matcher } : {}), commands: [{ command: tellLine(one.says), timeout: 5 }] }))
      : []
    if (kit && token) hooks.push({ event: 'post_tool', matcher: '*', commands: [{ command: `/bin/sh ${quoted(contextScriptIn(kit.dir))} PostToolUse`, timeout: 10 }] })
    /* Every shell command, the session's own and its subagents', held to the guards of the modules placed on its
       kehikko, and each subagent's brief given its notes (protocol 2.61.0; see guard.sh). */
    if (kit && token) hooks.push({ event: 'pre_tool', matcher: GUARD_MATCH, commands: [{ command: `/bin/sh ${quoted(guardScriptIn(kit.dir))} PreToolUse`, timeout: GUARD_TIMEOUT }] })
    if (kit) {
      writeHooks(kit.dir, this.program.hooksFile(hooks))
      /* What it is told at its start (context.ts): in the folder's AGENTS.md, read by Vibe into a new
         session's instructions. Kept as told only for a new conversation: a resumed one keeps the
         instructions it was made with, and is told what changed at its next tool call. */
      const notes = token ? await startText({ session: settled, token, record: !settled }, this.contextNeeds(kit.dir, doors.length ? doors.map((door) => door.name) : undefined)).catch(() => null) : null
      if (notes) writeNotes(kit.dir, notes)
    }
    /* The one sentence this module sends a conversation, once, to one a restart cut off mid-turn
       (`recover`), when the person's setting says so. */
    const settings = readSettings(projectPath)
    const line = openedTurn(projectPath, settled, readPlaces, markSession, () => this.now(),
      () => settings.resumeCutOff ? resumeLine(restartOf()) : undefined)
    /* A conversation Kehikot started for a space runs with the person's policy for those, at every start and resume; never
       one the person opened, and never one that only reads (its disabled tools win). */
    const task = asked.task === true || startedForSpace(projectPath, settled)
    const permits = task && !prepare ? this.spaceRunFlags(settings.spaceRunMode, able) : []
    /* The folders beside the project the person gave this project's sessions (folders.ts), and why any on its list are not given. */
    const folders = extraFolders(settings.folders, projectPath)
    const refused = readRefusedFolders(projectPath)
    const args = [
      ...(settled ? this.program.resume(settled, undefined, line) : this.program.fresh(id, undefined, asked.brief)),
      /* The session's own folder: its skills, hooks and notes (skills.ts). */
      ...(kit ? ['--add-dir', kit.dir] : []),
      /* The project's own choice of agent (or a space run's policy), and the folders beside the project the person gave its sessions (settings.ts): never auto-approve. */
      ...sessionFlags(settings, folders, permits),
      /* Protocol 2.126.0: held to reading, whatever agent the project chose. */
      ...(prepare && this.program.readOnly ? this.program.readOnly() : []),
    ]
    const terminal = await this.lifecycle.spawnSession(file, args, asked, {
      cwd: where.cwd, projectPath, name: this.program.name,
      environment: () => ({
        ...this.program.environment(),
        /* Git kept in the folder it runs in (`serve/folder`): nothing for one in the project. */
        ...where.env,
        /* The doors (`VIBE_MCP_SERVERS`) and the model (`VIBE_ACTIVE_MODEL`): Vibe's own per-process
           layer over the person's config, which is never written. */
        ...(able.configures ? doorEnv(doors, this.program.environment()) : {}),
        ...sessionEnv(settings),
        TERM,
        /* The secret travels here and nowhere else: not in `args`, which any process on the
           machine can list, and not in a file. */
        ...(secret ? { [TELL_ENV.port]: String(port), [TELL_ENV.secret]: secret, [TELL_ENV.session]: id } : {}),
      }),
      rollback: () => {
        removeKit(kit?.dir ?? null)
      },
    })
    if ('code' in terminal) return terminal
    const run: Run = {
      ...this.localSession(terminal, {
        id, settled, projectPath, projectId, where, place: asked.place,
        secret, copyOf, unchecked, token, doors, folders, refused, plugin: kit?.dir ?? null,
      }),
      ...(!settled && asked.brief ? { briefed: true as const } : {}),
      ...(prepare ? { prepare: true as const } : {}),
      ...(task ? { task: true as const } : {}),
      ...(asked.placeless ? { placeless: true as const } : {}),
    }
    return this.announce(run, asked.place, {
      refusedLine, uncheckedLine: why => uncheckedLine(this.program.name, why),
      file, tells, skills: kit?.skills.length, line,
    })
  }

  protected follow(run: Run): void {
    const status = run.what === 'session' ? new StatusReader() : null
    this.lifecycle.follow(run, chunk => {
      /* What the program says it is doing (status.ts): this pty is the terminal that answers. */
      if (status) {
        const said = status.feed(chunk)
        if (said.asked && !run.ended) {
          try {
            run.pty.write(REPLY)
          } catch {
            /* Gone. */
          }
        }
        for (const report of said.reports) this.reported(run, report)
      }
    })
  }

  /** Ask the program whether this session exists yet, and what it is called; record what it says. */
  async settle(run: Run): Promise<void> {
    if (run.what !== 'session' || run.switchedTo) return
    if (!run.settled) {
      run.settled = await this.program.settled(run.projectPath, run.id, run.startedAt)
      if (!run.settled) return
      if (run.prepare) this.readOnlyIds.add(run.settled)
      for (const viewer of run.viewers) viewer.say({ exists: true, session: run.settled })
    }
    run.asked += 1
    if (run.title) this.titles.entitle(run.settled, run.title)
    delete run.title
    const id = run.settled
    const known = (await this.program.sessions(run.projectPath, [id])).find((one) => one.id === id)
    if (run.switchedTo || run.settled !== id) return
    const record = readPlaces(run.projectPath)
    const label = this.titled(run.settled, known, record.ok && Object.hasOwn(record.value.sessions, run.settled) ? record.value.sessions[run.settled] : undefined)
    if (run.place) {
      /* Started here: it belongs here from its first moment, with its token. */
      if (this.taskIds.has(run.id)) this.taskIds.add(run.settled)
      /* A task started with no place, now or before a restart, is only listed where it opens (Jalez/kehikko#827). */
      const placeless = run.placeless || (record.ok && isPlaceless(record.value, run.settled))
      const written = born(run.projectPath, run.place, run.settled, run.token, { handle: run.id, label, lastActive: known?.lastActive, ...(run.step ? { step: run.step } : {}), ...(run.prepare ? { prepare: true } : {}), ...(run.task ? { task: true } : {}), ...(placeless ? { placeless: true } : {}), title: this.titles.get(run.settled), folder: run.folder ?? null })
      this.recordedStart(run, written)
    } else {
      note(run.projectPath, run.settled, { label, lastActive: known?.lastActive })
    }
    /* Asked before the record held it. */
    this.finishRecord(run, label)
  }

  /**
   * The program in a session reported something (see "Told, not read").
   *
   * `session` is the id the pty was started on and `secret` what the report
   * carried. False for anything that is not a running session's own report;
   * the caller answers every such thing the same way, so that what is running
   * cannot be learned by asking.
   */
  heard(session: string, secret: string | null, event: string, thread: string | null = null, agent: { id: string; type: string | null } | null = null): boolean {
    const run = this.runs.get(session)
    if (!run || run.what !== 'session' || run.ended || !run.secret || !sameTicket(secret, run.secret)) return false
    if (run.token && event === 'Stop') this.calls.turnOver(run.token)
    /* A subagent's turn ended (research.ts): nothing about the session's own state, and its session
       is the subagent's, never the conversation's. */
    if (event === 'SubagentStop') {
      if (agent && AGENT_ID.test(agent.id)) void this.finishResearch(this.options.subagentTask ?? subagentTask, isResearch, run, agent.id, agent.type && AGENT_TYPE.test(agent.type) ? agent.type : null)
      return true
    }
    if (event !== 'Tool' && event !== 'Stop') return true
    if (run.settled && thread && this.program.isId(thread) && thread !== (run.switchedTo ?? run.settled)) {
      void this.moveTo(run, thread).catch(() => {})
    }
    if (run.switchedTo) return true
    /* The main agent's turn ended (`post_agent`): how, by THE RULE (protocol 2.55.0) — what its agent
       declared, or else a stall. Vibe's hooks say nothing of background work or scheduled wake-ups,
       and it has no hook at a refusal (program.ts, `TELLS`): `waking` is null, nothing is refused. */
    if (event === 'Stop') {
      const told = run.told && (TURN_KINDS as readonly string[]).includes(run.told.event) ? { kind: run.told.event as TurnKind, label: run.told.label, choices: run.told.choices } : null
      run.turnEnd = turnEnd({ told, waking: null, folder: run.cwd || run.projectPath })
      if (run.turnEnd.event === DECISION_EVENT) this.questions.askDecision(run, run.turnEnd)
      run.told = null
      run.reminder.ended(this.now(), run.turnEnd.event === STALLED_EVENT)
      this.recordTurn(run, run.turnEnd)
      void this.turnOver(run)
      this.changed()
    }
    /* Which conversation the hook was in: a new one's id, which Vibe chose (`learnSession`), or
       another one in the same process (`/clear`, `/resume` typed in it). */
    if (thread && this.program.isId(thread)) {
      if (!run.settled) {
        learnSession(run.id, thread)
        void this.settle(run).catch(() => {})
      }
    }
    return true
  }

  /**
   * The program in a session reported its state on its terminal (status.ts). `working` begins a turn
   * (what the last turn was tagged with is over), `blocked` waits for the person (an approval or a
   * question), `done` and `error` end a turn. `idle` is a turn that was interrupted, or the person
   * looking at a finished one: finished once the session has had a turn, and nothing before.
   */
  reported(run: Run, report: Report): void {
    if (run.what !== 'session' || run.ended) return
    /* Where it is, for Compact, Clear and the message waker (`readiness`): every report, the first `idle` too. */
    if (report.state !== 'working' && report.state !== 'blocked' && hadTurn(run)) void this.turnOver(run)
    const before = this.readiness(run)
    run.status = report.state === 'working' ? 'busy' : report.state === 'blocked' ? 'waiting' : 'idle'
    run.statusAt = this.now()
    if (run.status === 'idle') run.idleAt = Math.max(run.idleAt, run.statusAt)
    if (this.readiness(run) !== before) void this.meter(run)
    if (report.state === 'working' && run.state !== 'working' && run.state !== 'needs-you') {
      /* A new turn: what the last one was about to be tagged with is over. */
      this.promptBegan(run)
    }
    if (report.state === 'idle') {
      if (run.state === 'working' || run.state === 'needs-you') this.become(run, 'finished')
      return
    }
    const state = this.program.signal(report.state)
    if (state) this.become(run, state)
  }

  /**
   * Whether an Inbox line asking the person to look at a conversation — it needs them, its turn or
   * its background work was cut off, or it was resumed after a restart — is one they have been in
   * since (`engagedAfter`): then it is withdrawn here, whichever process runs the conversation; the
   * host never closes it on its own. Going to work counts where the record is kept (`readCutOffs`).
   */
  protected outlived(row: ActivityRow): boolean {
    if (row.event === DECISION_EVENT) return false
    const session = row.id.startsWith('cut-off:') ? row.id.slice(8) : row.id.startsWith('resumed:') ? row.id.slice(8) : row.state === 'attention' && !row.id.includes(':') ? row.id : null
    return session !== null && this.engagedAfter(row.project, session, row.since, false, false)
  }

  private readonly commands = new ChatCommands()

  type(run: Run, data: string): void {
    const session = run.settled
    const command = session && !run.switchedTo && !run.ended && !run.holding && run.status === 'idle' && run.state !== 'needs-you'
      ? this.commands.input(run, session, data) : null
    this.viewed.type(run, data)
    if (session && command) this.questions.command(run.projectPath, session, command)
  }

  /**
   * Run the vendor's installer, in a pty the person is watching.
   *
   * Reached only from a press in the page — there is no other caller, and
   * nothing at server start, in the MCP door or in a project can get here. It
   * is refused outright while a usable copy is installed, so the socket is
   * not a way to run the installer again at will. The command is said on the
   * first line, exactly as it is run, before any of its output.
   */
  protected readonly lifecycle = this.localTerminal(home,
    () => this.program.installEnvironment(this.program.environment()),
    initial => ({ ...initial, reminder: turnReminder() }),
  )

  /**
   * A NEW conversation for one of Kehikot's own tasks (protocol 2.88.0, `agent.tasks`): started the
   * way a place starts one (`start`, as an open with no session and nobody looking), filed under
   * `place` by itself once Vibe records it (`settle` → `born`), and fed `brief` as its first prompt.
   * Vibe takes no session id at start, so the id answered is the one it records the conversation under
   * when that is known, else the id this module opened it under (which `find` and the page know it by
   * while it runs).
   *
   * The brief is the first prompt on the command line (`briefArg`), which Vibe holds through whatever it
   * asks first — whether to trust the folder, an API key — and sends once when it is ready. Nothing is
   * typed: `idle` does not say Vibe is at an empty prompt, only that no turn, approval or question of its
   * tool is up (README, "A task's first prompt"), and the Enter after a brief would answer the trust gate
   * with "Trust folder". It has the brief when Vibe reports a turn or a conversation of it is recorded
   * (`hadTurn`). One that has not within the wait is a failure, in words, and goes on running for the
   * person; one that ends first takes the brief with it.
   */
  /**
   * The folder a conversation runs in when it is not its project (the kit's `inFolders`): its live run's, else the one
   * its record kept at birth (`folder`), else null — the project, as for every conversation recorded before.
   */
  folderFor(projectPath: string, id: string): string | null {
    for (const run of this.runs.values()) {
      if (run.what === 'session' && (run.settled === id || run.id === id) && run.folder) return run.folder
    }
    return recordedFolder(projectPath, id)
  }

  /**
   * The flags a conversation started for a space is run with: the person's "Permission mode for runs that spaces start"
   * (`spaceRunMode`), when this copy lists that policy. One it does not list is said in the log, and the run gets the
   * person's own choice for every session rather than not running.
   */
  private spaceRunFlags(mode: string, able: { policies?: string[] }): string[] {
    if (mode === SPACE_RUN_YOURS || !this.program.permits) return []
    const flags = this.program.permits(mode, able)
    if (!flags.length) this.log(`vibe: this ${this.program.name} does not list the approval policy "${mode}" for --approval-policy, so a run for a space starts as your own settings say`)
    return flags
  }

  async startTask(projectPath: string, place: NamedPlace, brief: string, wait = TASK_SETTLE_MS, given?: string, title = '', step?: TaskStep, prepare = false, folder?: string | null, placeless = false): Promise<{ ok: true; session: string } | { ok: false; why: string }> {
    const root = projectRoot(projectPath)
    if (!root.ok) return { ok: false, why: root.error }
    this.know(root.value)
    /* The id `start` already answered (protocol 2.99.0): the run is found by it from the start. */
    const id = given ?? this.program.newId()
    /* One that only reads is told so first (protocol 2.126.0); its disabled tools are what hold it. */
    const said = prepare ? `${PREPARE_SAYS.brief}\n\n${brief}` : brief
    const run = await this.start(root.value, id, { what: 'session', projectPath: root.value, projectId: projectIdAt(root.value), place, session: null, unwatched: true, cols: 120, rows: 40, brief: said, task: true, ...(prepare ? { prepare: true as const } : {}), ...(placeless ? { placeless: true as const } : {}), ...(folder ? { folder } : {}) })
    if ('code' in run) return { ok: false, why: run.why }
    run.title = title
    if (step) run.step = step
    this.taskIds.add(id)
    while (this.taskIds.size > 512) this.taskIds.delete(this.taskIds.values().next().value!)
    this.log(`vibe: a task was started in ${root.value} (${id}) with its brief as its first prompt`)
    const until = this.now() + wait
    for (;;) {
      const ended = run.ended
      await this.settle(run).catch(() => {})
      if (hadTurn(run)) return { ok: true, session: run.settled ?? run.id }
      if (ended) return { ok: false, why: `${this.program.name} ended before it took the task. Start the task again.` }
      if (this.now() >= until) break
      await new Promise((done) => setTimeout(done, 100))
    }
    this.log(`vibe: ${id} has not said within ${Math.round(wait / 1000)} s that it took its task`)
    return { ok: false, why: `${this.program.name} has not said that it took the task. It may be asking you something first, such as whether to trust this folder: open the conversation and answer it, and the task is then given, once. If it is working there already, it has it. If it ends first, start the task again.` }
  }

  /**
   * Where a conversation can be shown on its own (`/app?session=…`, the `agent.tasks` view): the
   * project and place of a run this process holds, else of its record — the folder Vibe recorded it
   * in, when that project's record of this module names it. Null when neither is known.
   */
  async standaloneOf(id: string, projectPath: string | null = null): Promise<{ projectPath: string; projectId: string | null; place: NamedPlace; session: string } | null> {
    const run = this.find(id)
    if (run?.switchedTo) return null
    if (run && !run.ended) return { projectPath: run.projectPath, projectId: run.projectId, place: run.at ?? run.place ?? { epic: null, parts: [], kehikko: null }, session: run.settled ?? run.id }
    if (!this.program.isId(id)) return null
    /* Protocol 2.121.0: ANY conversation this module keeps, by its own id. The project the host's greeting names is
       read first: its record may name a conversation whose folder Vibe no longer says. */
    const greeted = projectPath ? projectRoot(projectPath) : null
    const folder = greeted?.ok && this.recordNames(greeted.value, id) ? greeted.value : await folderOfRecord(id)
    const root = folder ? projectRoot(folder) : null
    if (!root?.ok) return null
    const read = readPlaces(root.value)
    if (!read.ok || !Object.hasOwn(read.value.sessions, id)) return null
    const home = homeOf(read.value, id)
    const place = home && Object.hasOwn(read.value.places, home) ? placeOf(read.value.places[home]!) : { epic: null, parts: [], kehikko: null }
    return { projectPath: root.value, projectId: projectIdAt(root.value), place, session: id }
  }

  /** Whether a project's record of this module names a conversation. */
  private recordNames(root: string, id: string): boolean {
    const read = readPlaces(root)
    return read.ok && Object.hasOwn(read.value.sessions, id)
  }

}

/* ------------------------------------------------------------------------ *
 * The one set of runs this process has, and the socket in front of it
 * ------------------------------------------------------------------------ */

/**
 * This process's runs, found again by whoever asks.
 *
 * On `globalThis` rather than at module scope, because Vite restarts its dev
 * server IN PROCESS when the config or anything it imports changes, and the
 * restarted server imports this file afresh. A registry at module scope would
 * be a second, empty one, with the first one's sessions still running and
 * nothing left that could find or end them.
 */
/**
 * The projects this module keeps its folder in, asked of the host at start and on a slow clock
 * (`projects.mine`, protocol 2.76.0), each taken in as if a page framed in it had asked (`know`).
 * Without it, after a restart, the asleep conversations of a project nobody has opened since are not
 * listed for delivery, so a message to one waits until the person opens that project. A host too
 * old to answer, or one that does not grant `agents:message`, is asked no more: a project is then
 * known when it is opened, as before.
 */
export const { keptProjects, deliveryOf, theRuns, headless, serveSessions, sessionSockets } = terminalServer<Run, Opening, Runs>(ID, opening, projectRoot, {
  Runs, askedProviders, sweepKits,
  load: () => import('./pty.ts'),
  libraries: terminalLibraries(() => import('@xterm/headless'), () => import('@xterm/addon-serialize')),
})

/** The least a server has to be for this to attach to it (Vite's may be HTTP/2, which is not `http.Server`). */
export interface Upgradable extends UpgradeServer<IncomingMessage, Duplex, Buffer> {}

/** The path the socket answers on. */
export { SOCKET } from 'kehikot-agent-kit/serve/session-server'
