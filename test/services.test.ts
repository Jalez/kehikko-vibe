import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SERVICES, candidatesIn, conversationsBringResult, conversationsFindResult } from 'kehikot-module-protocol'

import { Runs, headless, type Pty } from '../live.ts'
import { answer, listing, type Listing } from '../doors.ts'
import { decide } from '../src/view/places.ts'
import { MANIFEST } from '../manifest.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, briefArg, learnSession, type Program, type Recorded } from '../program.ts'
import { assign, attach, homeOf, isDetached, readPlaces } from '../record.ts'
import { BRING_PATH, FIND_PATH, START_PATH, bringConversation, findConversations, serviceDoor, type ServiceNeeds } from '../services.ts'
import { soloSession } from '../src/app.tsx'
import { writeRollout } from './transcripts.ts'

/**
 * The services Kehikot itself calls (protocol 2.88.0, services.ts): `find` from Vibe's records in a
 * scratch VIBE_HOME (test/setup.ts), `bring` as a compare-and-set on the project's record, `start`
 * through a stand-in pty, and every route refused to anything the host does not vouch for.
 */

const made: string[] = []
const project = () => {
  const one = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-vibe-services-')))
  made.push(one)
  return one
}
afterAll(() => {
  for (const one of made) rmSync(one, { recursive: true, force: true })
})

const A = 'a1111111-1111-4111-8111-111111111111'
const B = 'b2222222-2222-4222-8222-222222222222'
const C = 'c3333333-3333-4333-8333-333333333333'
const D = 'd4444444-4444-4444-8444-444444444444'
const typed = (text: string) => JSON.stringify({ timestamp: '2026-11-01T10:00:00.000Z', type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text }] } } })

const WRITING = { epic: 'thesis', parts: ['methods'], kehikko: 'k1a2b3c4' }
const REVIEW = { epic: 'thesis', parts: [], kehikko: 'r9z8y7x6' }
const named = (place: { epic: string | null; parts: string[]; kehikko: string | null }) => ({ epic: place.epic, parts: place.parts, kehikko: place.kehikko ? { key: place.kehikko } : null })

const record = (dir: string) => {
  const got = readPlaces(dir)
  if (!got.ok) throw new Error(got.error)
  return got.value
}

/** Needs over the real program (its records in the scratch VIBE_HOME) and no run held. */
const needs = (more: Partial<ServiceNeeds['runs']> = {}): ServiceNeeds => ({
  program: PROGRAM,
  runs: { find: () => null, holding: () => false, sessionOf: (asked) => asked, running: async () => ({ known: true, active: [] }), told: () => {}, startTask: async () => ({ ok: false, why: 'not here' }), stopTask: () => ({ outcome: 'gone', why: '' }), ...more },
  vouch: async () => ({ ok: true }),
})

describe('the manifest', () => {
  test('provides both services, each descriptor as the protocol reads it', () => {
    const services = MANIFEST.services as Record<string, unknown>
    expect(SERVICES['conversations.finder'].schema.safeParse(services['conversations.finder']).success).toBe(true)
    expect(SERVICES['agent.tasks'].schema.safeParse(services['agent.tasks']).success).toBe(true)
    expect(services['conversations.finder']).toMatchObject({ find: FIND_PATH, bring: BRING_PATH })
    expect(services['agent.tasks']).toMatchObject({ start: START_PATH, view: '/app?session={session}' })
  })
})

