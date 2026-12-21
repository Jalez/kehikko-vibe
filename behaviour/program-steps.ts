import { metaOf } from '../program.ts'
import { sessionEnv, sessionFlags, settingsOf } from '../settings.ts'
import { contextOf, gaugeOf } from '../meter.ts'
import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'

import { placeKey } from '../place.ts'
import { assign, disconnect, isDetached, ownOf, readPlaces } from '../record.ts'
import type { VibeWorld } from './world.ts'
import { rows } from '../dev/rows.ts'
import { PROGRAM, approvalPolicies } from '../program.ts'
import { skillsText } from '../skills.ts'

// CLI arguments and host controls are observable without opening an account.
export class ProgramWorld {
  id = ''
  args: string[] = []
  events: string[] = []
  controls: (typeof rows)[number] = rows[0]!
  text = ''
  async end() {
    this.events.length = 0
    this.args.length = 0
  }
}

const launchSteps = defineSteps<ProgramWorld>(step => {
  // Start and resume the selected conversation
  step("a new Vibe conversation", w => {
    w.id = PROGRAM.newId()
    expect(PROGRAM.isId(w.id)).toBe(true)
  })
  step("I start Auth", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', 'Fix login')
  })
  step("the initial launch uses the Vibe start arguments", w => {
    expect(w.args).toEqual(['Fix login'])
  })
  step("I reopen the recorded conversation", w => {
    w.args = PROGRAM.resume(w.id, 'Auth')
  })
  step("the launch selects its exact session", w => {
    expect(w.args).toEqual(['--resume', w.id])
  })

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
  // Read the invocation rule for a manual skill
  step("a module offers a manual skill", w => {
    w.text = 'show-plan'
  })
  step("the session notes list it", w => {
    w.text = skillsText([{ name: w.text, description: 'Read the plan', implicit: false, state: 'callable', by: 'Plans', module: 'plans' }])!
  })
  step("I see the command and who may invoke it", w => {
    expect(w.text).toContain('/show-plan')
    expect(w.text).toContain('Read the plan Only when the person types it.')
  })

  // Keep an ambiguous brief out of command parsing
  step("I start with the brief resume", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', 'resume')
  })
  step("the brief is delivered as task text", w => {
    expect(w.args).toEqual(['Task: resume'])
  })
})

const controlSteps = defineSteps<ProgramWorld>(step => {
  // Choose another conversation and control context
  step("the introduction is open beside a build conversation", w => {
    w.controls = rows[0]!
  })
  step("I inspect the conversation menu", w => {
    const menu = w.controls.header.find(item => item.id === 'conversation')
    if (menu?.kind !== 'switch') throw Error('Missing chooser')
    w.args = menu.options.map(option => option.label)
  })
  step("I can switch, start or disconnect and inspect the notes", w => {
    expect(w.args).toEqual(['Write the intro', 'Fix the build', 'New conversation', 'Disconnect this conversation'])
    expect(w.controls.header).toContainEqual(expect.objectContaining({ id: 'told' }))
  })
  step("I can compact while clearing requires confirmation", w => {
    expect(w.controls.footer).toContainEqual(expect.objectContaining({ id: 'compact' }))
    expect(w.controls.footer).toContainEqual(expect.objectContaining({ id: 'clear', confirm: true }))
  })

  // Connect an unplaced conversation
  step("a new conversation, not connected yet", w => {
    w.controls = rows.find(row => row.name === 'a new conversation, not connected yet')!
  })
  step("I inspect the footer", w => {
    w.args = w.controls.footer.map(item => item.id)
  })
  step("the footer offers copy-here", w => {
    expect(w.controls.footer.find(item => item.id === 'copy-here')).toMatchObject({ copy: { plain: '/kehikot-here' } })
  })

  // Recover after the project moves
  step("the session ended, its folder renamed", w => {
    w.controls = rows.find(row => row.name === 'the session ended, its folder renamed')!
  })
  step("the footer offers restart-moved and dismiss-moved and resume", w => {
    expect(w.args).toEqual(expect.arrayContaining(["restart-moved", "dismiss-moved", "resume"]))
  })

  // Inspect a failed installation and retry
  step("nothing connected, the program missing", w => {
    w.controls = rows.find(row => row.name === 'nothing connected, the program missing')!
  })
  step("the footer offers install-log and try-again", w => {
    expect(w.args).toEqual(expect.arrayContaining(["install-log", "try-again"]))
  })
})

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

export const programSteps = [...launchSteps, ...skillAndPromptSteps, ...controlSteps, ...projectSteps]

const auth = { epic: 'auth', parts: [], kehikko: { key: 'k1a2b3c4' }, kehikkoName: 'Development' }

function record(project: string) {
  const result = readPlaces(project)
  if (!result.ok) throw Error(result.error)
  return result.value
}

export const connectionSteps = defineSteps<VibeWorld>(step => {
  step('I disconnect the own conversation in Auth', w => {
    const id = ownOf(record(w.project), placeKey(auth))
    if (!id) throw Error('Auth has no conversation')
    const result = disconnect(w.project, id)
    if (!result.ok) throw Error(result.error)
  })
  step('Auth has no owner and the disconnected session is kept', w => {
    const places = record(w.project)
    expect(ownOf(places, placeKey(auth))).toBeNull()
    expect(Object.keys(places.sessions).filter(id => isDetached(places, id))).toHaveLength(1)
  })
  step('I reconnect the detached session as the own conversation', w => {
    const places = record(w.project)
    const id = Object.keys(places.sessions).find(id => isDetached(places, id))
    if (!id) throw Error('Missing detached conversation')
    const result = assign(w.project, auth, id, { own: true })
    if (!result.ok) throw Error(result.error)
    expect(isDetached(result.value, id)).toBe(false)
  })
})
