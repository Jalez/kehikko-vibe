import { fixtureModule } from './repositories.ts'
import { resumeSession, hookServer, taskDoor, conformanceFixture } from 'kehikot-agent-kit/behaviour/conformance'
import { afterAll, beforeAll } from 'bun:test'
import { createServer } from 'node:http'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { agentConformanceSteps } from 'kehikot-module-protocol/testing'

import { answer } from '../doors.ts'
import { theRuns } from '../live.ts'
import { START_PATH, serviceDoor } from '../services.ts'
import type { Program } from '../program.ts'

/**
 * The shared agent-module conformance (protocol 2.96.0): messaging is the host's, and this module
 * proves which conversation is calling, delivers, and places a conversation started outside Kehikot
 * (`/kehikot-here`) with a key it can message with.
 */

const fixture = conformanceFixture<string[]>({
  prefix: 'kehikko-vibe-conformance-', executable: 'vibe', source: join(import.meta.dir, '..', 'test', 'stand-in'),
  tmpdir, mkdtempSync, realpathSync, existsSync, readFileSync, rmSync, live: theRuns,
  runtime: Bun.fileURLToPath(import.meta.resolve('kehikot-agent-kit/behaviour/stand-in')), env: process.env, delimiter, join, chmodSync, copyFileSync,
})

/**
 * Protocol 2.99.0, the END-TO-END proof of `agent.tasks` with no fake provider on this module's side:
 * the host's request goes through this module's real door (the vouch round trip to the stand-in host,
 * the body, the start), the real `Runs` and the real program.ts, which runs the stand-in vibe
 * (test/stand-in) taking 20 s to boot. `start` must answer within a second, accepting; a stand-in that
 * fails must reach the host as `tasks.report` failed, with why; one that boots as started.
 */


/** Held to reading, by Vibe's own measure: every tool that writes or runs a command disabled. */
/* Named here, not read from program.ts: the measure is the program's tools, not the module's own list. */
const WRITING_TOOLS = ['bash', 'bash_stdin', 'git_bash', 'git_bash_stdin', 'powershell', 'powershell_stdin', 'edit', 'write_file', 'task']
const heldToReading = (args: readonly string[]): boolean => WRITING_TOOLS.every((tool) => args.some((one, i) => one === tool && args[i - 1] === '--disabled-tools'))


const resumed = resumeSession(theRuns, ms => Bun.sleep(ms), async (live, projectPath, id) => {
  /* Vibe records a conversation when it has taken its brief (its first turn writes the session's CURRENT), and a start
     is reported as soon as it booted: a resume asked before that record exists is refused, "no session by that id".
     That raced under load. Waited for here, so the resume is asked of a conversation Vibe has. */
  const program = (live as unknown as { program: Program }).program
  for (const until = Date.now() + 15_000; !(await program.settled(projectPath, id, 0)) && Date.now() < until; ) await Bun.sleep(50)
})

/** A request from the host to `start`, through this module's real door. */
const startThroughTheDoor = taskDoor(START_PATH, (request, url) => serviceDoor()(request, { url } as never))


/**
 * The shared conformance's steps (`agent-conformance.feature`, protocol 2.200.0), with the options this module's
 * conformance test passed `expectAgentConformance`. Nothing is made until the first scenario needs it.
 */
export const conformanceSteps = agentConformanceSteps(async () => {
  const { tasks, ...options } = fixture.options({
    ...fixtureModule.conformance,
    start: startThroughTheDoor, resume: resumed, heldToReading,
    reportWithinMs: 30_000,
  })
  const { tasks } = options
  if (!tasks) throw new Error('The agent.tasks scenarios require a task fixture')
  return { ...options, tasks }
})

/** What the conformance's run needs around it: the folders it made go, and this module's doors on a port (when it has any). */
export function conformanceHooks(): void {
  afterAll(fixture.cleanup)
  hookServer(beforeAll, afterAll, () => createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let body: Record<string, unknown> | null = null
        try {
          body = text ? (JSON.parse(text) as Record<string, unknown>) : null
        } catch {
          body = null
        }
        void answer(request.method ?? 'GET', url.pathname, url.searchParams, body, String(request.headers['x-module-ticket'] ?? '')).then((reply) => response.writeHead(reply?.status ?? 404).end())
      })
    }), theRuns)
}
