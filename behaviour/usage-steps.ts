import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'

import { Runs, headless, type ActivityRow } from '../live.ts'
import { MANIFEST } from '../manifest.ts'
import { PROGRAM, unifiedRoot } from '../program.ts'
import { born, flushRecord } from '../record.ts'
import { OUTCOME_READS } from '../usage.ts'
import type { VibeWorld } from './world.ts'

/*
 * The real `Runs`, told a turn's end by the terminal reports Vibe writes, reading the record Vibe keeps. The shape of a
 * failed turn is from Vibe's source (3.2.4, `FailedTermination`): no account here has met a limit.
 */
const MINUTE = 60_000
const report = (state: string) => `\u001b]7501;state=${state}:app=vibe\u001b\\`
/** Past the last read after a turn's end. */
const READ = OUTCOME_READS.reduce((sum, one) => sum + one, 300)

/** Save a conversation's turns as Vibe does: a new generation, then the pointer to it. */
function save(id: string, turns: Record<string, unknown>): void {
  const folder = join(unifiedRoot(), id)
  const current = JSON.parse(readFileSync(join(folder, 'CURRENT'), 'utf8'))
  const projection = JSON.parse(readFileSync(join(folder, 'generations', current.generation, 'projection-state.json'), 'utf8'))
  const generation = String(Number(current.generation) + 1).padStart(16, '0')
  mkdirSync(join(folder, 'generations', generation), { recursive: true })
  writeFileSync(join(folder, 'generations', generation, 'projection-state.json'), JSON.stringify({ ...projection, session_api: { turn_outcomes: turns } }))
  writeFileSync(join(folder, 'CURRENT'), JSON.stringify({ ...current, generation }))
}

/** The module with a clock that can be moved, a conversation started in it, and the module started again. */
function moduleOf(w: VibeWorld) {
  const project = w.project
  let passed = 0
  const now = () => Date.now() + passed
  let print: (chunk: string) => void = () => {}
  const make = () => new Runs({
    program: { ...PROGRAM, active: async () => ({ known: true, active: [] }) },
    spawn: () => ({ pid: 0, write() {}, resize() {}, kill() {}, onData(heard: (chunk: string) => void) { print = heard }, onExit() {} }),
    now, port: () => 9, doors: async () => [], place: async () => null,
    screen: headless, every: null, watchEvery: null, meterEvery: null,
  })
  let runs = make()
  w.undo.push(() => runs.endAll())
  const start = async (epic: string) => {
    const session = w.conversation(epic)
    const place = { epic, parts: [], kehikko: { key: 'k1a2b3c4' } }
    expect(born(project, place, session, null).ok).toBe(true)
    const viewer = { output() {}, say() {}, close() {} }
    const live = await runs.open({ what: 'session', projectPath: project, place, session, cols: 80, rows: 24 }, viewer)
    if ('code' in live) throw new Error(live.why)
    /* Nobody has it on screen, so what it waits for is an Inbox line. */
    runs.look(live, viewer, false)
    return { session, print }
  }
  return {
    project,
    now,
    start,
    runs: () => runs,
    pass(minutes: number) {
      passed += minutes * MINUTE
    },
    async restarts() {
      flushRecord()
      runs.endAll()
      runs = make()
      runs.know(project)
      await runs.recovered(project)
      await runs.readCutOffs(project, true)
      await Bun.sleep(100)
    },
  }
}

async function limits(w: VibeWorld) {
  const { project, now, start, runs, pass, restarts } = moduleOf(w)
  const auth = await start('auth')
  const docs = await start('docs')
  const failed = (code: string, completedAt: unknown = now()) => ({ startedAt: 1, completedAt, termination: { outcome: 'failed', error: { message: 'Limit reached, resets tomorrow', code, retryable: false, details: null } } })
  const out = (rows: ActivityRow[]) => rows.filter((row) => row.event === 'out-of-usage')
  const list = async () => out(await runs().inboxOf(project))
  /** One turn, from working to its end on the terminal, with its record saved before that or after. */
  const turn = async (turns: Record<string, unknown>, ends = 'error', late = false) => {
    auth.print(report('working'))
    if (!late) save(auth.session, turns)
    auth.print(report(ends))
    if (late) {
      await Bun.sleep(100)
      save(auth.session, turns)
    }
    await Bun.sleep(late ? READ : 100)
  }
  let refused = {}
  const said: ActivityRow[] = []
  return {
    async fails(code: string, late = false) {
      const one = { failed: failed(code) }
      if (code.includes('billing')) refused = one
      await turn(one, 'error', late)
    },
    stopped: () => turn({ stopped: { startedAt: 1, completedAt: now(), termination: { outcome: 'cancelled', reason: 'interrupted' } } }, 'idle'),
    completes: () => turn({ completed: { startedAt: 2, completedAt: now(), termination: { outcome: 'completed' } }, ...refused }, 'done'),
    again: () => turn(refused),
    /** Each on its own, so that none hides another. A time in a string is malformed: Vibe saves a number. */
    async unreadable() {
      for (const at of [null, 'soon', String(now()), now() + 60 * MINUTE]) {
        await turn({ refused: failed('model_billing_denied', at) })
        said.push(...(await list()))
      }
    },
    unsaid: () => expect(said).toEqual([]),
    async only() {
      const rows = await list()
      expect(rows.map((row) => [row.session, row.state, row.place?.epic])).toEqual([[auth.session, 'attention', 'auth']])
      expect(MANIFEST.events?.some((one) => one.id === 'out-of-usage')).toBe(true)
      expect(out(runs().activity(`${project}-other`))).toEqual([])
    },
    async none() {
      expect(await list()).toEqual([])
    },
    async full() {
      const more = [docs]
      for (let i = 0; i < 65; i += 1) more.push(await start(`space-${i}`))
      for (const one of more) {
        one.print(report('working'))
        one.print(report('blocked:kind=permission'))
      }
      const rows = runs().activity(project)
      expect(rows).toHaveLength(64)
      expect(rows[0]?.session).toBe(auth.session)
      expect(out(rows)).toHaveLength(1)
    },
    restarts,
    pass,
  }
}

export const usageSteps = defineSteps<VibeWorld>((step) => {
  const cases = new WeakMap<VibeWorld, Awaited<ReturnType<typeof limits>>>()
  const at = (w: VibeWorld) => cases.get(w)!
  step('a Vibe conversation works beside another one', async (w) => { cases.set(w, await limits(w)) })
  step('its turn fails with {string}', (w, code) => at(w).fails(String(code)))
  step('its turn fails with {string}, saved a moment after it ends', (w, code) => at(w).fails(String(code), true))
  step('its turn is stopped', (w) => at(w).stopped())
  step('a turn completes, saved before the one that failed', (w) => at(w).completes())
  step('the refused turn is read again on its own', (w) => at(w).again())
  step('refused turns are saved with a missing, a malformed and a future time', (w) => at(w).unreadable())
  step('none of them put it out of usage', (w) => at(w).unsaid())
  step('only that conversation is out of usage, in its own space', (w) => at(w).only())
  step('it is still said when the Inbox list is full', (w) => at(w).full())
  step('no conversation is out of usage', (w) => at(w).none())
  step('the module restarts', (w) => at(w).restarts())
  step('{int} minutes pass', (w, minutes) => at(w).pass(Number(minutes)))
})