describe('find', () => {
  test('mentioned before folder, newest first; another folder and a subagent are not listed; where each is filed', async () => {
    const dir = project()
    const other = project()
    writeRollout(A, dir, [typed('Fix the review comments on !4721 please')], '2026-11-01T10:00:00.000Z')
    writeRollout(B, dir, [typed('Tidy the README')], '2026-11-02T10:00:00.000Z')
    writeRollout(C, other, [typed('Fix !4721 elsewhere')], '2026-11-03T10:00:00.000Z')
    writeRollout(D, dir, [typed('a subagent on !4721')], '2026-11-03T10:00:00.000Z', { parent_session_id: A })
    assign(dir, named(WRITING), B)
    const said = await findConversations({ project: dir, refs: ['!4721', 'group/repo!4721'], branch: 'feat/x' }, needs())
    expect(said.status).toBe(200)
    const body = conversationsFindResult.parse(said.body)
    expect(body.conversations.map((one) => one.session)).toEqual([A, B])
    expect(body.conversations[0]).toMatchObject({ match: 'mentioned', reason: 'mentioned !4721', folder: dir, place: null, running: false })
    expect(body.conversations[1]).toMatchObject({ match: 'folder', reason: 'worked in this repository', place: WRITING })
    /* Titles and reasons only: the label every list shows, and nothing else of the conversation. */
    expect(Object.keys(said.body as { conversations: object[] }).length).toBe(1)
    expect(Object.keys((said.body as { conversations: object[] }).conversations[0]!).sort()).toEqual(['folder', 'lastActive', 'match', 'place', 'reason', 'running', 'session', 'title'])
    expect(candidatesIn(body).map((one) => one.session)).toEqual([A, B])
  })

  test('a branch or the URL in its title is a mention, and a longer ref is not this one', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Carry on with feat/x-more')])
    writeRollout(B, dir, [typed('Work on feat/x until it passes')])
    writeRollout(C, dir, [typed('Look at !47210')])
    const body = conversationsFindResult.parse((await findConversations({ project: dir, refs: ['!4721'], branch: 'feat/x' }, needs())).body)
    const by = new Map(body.conversations.map((one) => [one.session, one]))
    expect(by.get(B)).toMatchObject({ match: 'mentioned', reason: 'mentioned branch feat/x' })
    expect(by.get(A)!.match).toBe('folder')
    expect(by.get(C)!.match).toBe('folder')
  })

  test('never a created, pushed or branch match: nothing this module reads shows one', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('gh pr create for !4721 on feat/x')])
    const body = conversationsFindResult.parse((await findConversations({ project: dir, refs: ['!4721'], branch: 'feat/x' }, needs())).body)
    expect(body.conversations.every((one) => one.match === 'mentioned' || one.match === 'folder')).toBe(true)
  })

  test('a find that is not one is a 400', async () => {
    expect((await findConversations({ project: '/nowhere', refs: [] }, needs())).status).toBe(400)
  })
})

