import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Runs, headless } from '../live.ts'
import { PROGRAM, approvalPolicies, spaceRunFlags, type Able, type Program } from '../program.ts'
import { born, readPlaces, readSettings, follow, writeSettings } from '../record.ts'
import { SETTINGS, SPACE_RUN_YOURS, settingIssue, settingsOf } from '../settings.ts'

/**
 * "Permission mode for runs that spaces start": a conversation Kehikot starts for a space (`startTask`) is run with the
 * approval policy the person chose for those, at every start and resume; never one the person opens; never over a
 * conversation that only reads; never `auto-approve`; and only a policy the installed copy lists in its help.
 *
 * The real `Runs` and the real program.ts's flags; the program is never run: its spawn is this test's, which keeps the
 * arguments and refuses to start anything.
 */

const made: string[] = []
const dir = () => {
  const one = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-vibe-space-run-')))
  made.push(one)
  return one
}
afterAll(() => {
  for (const one of made) rmSync(one, { recursive: true, force: true })
})

/** The help of Vibe 3.2.0, as installed on 2026-12-10, around the flag. */
const HELP_3_2 = `      --agent <NAME>
          Agent to use (e.g. lean, or custom from ~/.vibe/agents/NAME.toml). Defaults to the 'default_agent' config setting. Approval policy names are still accepted for compatibility
      --approval-policy <NAME>
          Approval policy to use (ask, accept-edits, smart-approve, auto-approve, or custom). Defaults to the 'default_approval_policy' config setting
      --model <ALIAS>
          Model alias to use instead of 'active_model' (new sessions only). Not saved as the default
`
const POLICIES = ['ask', 'accept-edits', 'smart-approve', 'auto-approve']

const PLACE = { epic: 'thesis', parts: [], kehikko: { key: 'k1a2b3c4' }, kehikkoName: 'writing' }
const RECORDED = '77777777-7777-4777-8777-777777777777'

const opened: Runs[] = []
afterEach(() => {
  for (const runs of opened.splice(0)) runs.endAll()
})

/** A module whose program is never run: every spawn's arguments are kept, and the spawn refuses. */
function module(policies: string[] = POLICIES) {
  const spawned: string[][] = []
  const logged: string[] = []
  const able: Able = { ok: true, missing: null, tells: false, lists: true, names: false, configures: false, plugins: false, backgrounds: false, reads: true, policies }
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/vibe', looked: ['/fake/bin'], usual: [] }),
    supports: async () => able,
    settled: async (_project, id) => (id === RECORDED ? id : null),
    active: async () => ({ known: true, active: [] }),
  }
  const runs = new Runs({
    program,
    every: null,
    watchEvery: null,
    meterEvery: null,
    screen: headless,
    port: () => null,
    doors: async () => null,
    place: async () => null,
    host: null,
    log: (line: string) => void logged.push(line),
    spawn: (_file: string, args: readonly string[]) => {
      spawned.push([...args])
      throw new Error('nothing is started here')
    },
  } as never)
  opened.push(runs)
  const start = (project: string, asked: Record<string, unknown>) =>
    (runs as unknown as { start(path: string, id: string, asked: unknown): Promise<unknown> }).start(project, String(asked.session ?? PROGRAM.newId()), { what: 'session', projectPath: project, place: PLACE, session: null, unwatched: true, cols: 80, rows: 24, ...asked })
  return { runs, spawned, logged, start }
}

const policyOf = (args: readonly string[]): string | null => {
  const at = args.indexOf('--approval-policy')
  return at < 0 ? null : (args[at + 1] ?? null)
}

describe('the setting', () => {
  test('is declared, the person’s, smart approve by default, and never offers auto-approve', () => {
    const field = SETTINGS.find((one) => one.key === 'spaceRunMode')!
    expect(field).toMatchObject({ label: 'Permission mode for runs that spaces start', type: 'choice', default: 'smart-approve', personOnly: true })
    expect((field as { choices: { value: string }[] }).choices.map((one) => one.value)).toEqual([SPACE_RUN_YOURS, 'smart-approve', 'accept-edits'])
    expect(settingIssue('spaceRunMode', 'auto-approve')).not.toBeNull()
    expect(settingIssue('spaceRunMode', 'accept-edits')).toBeNull()
  })

  test('round-trips, and a hand-edited file naming auto-approve reads as the default', () => {
    const project = dir()
    expect(readSettings(project).spaceRunMode).toBe('smart-approve')
    writeSettings(project, { spaceRunMode: 'accept-edits' })
    expect(readSettings(project).spaceRunMode).toBe('accept-edits')
    expect(settingsOf({ spaceRunMode: 'auto-approve' }).spaceRunMode).toBe('smart-approve')
    expect(settingsOf({ spaceRunMode: 'yolo' }).spaceRunMode).toBe('smart-approve')
  })
})

