import { manualSkillSteps, sessionStepsFor, ProgramScenario, connectionStepsFor, menuStepsFor } from 'kehikot-agent-kit/behaviour/program-steps'
import { metaOf } from '../program.ts'
import { sessionEnv, sessionFlags, settingsOf } from '../settings.ts'
import { contextOf, gaugeOf } from '../meter.ts'
import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'

import { placeKey } from '../place.ts'
import { assign, disconnect, isDetached, ownOf, readPlaces } from '../record.ts'
import { rows } from '../dev/rows.ts'
import { PROGRAM, approvalPolicies } from '../program.ts'
import { skillsText } from '../skills.ts'

// CLI arguments and host controls are observable without opening an account.
export class ProgramWorld extends ProgramScenario<(typeof rows)[number]> {
  constructor() { super(rows[0]!) }
}

const startSteps = sessionStepsFor(expect, 'Vibe', PROGRAM,
  id => PROGRAM.fresh(id, 'Auth', 'Fix login'),
  () => ['Fix login'], id => ['--resume', id],
)

const launchSteps = defineSteps<ProgramWorld>(step => {
  // Prepare without changing the project
  step("the host requests a read-only launch", w => {
    w.args = PROGRAM.readOnly!()
  })
  step("the launch uses the Vibe read-only controls", w => {
    expect(w.args).toEqual(['bash', 'bash_stdin', 'bash_log_file', 'git_bash', 'git_bash_stdin', 'git_bash_log_file', 'powershell', 'powershell_stdin', 'powershell_log_file', 'edit', 'write_file', 'task'].flatMap(tool => ['--disabled-tools', tool]))
  })

  // Follow the turn through a request for help
  step("Vibe reports activity, a request and the end of the turn", w => {
    w.events = ['working', 'blocked', 'done']
  })
  step("the conversation works, needs me and finishes in order", w => {
    expect(w.events.map(event => PROGRAM.signal(event))).toEqual(['working', 'needs-you', 'finished'])
  })

  // Use a supported space setting and fall back on older versions
  step("Vibe advertises smart-approve", w => {
    w.text = '--approval-policy <policy> (smart-approve or accept-edits)'
  })
  step("a space requests smart-approve", w => {
    w.args = PROGRAM.permits!('smart-approve', { policies: approvalPolicies(w.text) })
  })
  step("the requested mode is passed", w => {
    expect(w.args).toEqual(["--approval-policy", "smart-approve"])
  })
  step("an older copy advertises no modes", w => {
    w.text = 'usage'
  })
  step("the launch leaves the program default alone", w => {
    expect(w.args).toEqual([])
  })
})

const skillAndPromptSteps = defineSteps<ProgramWorld>(step => {

  // Keep an ambiguous brief out of command parsing
  step("I start with the brief resume", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', 'resume')
  })
  step("the brief is delivered as task text", w => {
    expect(w.args).toEqual(['Task: resume'])
  })
})

const controlSteps = menuStepsFor(rows, '/kehikot-here', expect)

const projectSteps = defineSteps<ProgramWorld>(step => {
  step("I choose a Vibe model", w => {
    w.text = 'mistral-small'
  })
  step("I start a session with that model", w => {
    w.args = Object.entries(sessionEnv(settingsOf({ model: w.text }))).flat()
  })
  step("only the process model override is supplied", w => {
    expect(w.args).toEqual(['VIBE_ACTIVE_MODEL', 'mistral-small'])
  })

  step("I normally use the ask agent", w => {
    w.text = 'ask'
  })
  step("a space requests smart approval with a second folder", w => {
    w.args = sessionFlags(settingsOf({ agent: w.text }), ['/tmp/docs'], ['--approval-policy', 'smart-approve'])
  })
  step("the extra folder and policy replace the agent selection", w => {
    expect(w.args).toEqual(['--add-dir', '/tmp/docs', '--approval-policy', 'smart-approve'])
  })

  step("I have a Vibe parent session", w => {
    w.id = PROGRAM.newId()
  })
  step("a child record names that parent", w => {
    w.text = JSON.stringify({ snapshot: { session: { id: PROGRAM.newId(), parent_session_id: w.id } } })
  })
  step("it belongs to its parent and is not a personal conversation", w => {
    expect(metaOf(JSON.parse(w.text))).toMatchObject({ parent: w.id, person: false })
  })

  step("a recorded Vibe session", w => {
    w.id = PROGRAM.newId()
  })
  step("Vibe records usage without a total", w => {
    w.text = JSON.stringify({ snapshot: { session: { id: w.id, context_usage: { input_tokens: 800, cached_input_tokens: 600, output_tokens: 200 } } } })
  })
  step("the meter counts input and output once", w => {
    expect(contextOf(gaugeOf(metaOf(JSON.parse(w.text))))?.tokens).toBe(1000)
  })
})

export const programSteps = [...startSteps, ...manualSkillSteps(expect, '/show-plan', skillsText), ...launchSteps, ...skillAndPromptSteps, ...controlSteps, ...projectSteps]

export const connectionSteps = connectionStepsFor(expect, { readPlaces, ownOf, placeKey, disconnect, isDetached, assign })
