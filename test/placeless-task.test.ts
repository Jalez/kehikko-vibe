import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { placeOfConversation } from 'kehikot-agent-kit/page/place'

import { listing } from '../doors.ts'
import { Runs, headless, type Pty, type Run, type Viewer } from '../live.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, type Able, type Program } from '../program.ts'
import { ownOf, readPlaces } from '../record.ts'
import { startTask } from '../services.ts'

/**
 * A task the host starts with no place (Jalez/kehikko#827) is listed under Root, so it can be found and opened
 * there, but it never becomes Root's own conversation and is never given a home — not when it is born, not when
 * it is opened at Root, and not after a restart.
 */

const B = '33333333-3333-4333-8333-333333333333'
const ROOT = placeOfConversation(null)
const ROOT_KEY = placeKey(ROOT)

const made: string[] = []
const project = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-vibe-placeless-')))
  made.push(dir)
  return dir
}
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})
const opened: Runs[] = []
afterEach(() => {
  for (const runs of opened.splice(0)) runs.endAll()
})

class FakePty implements Pty {
  pid = 0
  private exited: (event: { exitCode: number }) => void = () => {}
  constructor(readonly args: string[]) {}
  onData() {}
  onExit(exited: (event: { exitCode: number }) => void) {
    this.exited = exited
  }
  write() {}
  resize() {}
  kill() {
    this.exited({ exitCode: 129 })
  }
}

const watcher: Viewer = { output() {}, say() {}, close() {} }
const settle = () => new Promise((done) => setTimeout(done, 25))

/** `existing`: Vibe has the conversation on disk already (a restart); else it exists once its process started. */
function world(existing = false) {
  const ptys: FakePty[] = []
  const able: Able = { ok: true, missing: null, tells: false, lists: true, names: false, configures: true, plugins: false, backgrounds: false, reads: true, policies: [] }
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/vibe', looked: ['/fake/bin'], usual: [] }),
    supports: async () => able,
    active: async () => ({ known: true, active: [] }),
    newId: () => B,
    settled: async (_projectPath, id) => (id === B && (existing || ptys.length) ? B : null),
    topOf: async (_projectPath, id) => (id === B ? { id } : null),
    sessions: async () => [],
    environment: () => ({ PATH: '/bin' }),
  }
  const runs = new Runs({
    program,
    host: null,
    heldWait: 0,
    port: () => null,
    every: null,
    watchEvery: null,
    meterEvery: null,
    log: () => {},
    screen: headless,
    spawn: (_file, args) => {
      const pty = new FakePty(args)
      ptys.push(pty)
      return pty
    },
  })
  opened.push(runs)
  return { runs, ptys, program }
}

/** What the record and the page's list say about Root and the task. */
async function atRoot(dir: string, w: ReturnType<typeof world>) {
  const read = readPlaces(dir)
  if (!read.ok) throw new Error(read.error)
  const listed = await listing(dir, ROOT_KEY, w.runs, w.program)
  if ('ok' in listed && listed.ok === false) throw new Error(listed.error)
  const list = listed as Exclude<typeof listed, { ok: false }>
  return {
    own: ownOf(read.value, ROOT_KEY),
    ownWritten: read.value.places[ROOT_KEY]?.own ?? null,
    listed: read.value.places[ROOT_KEY]?.sessions.includes(B) ?? false,
    pageOwn: list.own,
    pageListed: list.sessions.some((one) => one.id === B),
    home: read.value.sessions[B]?.home ?? null,
    task: read.value.sessions[B]?.task ?? false,
  }
}

/** A task started with no place, through the host's task entry, settled and recorded. */
async function placelessTask() {
  const dir = project()
  const w = world()
  const said = await startTask(
    { project: dir, brief: 'Look into the flaky test.', place: null, title: 'Flaky test' },
    { program: w.program, runs: w.runs, vouch: async () => ({ ok: true }), report: { fetch: (async () => Response.json({ ok: true })) as unknown as typeof fetch, env: { KEHIKOT_HOST: 'http://127.0.0.1:9' }, log: () => {} } },
  )
  expect((said.body as { outcome?: string }).outcome).toBe('started')
  while (!w.ptys[0]) await settle()
  for (let i = 0; i < 40; i += 1) {
    const read = readPlaces(dir)
    if (read.ok && read.value.sessions[B]?.task) break
    await settle()
  }
  return { dir, w }
}

describe('a task started with no place (Jalez/kehikko#827)', () => {
  test('is listed at Root, never Root’s own and never given a home: not when it settles, not when it is opened there', async () => {
    const { dir, w } = await placelessTask()
    expect(await atRoot(dir, w)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })

    /* The page opens it at Root while it runs: still listed, still not Root's own, still no home. */
    const again = (await w.runs.open({ what: 'session', projectPath: dir, place: ROOT, session: B, cols: 100, rows: 30 }, watcher)) as Run
    expect(again.settled ?? again.id).toBe(B)
    expect(await atRoot(dir, w)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })
  })

  test('after a restart it is found by its id, still listed at Root and still not its own', async () => {
    const { dir, w } = await placelessTask()
    w.runs.endAll()
    await settle()

    /* A fresh module over the same project. */
    const fresh = world(true)
    const found = await fresh.runs.standaloneOf(B, dir)
    expect(found).toEqual({ projectPath: dir, projectId: null, place: { epic: null, parts: [], kehikko: null }, session: B })
    const again = (await fresh.runs.open({ what: 'session', projectPath: dir, place: ROOT, session: B, cols: 100, rows: 30 }, watcher)) as Run
    expect('code' in again).toBe(false)
    expect(again.settled).toBe(B)
    expect(await atRoot(dir, fresh)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })
  })
})
