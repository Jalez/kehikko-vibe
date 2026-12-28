import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'
import { agentMessageSchema, typedMessages } from 'kehikot-module-protocol'
import { Runs, headless } from '../live.ts'
import { ID } from '../manifest.ts'
import { PROGRAM } from '../program.ts'
import { born, flushRecord, readPlaces } from '../record.ts'
import type { VibeWorld } from './world.ts'

async function questions(w: VibeWorld) {
  const session = w.conversation('Decision')
  const place = { epic: 'auth', parts: [], kehikko: { key: 'k1a2b3c4' } }
  const project = w.project
  expect(born(project, place, session, null).ok).toBe(true)
  let time = Date.now()
  const make = () => new Runs({
    program: { ...PROGRAM, active: async () => ({ known: true, active: [] }) },
    spawn: () => ({ pid: 0, write() {}, resize() {}, kill() {}, onData() {}, onExit() {} }),
    now: () => time, port: () => 9, doors: async () => [], place: async () => null,
    screen: headless, every: null, watchEvery: null, meterEvery: null,
  })
  let runs = make()
  const live = await runs.open({ what: 'session', projectPath: project, place, session, cols: 80, rows: 24 }, { output() {}, say() {}, close() {} })
  if ('code' in live) throw new Error(live.why)
  const token = live.token!
  const signal = (event: string) => expect(runs.heard(live.id, live.secret, event, session)).toBe(true)
  const ask = () => {
    runs.reported(live, { state: 'working', kind: null })
    expect(runs.tellFinished(token, 'needs-decision', 'Proceed?', ['Yes', 'No'])).toBeTruthy()
    signal('Stop')
    runs.reported(live, { state: 'done', kind: null })
    return live.decision!.id
  }
  const first = ask()
  const second = ask()
  const pending = async () => (await runs.inboxOf(project)).filter(row => row.event === 'needs-decision')
  const item = (id: string) => `${session}:decision:${id}`
  const code = async (id: string) => (await pending()).find(row => row.id === item(id))!.detail.split(' ')[4]!
  const history = () => {
    const read = readPlaces(project)
    if (!read.ok) throw new Error(read.error)
    return read.value.sessions[session]!.decisions!
  }
  const message = agentMessageSchema.parse({
    id: 1, at: new Date().toISOString(), from: { module: 'kehikot.inbox', name: 'Inbox', person: true, session: null, place: { epic: null, kehikko: null } },
    to: { session: { module: ID, session } }, answers: 'Proceed?', answerItem: { module: ID, id: item(first) }, body: 'Yes',
  })
  const chat = (line: string) => {
    for (const key of line + '\r') runs.type(live, key)
  }
  return {
    async work() {
      runs.type(live, 'New task\r')
      runs.reported(live, { state: 'working', kind: null })
      runs.tellFinished(token, 'done', '')
      signal('Stop')
      runs.reported(live, { state: 'done', kind: null })
      const report = { ...message, from: { ...message.from, person: false }, body: `reply ${await code(first)} Yes` }
      time += 60_000
      expect(runs.deliver(session, typedMessages([report]), [report])).toBe(true)
      runs.received(token, [{ ...message, answerItem: undefined }, { ...message, to: { project: true } }])
    },
    async both() {
      expect(first).not.toBe(second)
      flushRecord()
      runs = make()
      runs.know(project)
      expect((await pending()).map(row => row.id).sort()).toEqual([item(first), item(second)].sort())
      for (const row of await pending()) expect(row.question?.choices).toEqual(['Yes', 'No'])
    },
    inbox() {
      runs.received(token, [message])
      runs.received(token, [{ ...message, body: 'No' }])
      expect(history()[0]?.closed).toEqual({ kind: 'answered', at: time, answer: 'Yes' })
    },
    async other() {
      expect((await pending()).map(row => row.id)).toEqual([item(second)])
    },
    async chat() {
      const old = await code(first)
      chat(`reply ${old} Yes`)
      chat(`reply ${old} No`)
      chat(`cancel ${await code(second)}`)
    },
    outcomes() {
      expect(history().map(one => one.closed)).toEqual([{ kind: 'answered', at: time, answer: 'Yes' }, { kind: 'cancelled', at: time }])
    },
    async replace() {
      chat(`supersede ${await code(second)} ${await code(first)}`)
      expect(await pending()).toHaveLength(2)
      chat(`supersede ${await code(first)} ${await code(second)}`)
      expect(history()[0]?.closed).toEqual({ kind: 'superseded', at: time, by: second, confirmed: true })
    },
  }
}

export const decisionSteps = defineSteps<VibeWorld>(step => {
  const cases = new WeakMap<VibeWorld, Awaited<ReturnType<typeof questions>>>()
  step('Vibe asks the same question twice', async w => { cases.set(w, await questions(w)) })
  step('I start unrelated work and a report arrives', w => cases.get(w)!.work())
  step('both choices remain available for each question after restart', w => cases.get(w)!.both())
  step('I reply from the Inbox and the reply arrives twice', w => cases.get(w)!.inbox())
  step('only the other question remains pending', w => cases.get(w)!.other())
  step('I reply by code and cancel the other question', w => cases.get(w)!.chat())
  step('the two questions have separate outcomes', w => cases.get(w)!.outcomes())
  step('I explicitly replace the older question with the newer one', w => cases.get(w)!.replace())
})
