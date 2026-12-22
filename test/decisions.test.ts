import { expect, test } from 'bun:test'
import { keepDecision, pendingDecisions } from 'kehikot-agent-kit/run/decisions'
import { ChatCommands, chatDecision, decisionRows } from '../decisions.ts'
import { tidy } from '../recordModel.ts'

test('a legacy question keeps its choices and identity through a newer question and a stale reply', () => {
  const decision = { at: 5, text: 'Which?', choices: ['Left', 'Right'] }
  const record = tidy({ sessions: { chat: { decision } } }).sessions.chat!
  expect(keepDecision(record, { ...decision, id: 'later' })).toBe(true)
  expect(keepDecision(record, { ...decision, id: 'later' })).toBe(false)
  const rows = decisionRows(record, '/project', 'chat', undefined, 7)
  expect(rows[0]?.id).toBe('chat:decision:legacy-5')
  expect(rows[0]?.question?.choices).toEqual(decision.choices)
  expect(chatDecision(record, 'reply legacy-5 Left', 8)).toBeTruthy()
  const restored = tidy({ sessions: { chat: { ...record, decision } } }).sessions.chat!
  expect(chatDecision(restored, 'cancel legacy-5', 9)).toBeNull()
  expect(pendingDecisions(restored).map(one => one.id)).toEqual(['later'])
  expect(restored.decision?.id).toBe('later')
  const closed = decisionRows(restored, '/project', 'chat', undefined, 9)[0]!
  expect(closed.detail).toBe('answered')
  expect(closed.question).toBeUndefined()
  expect(decisionRows(restored, '/project', 'chat', undefined, 90_000_000)).toHaveLength(1)
  expect(restored.decisions?.[0]?.closed).toEqual({ kind: 'answered', at: 8, answer: 'Left' })
})

test('old records without options still ask their question', () => {
  const record = tidy({ sessions: { chat: { decision: { at: 7, text: 'Which?' } } } }).sessions.chat!
  expect(record.decision).toEqual({ id: 'legacy-7', at: 7, text: 'Which?', choices: [] })
})

test('terminal controls, paste, and switching conversations cannot finish a partial command', () => {
  const input = new ChatCommands()
  const run = { prompt: { chars: 0, sentAt: 0 } }
  expect(input.input(run, 'one', '\x1b[200~cancel old\x1b[201~\r')).toBeNull()
  expect(input.input(run, 'one', 'cancel old\x1b[A\r')).toBeNull()
  expect(input.input(run, 'one', 'cancel old')).toBeNull()
  run.prompt.chars = 10
  expect(input.input(run, 'two', '\r')).toBeNull()
})
