import { fixtureModule } from './repositories.ts'
import { TerminalWorld } from 'kehikot-agent-kit/behaviour/place-world'
import { placedGuardsSchema } from 'kehikot-module-protocol'
import { tidy } from '../recordModel.ts'
import { change } from '../recordStorage.ts'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'

import type { PlacesWorld } from 'kehikot-agent-kit/behaviour/places-steps'

import { answer, type Listing } from '../doors.ts'
import { placeEntryFor, Runs, TICKET, headless } from '../live.ts'
import { placeKey } from '../place.ts'
import { recordFile, unifiedRoot, type Program } from '../program.ts'
import { type Places, assign, homeOf, born, follow, byToken, passToken, flushRecord, markSession, readPlaces } from '../record.ts'
import { decide } from '../src/view/places.ts'

/**
 * The world of one scenario of `one-conversation.feature`: the real module — its doors (`answer`), its record, its
 * `/kehikot-here` (`here`), its listing and what its page decides to open — with the stand-in `vibe`
 * (`test/stand-in/vibe`) on PATH and a temporary project. A conversation's session in Vibe's own store is
 * written where the program writes it (`$VIBE_HOME/logs/session/unified/<id>`), as it does once a conversation is
 * spoken to. Conversations are named by title in the sentences; this keeps which id each title is.
 *
 * What starts a run is what `startTask` writes once Root's start reached the host door (`born` with the task), and a
 * turn's end is what the module's hooks write (`markSession`: the state and the working mark).
 */

export class VibeWorld extends TerminalWorld<Listing, Places, Program, ReturnType<Runs['showingIn']>> implements PlacesWorld {
  after(fn: () => void) { this.undo.push(fn) }
  constructor() {
    super({ label: 'Vibe', ticket: TICKET, answer, decide, placeKey, born, markSession }, {
      readPlaces, change, homeOf, placeEntryFor, assign, follow, passToken, byToken, tidy,
    }, {
      ...fixtureModule.terminal, flushRecord,
      stored: async (project, id) => (await recordFile(project, id)) !== null,
      install: [join(import.meta.dir, '..', 'test', 'stand-in'), process.env, delimiter],
    })
  }

  /** A new conversation's id, with its session where Vibe keeps one (`unified/<id>`): it has been spoken to. */
  conversation(title: string): string {
    this.n += 1
    /* A fresh id each time: the module's runs live as long as the test process, so an id an earlier scenario used
       would still name that scenario's run (and its title) here. */
    const id = randomUUID()
    this.ids.set(title, id)
    const folder = join(unifiedRoot(), id)
    /* Its session is Vibe's, under the test's home: removed with the scenario. */
    this.made.push(folder)
    const generation = String(1).padStart(16, '0')
    mkdirSync(join(folder, 'generations', generation), { recursive: true })
    const at = Date.now() - (100 - this.n) * 60_000
    const session = { id, parent_session_id: null, title, preview: title, status: { type: 'idle' }, created_at: at, updated_at: at, cwd: this.project, model: 'mistral-medium-3.5' }
    writeFileSync(join(folder, 'generations', generation, 'projection-state.json'), JSON.stringify({ projection_state_version: 1, session_id: id, snapshot_sequence: 1, watermark: 0, snapshot: { format: 'vibe.public-session-state/v1', event_id: 0, session, history: null } }))
    writeFileSync(join(folder, 'CURRENT'), JSON.stringify({ store_format: 'mistral.vibe.unified-session-store/v1', session_id: id, generation, snapshot_sequence: 1, manifest_sha256: '0'.repeat(64) }))
    return id
  }