describe('bring', () => {
  test('an unplaced conversation is filed under `to`, and taken back with to: null, from: that place', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Fix !4721')])
    const told: string[] = []
    const n = needs({ told: (project) => void told.push(project) })
    const brought = await bringConversation({ project: dir, session: A, to: WRITING, from: null }, n)
    expect(conversationsBringResult.parse(brought.body)).toMatchObject({ outcome: 'brought', place: WRITING, resumed: false })
    expect(homeOf(record(dir), A)).toBe(placeKey(named(WRITING)))
    expect(record(dir).sessions[A]!.token).toBeTruthy()
    expect(told).toEqual([dir])

    const undone = await bringConversation({ project: dir, session: A, to: null, from: WRITING }, n)
    expect(conversationsBringResult.parse(undone.body)).toMatchObject({ outcome: 'brought', place: null })
    expect(homeOf(record(dir), A)).toBeNull()
    expect(isDetached(record(dir), A)).toBe(true)
  })

  test('re-filed from one place to another, the old place lets it go (#817)', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Fix !4721')])
    assign(dir, named(REVIEW), A)
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: REVIEW }, needs())
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'brought' })
    expect(record(dir).places[placeKey(named(REVIEW))]?.sessions).toEqual([])
    expect(record(dir).places[placeKey(named(REVIEW))]?.own).toBeUndefined()
    expect(homeOf(record(dir), A)).toBe(placeKey(named(WRITING)))
  })

  test('one filed under another place is never moved: elsewhere, with where it is', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Fix !4721')])
    assign(dir, named(REVIEW), A)
    const before = JSON.stringify(record(dir))
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: null }, needs())
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'elsewhere', place: REVIEW })
    expect(JSON.stringify(record(dir))).toBe(before)
    /* An undo after somebody moved it since takes nothing back. */
    const undo = await bringConversation({ project: dir, session: A, to: null, from: WRITING }, needs())
    expect(conversationsBringResult.parse(undo.body)).toMatchObject({ outcome: 'elsewhere', place: REVIEW })
    expect(homeOf(record(dir), A)).toBe(placeKey(named(REVIEW)))
  })

  test('a move made while Vibe is asked is not overwritten', async () => {
    const dir = project()
    const racing: Program['sessions'] = async () => {
      assign(dir, named(REVIEW), A)
      return [{ id: A, label: '', firstPrompt: '', lastPrompt: '', prs: [], next: [], lastActive: 1 }]
    }
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: null }, { ...needs(), program: { ...PROGRAM, sessions: racing } })
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'elsewhere', place: REVIEW })
    expect(homeOf(record(dir), A)).toBe(placeKey(named(REVIEW)))
  })

  test('the handle `start` answered stands for the conversation it started, after its run ended too', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Fix !4721')])
    learnSession(D, A)
    expect(taskWorld().runs.sessionOf(D)).toBe(A)
    const said = await bringConversation({ project: dir, session: D, to: WRITING, from: null }, needs({ sessionOf: () => A }))
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'brought', place: WRITING })
    expect(homeOf(record(dir), A)).toBe(placeKey(named(WRITING)))
  })

  test('why is clipped to what the host reads', async () => {
    /* A record that cannot be read, in a folder with a long name: the sentence names it. */
    const dir = join(project(), 'x'.repeat(200), 'y'.repeat(200), 'z'.repeat(200))
    mkdirSync(join(dir, '.kehikot', 'vibe'), { recursive: true })
    writeFileSync(join(dir, '.kehikot', 'vibe', 'places.json'), 'not json')
    const read = readPlaces(dir)
    expect(read.ok ? 0 : read.error.length).toBeGreaterThan(400)
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: null }, needs())
    expect(said.body).toMatchObject({ outcome: 'declined' })
    expect(conversationsBringResult.safeParse(said.body).success).toBe(true)
  })

  test('a conversation this module holds the terminal of gains the place at once', async () => {
    const dir = project()
    writeRollout(A, dir, [typed('Fix !4721')])
    const held = { settled: A, ended: false, token: 'tok_abcdefghijklmnopqrstuv' } as never
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: null }, needs({ find: () => held }))
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'brought', resumed: true })
  })

  test('a running conversation brought elsewhere takes its new place at once: its token says the new place', async () => {
    const dir = project()
    const w = taskWorld(true)
    const started = w.runs.startTask(dir, named(REVIEW), 'Review !4721 and say what is left.', 5_000, undefined, 'Review it')
    while (!w.ptys[0]) await tick(5)
    w.ptys[0]!.says(IDLE)
    w.held.set(dir, [{ id: A, label: 'Review !4721', firstPrompt: 'Review !4721', lastActive: Date.now() }])
    expect(await started).toEqual({ ok: true, session: A })
    const run = w.runs.find(A)!
    expect(run.token).toBeTruthy()
    expect(placeKey(w.runs.startedOf(run.token!)!.place)).toBe(placeKey(named(REVIEW)))
    const said = await bringConversation({ project: dir, session: A, to: WRITING, from: REVIEW }, { ...needs(), runs: w.runs })
    expect(conversationsBringResult.parse(said.body)).toMatchObject({ outcome: 'brought', resumed: true })
    expect(placeKey(w.runs.startedOf(run.token!)!.place)).toBe(placeKey(named(WRITING)))
    w.runs.endAll()
  })

  test('the whole space path, the same at every depth: Root, depth 1 and depth 4 are brought, found and taken back there', async () => {
    const depths = [
      { epic: null, parts: [], kehikko: 'k1a2b3c4' },
      { epic: 'thesis', parts: [], kehikko: 'k1a2b3c4', space: ['thesis'] },
      { epic: 'thesis', parts: ['methods'], kehikko: 'k1a2b3c4', space: ['thesis', 'methods', 'errors', 'retries'] },
    ]
    for (const place of depths) {
      const space = place.space ?? []
      const dir = project()
      writeRollout(A, dir, [typed('Fix !4721')])
      /* Brought there: filed under that space's own key, never its depth-2 ancestor's, and said back as that place. */
      const brought = await bringConversation({ project: dir, session: A, to: place, from: null }, needs())
      expect(conversationsBringResult.parse(brought.body)).toEqual({ outcome: 'brought', place, resumed: false, why: '' })
      expect(homeOf(record(dir), A)).toBe(placeKey({ epic: place.epic, parts: place.parts, space }))
      /* Found there. */
      const found = conversationsFindResult.parse((await findConversations({ project: dir, refs: ['!4721'] }, needs())).body)
      expect(found.conversations.map((one) => one.place)).toEqual([place])
      /* Taken back from there, by the same place: the compare-and-set matches at every depth. */
      const undone = await bringConversation({ project: dir, session: A, to: null, from: place }, needs())
      expect(conversationsBringResult.parse(undone.body).outcome).toBe('brought')
      expect(homeOf(record(dir), A)).toBeNull()
    }
  })

  test('a conversation Vibe has no record of is no such session', async () => {
    const dir = project()
    const said = await bringConversation({ project: dir, session: 'e5555555-5555-4555-8555-555555555555', to: WRITING, from: null }, needs())
    expect(conversationsBringResult.parse(said.body).outcome).toBe('no-such-session')
  })
})