describe('the flag', () => {
  test('the policies are read off the help, wrapped or not; "or custom" is none', () => {
    expect(approvalPolicies(HELP_3_2)).toEqual(POLICIES)
    expect(approvalPolicies('      --approval-policy <NAME>\n          Approval policy to use (ask, accept-edits, smart-approve,\n          auto-approve, or custom). Defaults\n')).toEqual(POLICIES)
    expect(approvalPolicies('      --agent <NAME>       Agent to use\n')).toEqual([])
  })

  test('only a listed policy, never auto-approve', () => {
    expect(spaceRunFlags('smart-approve', { policies: POLICIES })).toEqual(['--approval-policy', 'smart-approve'])
    expect(spaceRunFlags('accept-edits', { policies: POLICIES })).toEqual(['--approval-policy', 'accept-edits'])
    expect(spaceRunFlags('auto-approve', { policies: POLICIES })).toEqual([])
    expect(spaceRunFlags('smart-approve', { policies: [] })).toEqual([])
    expect(spaceRunFlags('smart-approve', {})).toEqual([])
  })
})

describe('a run', () => {
  test('a task gets smart approve by default, in place of the agent setting', async () => {
    const project = dir()
    writeSettings(project, { agent: 'ask' })
    const { runs, spawned } = module()
    await runs.startTask(project, PLACE, 'Do the thing', 0)
    expect(spawned).toHaveLength(1)
    expect(policyOf(spawned[0]!)).toBe('smart-approve')
    expect(spawned[0]).not.toContain('--agent')
    expect(spawned[0]).not.toContain('--auto-approve')
  })

  test('the person’s choice is taken: accept edits, or their own default (the agent setting, no policy)', async () => {
    const project = dir()
    writeSettings(project, { spaceRunMode: 'accept-edits' })
    const one = module()
    await one.runs.startTask(project, PLACE, 'Do the thing', 0)
    expect(policyOf(one.spawned[0]!)).toBe('accept-edits')

    writeSettings(project, { spaceRunMode: SPACE_RUN_YOURS, agent: 'ask' })
    const two = module()
    await two.runs.startTask(project, PLACE, 'Do the thing', 0)
    expect(policyOf(two.spawned[0]!)).toBeNull()
    expect(two.spawned[0]).toContain('--agent')
  })

  test('a conversation the person opens gets none', async () => {
    const project = dir()
    const { spawned, start } = module()
    await start(project, {})
    expect(spawned).toHaveLength(1)
    expect(policyOf(spawned[0]!)).toBeNull()
  })

  test('a task that only reads stays held to reading, with no policy', async () => {
    const project = dir()
    const { runs, spawned } = module()
    await runs.startTask(project, PLACE, 'Look around', 0, undefined, '', undefined, true)
    expect(policyOf(spawned[0]!)).toBeNull()
    expect(spawned[0]).toContain('--disabled-tools')
  })

  test('a copy that lists no such policy gets none, and the log says so', async () => {
    const project = dir()
    const { runs, spawned, logged } = module([])
    await runs.startTask(project, PLACE, 'Do the thing', 0)
    expect(policyOf(spawned[0]!)).toBeNull()
    expect(logged.some((line) => line.includes('does not list the approval policy "smart-approve"'))).toBe(true)
  })

  test('a recorded task is resumed with it; one the person opened is not', async () => {
    const project = dir()
    born(project, PLACE as never, RECORDED, null, { task: true })
    const task = module()
    await task.start(project, { session: RECORDED })
    expect(policyOf(task.spawned[0]!)).toBe('smart-approve')

    const other = dir()
    born(other, PLACE as never, RECORDED, null, {})
    const own = module()
    await own.start(other, { session: RECORDED })
    expect(policyOf(own.spawned[0]!)).toBeNull()
  })

  test('the record keeps it through a conversation carried on under another id', () => {
    const project = dir()
    born(project, PLACE as never, RECORDED, null, { task: true })
    const next = '88888888-8888-4888-8888-888888888888'
    follow(project, RECORDED, next)
    const read = readPlaces(project)
    expect(read.ok && read.value.sessions[next]?.task).toBe(true)
  })
})