  async handoff(from: string, to: string, space: string): Promise<void> {
    const { old, next, token } = this.continuation(from, to, [
        { id: 'answered', at: 1, text: 'First?', choices: [], closed: { kind: 'answered', at: 2, answer: 'Yes' } },
        { id: 'pending', at: 3, text: 'Next?', choices: ['A', 'B'] },
      ])
    this.must(change(this.project, places => {
      places.sessions[next] = { added: new Date().toISOString(), lastActive: null, label: to,
        decision: { at: 4, text: 'Last?', choices: ['Left', 'Right'] } }
    }))
    this.must(follow(this.project, old, next, { label: to }))
    // Read through the restart parser synchronously, before held writes can flush.
    const disk = this.onDisk()
    const history = disk.sessions[next]?.decisions
    if (disk.sessions[old]?.decisions || history?.map(q => q.id).join() !== 'answered,pending,legacy-4' ||
        history[0]?.closed?.kind !== 'answered' || history[1]?.choices.join() !== 'A,B' ||
        disk.sessions[next]?.decision?.id !== 'legacy-4') throw new Error('Continuation lost decision history')
    this.checkOwner(disk, space, old, next, token)
  }

  async switchOnly(from: string, to: string): Promise<void> {
    const { old, next, token } = this.terminalSwitch(from, to)
    this.must(change(this.project, (places) => { places.sessions[old]!.token = token }, true))
    const program = this.switching()
    const guards = placedGuardsSchema.parse([{ module: 'kehikot.queue', name: 'Queue', guard: {
      id: 'test', tool: 'shell', match: { commands: ['bun test'] }, action: 'rewrite', rewrite: 'queue {command}', why: 'Use queue',
    } }])
    let delay = false
    let requested!: () => void
    let resume!: () => void
    const waiting = new Promise<void>(resolve => { requested = resolve })
    const release = new Promise<void>(resolve => { resume = resolve })
    const runs = new Runs({
      program, screen: headless, every: null, watchEvery: null, meterEvery: null,
      host: null, doors: async () => [], posting: async () => ({ action: 'none' }),
      place: async () => {
        if (delay) {
          requested()
          await release
        }
        return { doors: [], modules: [], absent: [], everywhere: null, messages: null, messagesMore: 0, guards }
      }, configBase: this.dir('config'),
      spawn: () => ({ pid: 0, write() {}, resize() {}, kill() {}, onData() {}, onExit() {} }),
    })
    const { run, owns, switchTo } = await this.switchViewer<import('../live.ts').Run>(old, to, token, this.running, runs)
    this.must(change(this.project, places => {
      places.sessions[old]!.decision = { at: 42, text: 'Original?', choices: [] }
      places.sessions[next]!.decision = { at: 42, text: 'Private?', choices: [] }
    }, true))
    const shell = { tool_name: 'file_system.bash', tool_input: { command: 'bun test' } }
    const rewrite = await runs.guard(old, token, shell, false)
    if (!JSON.stringify(rewrite).includes('KEHIKOT_PLACE=' + token)) throw new Error('Expected the original tool rewrite')
    delay = true
    const late = runs.context('PostToolUse', old, token)
    await Promise.race([waiting, late.then(() => { throw new Error('Context never reached the fake host') })])
    const extra = this.conversation('Unassigned')
    for (const id of [next, extra]) {
      await switchTo(id)
      resume()
      if (await late) throw new Error('Late context reached the switched terminal')
      const blocked = await runs.guard(id, token, shell, false)
      if (!blocked || typeof blocked !== 'object' || !('decision' in blocked) || blocked.decision !== 'deny' ||
          JSON.stringify(blocked).includes(token)) throw new Error('Switched terminal inherited a cached rewrite')
      if (runs.conversationOfRun(run.id) || runs.sessionOf(run.id) !== run.id ||
          await runs.standaloneOf(run.id) || runs.toldFor(this.project, id)) throw new Error('Switched terminal leaked a session alias')
      runs.reported(run, { state: 'idle', kind: null })
      runs.type(run, 'cancel legacy-42\r')
      if (runs.tellFinished(token, 'needs-decision', 'Wrong?') ||
          runs.tellAdopted(token, 'needs-decision', 'Wrong?') ||
          runs.tellVouched(token, 'needs-decision', 'Wrong?', { project: this.project, conversation: old })) {
        throw new Error('Switched terminal filed a question')
      }
      flushRecord()
      if ([old, next].some(key => this.onDisk().sessions[key]?.decision?.id !== 'legacy-42')) throw new Error('Switched terminal cancelled another question')
      await this.checkSwitched(owns, runs, token, old)
    }
    await this.restoreDelivery(old, extra, owns, switchTo)
  }
}