class FakePty implements Pty {
  pid = 0
  typed: string[] = []
  killed = false
  private heard: (chunk: string) => void = () => {}
  private exited: (exit: { exitCode: number }) => void = () => {}
  constructor(readonly file: string, readonly args: string[]) {}
  onData(heard: (chunk: string) => void) {
    this.heard = heard
  }
  onExit(heard: (exit: { exitCode: number }) => void) {
    this.exited = heard
  }
  write(data: string) {
    this.typed.push(data)
  }
  resize() {}
  kill() {
    if (this.killed) return
    this.killed = true
    this.exited({ exitCode: 129 })
  }
  says(text: string) {
    this.heard(text)
  }
}

/** Runs over a stand-in pty: what Vibe 3.0.4 reports at its prompt (OSC 7501), and the record it writes once spoken to. */
/** `token`: Vibe takes its configuration, so the run is given a place token (and its doors, none here, and a scratch config folder). */
function taskWorld(token = false) {
  const ptys: FakePty[] = []
  const held = new Map<string, Recorded[]>()
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/vibe', looked: ['/fake/bin'], usual: [] }),
    supports: async () => ({ ok: true, missing: null, tells: false, lists: true, names: false, configures: token, plugins: false }),
    active: async () => ({ known: true, active: [] }),
    newId: () => A,
    settled: async (projectPath, id) => (held.get(projectPath)?.some((one) => one.id === id) ? id : null),
    topOf: async (projectPath, id) => (held.get(projectPath)?.some((one) => one.id === id) ? { id } : null),
    sessions: async (projectPath) => held.get(projectPath) ?? [],
    environment: () => ({ PATH: '/bin' }),
  }
  const runs = new Runs({
    program,
    ...(token ? { doors: async () => [], configBase: project() } : {}),
    screen: headless,
    every: null,
    watchEvery: null,
    port: () => null,
    spawn: (file, args) => {
      const pty = new FakePty(file, args)
      ptys.push(pty)
      return pty
    },
  })
  return { runs, ptys, held, program }
}

const IDLE = '\u001b]7501;state=idle:app=vibe\u001b\\'
const tick = (ms = 20) => new Promise((done) => setTimeout(done, ms))

describe('start', () => {
  test('a new Vibe conversation in the project, the brief its first prompt, filed under the place', async () => {
    const dir = project()
    const w = taskWorld()
    const started = w.runs.startTask(dir, named(WRITING), 'Review !4721 and say what is left.', 5_000, undefined, 'Review it')
    /* However long it takes to be started: on a busy machine, longer than a tick. */
    while (!w.ptys[0]) await tick(5)
    expect(w.ptys).toHaveLength(1)
    /* A new conversation: no --resume, and the brief is its first prompt. */
    expect(w.ptys[0]!.args).toEqual(['Review !4721 and say what is left.'])
    w.ptys[0]!.says(IDLE)
    await tick(400)
    /* Nothing is typed for it, at its prompt or anywhere else. */
    expect(w.ptys[0]!.typed).toEqual([])
    /* Vibe records it once spoken to. */
    w.held.set(dir, [{ id: A, label: 'Review !4721', firstPrompt: 'Review !4721', lastActive: Date.now() }])
    const answer = await started
    expect(answer).toEqual({ ok: true, session: A })
    expect(homeOf(record(dir), A)).toBe(placeKey(named(WRITING)))
    /* Its title is its label, kept over its first prompt, the brief. */
    expect(record(dir).sessions[A]!.label).toBe('Review it')
    await w.runs.settle(w.runs.find(A)!)
    expect(record(dir).sessions[A]!.label).toBe('Review it')
    expect(w.runs.titled(A, { label: 'Own title', firstPrompt: 'Review !4721' })).toBe('Own title')
    /* Its run's own id stands for the conversation its program gave it. */
    const held = w.runs.find(A)!
    held.settled = B
    expect(w.runs.sessionOf(A)).toBe(B)
    held.settled = A
    /* Its view on its own (`/app?session=…`) knows where it is without a host's greeting. */
    expect(await w.runs.standaloneOf(A)).toMatchObject({ projectPath: dir, session: A, place: { epic: 'thesis', parts: ['methods'], kehikko: { key: 'k1a2b3c4' } } })
    w.runs.endAll()
  })

  test('a task’s title is still its label in the list after the module restarts, over the brief Vibe calls it by', async () => {
    const dir = project()
    const w = taskWorld()
    const started = w.runs.startTask(dir, named(WRITING), 'Review !4721', 5_000, undefined, 'Fix the list')
    while (!w.ptys[0]) await tick(5)
    w.ptys[0]!.says(IDLE)
    w.held.set(dir, [{ id: A, label: 'Review !4721', firstPrompt: 'Review !4721', lastActive: Date.now() }])
    expect(await started).toEqual({ ok: true, session: A })
    await w.runs.settle(w.runs.find(A)!)
    w.runs.endAll()
    /* A restart: a fresh `Runs` over the same project record; Vibe still calls it by its first prompt. */
    const again = taskWorld()
    again.held.set(dir, [{ id: A, label: 'Review !4721', firstPrompt: 'Review !4721', lastActive: Date.now() }])
    const said = (await listing(dir, placeKey(named(WRITING)), again.runs, again.program)) as Listing
    expect(said.ok).toBe(true)
    expect(said.sessions.find((one) => one.id === A)?.label).toBe('Fix the list')
  })

  test('a Vibe that does not say it took the brief is reported failed, in words, and runs on for the person', async () => {
    const dir = project()
    const w = taskWorld()
    const answer = await w.runs.startTask(dir, named(WRITING), 'Review !4721.', 300, B)
    expect(answer).toMatchObject({ ok: false, why: expect.stringMatching(/has not said that it took the task/) })
    expect(w.ptys[0]!.killed).toBe(false)
    expect(w.runs.find(B)?.ended).toBe(false)
    expect(w.ptys[0]!.typed).toEqual([])
    w.runs.endAll()
  })

  test('a brief is one positional prompt, never read as a flag or a command', () => {
    expect(PROGRAM.fresh(A, undefined, 'say hi')).toEqual(['say hi'])
    expect(PROGRAM.fresh(A)).toEqual([])
    expect(briefArg('--trust')).toBe('Task: --trust')
    expect(briefArg('update')).toBe('Task: update')
  })

  test('the route accepts at once, then starts it, the project level for a null place (protocol 2.99.0)', async () => {
    const dir = project()
    const asked: unknown[] = []
    let reported: (params: unknown) => void = () => {}
    const report = new Promise((done) => (reported = done))
    const fetch = (async (_url: string, init?: RequestInit) => {
      reported(JSON.parse(String(init?.body)).params)
      return Response.json({ ok: true, data: { outcome: 'told', why: '' } })
    }) as unknown as typeof globalThis.fetch
    const door = serviceDoor({
      ...needs({ startTask: async (...args) => (asked.push([...args.slice(0, 3), args[5]]), { ok: true, session: A }) }),
      program: { ...PROGRAM, find: () => ({ file: '/fake/bin/vibe', looked: [], usual: [] }), newId: () => B },
      report: { env: { KEHIKOT_HOST: 'http://127.0.0.1:4170' }, fetch, log: () => {} },
    })
    const response = await door(new Request(`http://127.0.0.1${START_PATH}`, { method: 'POST', body: JSON.stringify({ project: dir, brief: 'Do it.', place: null, title: 'Adopt !4721' }) }), { url: new URL(`http://127.0.0.1${START_PATH}`), asker: 'program', ticket: null, secret: true, session: true })
    expect(response!.status).toBe(200)
    expect(await response!.json()).toEqual({ outcome: 'started', session: B, why: '', pending: true })
    expect(await report).toEqual({ session: B, conversation: A, outcome: 'started', why: '' })
    expect(asked).toEqual([[dir, { epic: null, parts: [], kehikko: null, space: [] }, 'Do it.', 'Adopt !4721']])
  })

  test('the route declines at once when Vibe is not installed', async () => {
    const door = serviceDoor({ ...needs(), program: { ...PROGRAM, find: () => ({ file: null, looked: [], usual: [] }) } })
    const response = await door(new Request(`http://127.0.0.1${START_PATH}`, { method: 'POST', body: JSON.stringify({ project: project(), brief: 'Do it.', place: null, title: 't' }) }), { url: new URL(`http://127.0.0.1${START_PATH}`), asker: 'program', ticket: null, secret: true, session: true })
    expect(await response!.json()).toMatchObject({ outcome: 'declined', session: null, pending: false })
  })
})

describe('the view', () => {
  test('/app?session=<id> is one conversation on its own; anything else is the framed page', () => {
    expect(soloSession(`?session=${A}`)).toBe(A)
    expect(soloSession('?session=nope')).toBeNull()
    expect(soloSession('')).toBeNull()
  })
})

describe('only the host', () => {
  const ask = (path: string, headers: Record<string, string> = {}) =>
    new Request(`http://127.0.0.1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ project: '/tmp', refs: ['!1'] }) })

  test.each([FIND_PATH, BRING_PATH, START_PATH])('%s refuses a request the host does not vouch for', async (path) => {
    /* The real vouching: the scratch host at KEHIKOT_ORIGINS (port 9) answers nothing. */
    const door = serviceDoor({ ...needs(), vouch: undefined } as Partial<ServiceNeeds>)
    const bare = await door(ask(path), { url: new URL(`http://127.0.0.1${path}`), asker: 'program', ticket: null, secret: true, session: true })
    expect(bare!.status).toBe(403)
    const posing = await door(ask(path, { 'x-kehikot-caller': 'kehikko', 'x-kehikot-pass': 'p'.repeat(43) }), { url: new URL(`http://127.0.0.1${path}`), asker: 'program', ticket: null, secret: true, session: true })
    expect(posing!.status).toBe(403)
  })

  test('anything else is handed on unread', async () => {
    const door = serviceDoor(needs())
    expect(await door(ask('/api/place'), { url: new URL('http://127.0.0.1/api/place'), asker: 'program', ticket: null, secret: true, session: true })).toBeUndefined()
  })
})

/* Jalez/kehikko-codex#121: a running conversation moved with `set_my_place` (the host's `bring`) was still listed,
   and opened by itself, in the space it left, because a live run was listed at the place it was launched at. It is
   on the place it was filed under, in the per-place list the page's chooser opens from and in the `sessions` door,
   while its process keeps running. */
describe('a running conversation moved to another space', () => {
  const HELD = Symbol.for('kehikot.vibe.runs')
  const shared = globalThis as Record<symbol, unknown>
  type World = ReturnType<typeof taskWorld>

  /** What the `sessions` door lists at one place, asked with this world's runs. */
  async function door(w: World, dir: string, place: typeof WRITING): Promise<string[]> {
    const was = shared[HELD]
    shared[HELD] = w.runs
    try {
      const reply = await answer('POST', '/mcp', new URLSearchParams(), { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sessions', arguments: { projectPath: dir, place } } }, null)
      const text = (reply?.body as { result?: { content?: { text: string }[] } }).result?.content?.[0]?.text ?? ''
      const json = text.slice(text.indexOf('['))
      return json.startsWith('[') ? (JSON.parse(json) as { id: string }[]).map((one) => one.id) : []
    } finally {
      shared[HELD] = was
    }
  }

  /** The place as its page reads it: who is listed, which run it calls its own, and what opens by itself. */
  async function at(w: World, dir: string, place: typeof WRITING) {
    const said = (await listing(dir, placeKey(named(place)), w.runs, w.program)) as Listing
    const opens = decide(said)
    return {
      listed: said.sessions.map((one) => one.id),
      here: said.running.filter((one) => one.here).map((one) => one.id),
      opens: opens.do === 'open' ? opens.session : opens.do,
    }
  }

  async function started() {
    const dir = project()
    const w = taskWorld(true)
    const starting = w.runs.startTask(dir, named(REVIEW), 'Review !4721 and say what is left.', 5_000, undefined, 'Review it')
    while (!w.ptys[0]) await tick(5)
    w.ptys[0]!.says(IDLE)
    w.held.set(dir, [{ id: A, label: 'Review !4721', firstPrompt: 'Review !4721', lastActive: Date.parse('2026-11-02T10:00:00Z') }])
    expect(await starting).toEqual({ ok: true, session: A })
    const run = w.runs.find(A)!
    expect((await at(w, dir, REVIEW)).opens).toBe(A)
    return { dir, w, run }
  }

  const move = async (w: World, dir: string, from: typeof WRITING, to: typeof WRITING) =>
    conversationsBringResult.parse((await bringConversation({ project: dir, session: A, to, from }, { ...needs(), program: w.program, runs: w.runs })).body)

  test('the space it left, now empty, no longer lists or opens it; the one it went to does, and nothing restarted', async () => {
    const { dir, w, run } = await started()
    expect(await move(w, dir, REVIEW, WRITING)).toMatchObject({ outcome: 'brought', resumed: true })

    expect(await at(w, dir, REVIEW)).toEqual({ listed: [], here: [], opens: null })
    expect(await at(w, dir, WRITING)).toEqual({ listed: [A], here: [A], opens: A })
    expect(await door(w, dir, REVIEW)).toEqual([])
    expect(await door(w, dir, WRITING)).toEqual([A])

    /* The same run, still going, with the one terminal it had. */
    expect(w.runs.find(A)).toBe(run)
    expect(run.ended).toBe(false)
    expect(w.ptys).toHaveLength(1)
    w.runs.endAll()
  })

  test('there and back, and there again: it is listed only where it is each time', async () => {
    const { dir, w, run } = await started()
    await move(w, dir, REVIEW, WRITING)
    expect(await move(w, dir, WRITING, REVIEW)).toMatchObject({ outcome: 'brought', resumed: true })
    expect(await at(w, dir, REVIEW)).toEqual({ listed: [A], here: [A], opens: A })
    expect(await at(w, dir, WRITING)).toEqual({ listed: [], here: [], opens: null })
    expect(await door(w, dir, REVIEW)).toEqual([A])
    expect(await door(w, dir, WRITING)).toEqual([])

    await move(w, dir, REVIEW, WRITING)
    expect(await at(w, dir, REVIEW)).toEqual({ listed: [], here: [], opens: null })
    expect(await at(w, dir, WRITING)).toEqual({ listed: [A], here: [A], opens: A })
    expect(await door(w, dir, REVIEW)).toEqual([])
    expect(await door(w, dir, WRITING)).toEqual([A])
    expect(w.runs.find(A)).toBe(run)
    expect(run.ended).toBe(false)
    expect(w.ptys).toHaveLength(1)
    w.runs.endAll()
  })

  test('another conversation of the space it left stays there, and is what opens there now', async () => {
    const { dir, w } = await started()
    writeRollout(C, dir, [typed('the other conversation of the review')])
    w.held.set(dir, [...(w.held.get(dir) ?? []), { id: C, label: 'the other conversation of the review', firstPrompt: 'the other conversation of the review', lastActive: Date.parse('2026-11-01T10:00:00Z') }])
    attach(dir, named(REVIEW), C)

    await move(w, dir, REVIEW, WRITING)
    expect(await at(w, dir, REVIEW)).toEqual({ listed: [C], here: [], opens: C })
    expect(await at(w, dir, WRITING)).toEqual({ listed: [A], here: [A], opens: A })
    expect(await door(w, dir, REVIEW)).toEqual([C])
    expect(await door(w, dir, WRITING)).toEqual([A])
    w.runs.endAll()
  })
})
