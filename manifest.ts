import { adoption, agentManifest, conversationHelp, DELIVER_PATH, terminalGuidance } from 'kehikot-agent-kit/serve/module'
import pkg from './package.json'
import { SETTINGS } from './settings.ts'
import { EVENTS } from './events.ts'
import { ID, NOTICES } from './ids.ts'
import intro from './intro.json'

export { ID, NOTICES, DELIVER_PATH }
export const VERSION: string = pkg.version
export const PREFERRED_PORT = 8140
export const ADOPT = adoption('/')
export const HELP = conversationHelp('Vibe', '/')

export const MANIFEST = agentManifest({
  id: ID, version: VERSION, intro, notices: NOTICES, events: EVENTS, settings: SETTINGS, help: HELP,
  name: 'Vibe', display: 'Vibe', program: 'Mistral Vibe', icon: 'lucide:zap',
  summary: 'A terminal holding the Mistral Vibe session that belongs to this space and this kehikko.',
  agentSays: 'The person keeps a Mistral Vibe session for each place here. Call `sessions` on kehikko-vibe before starting work one of them may already hold; you cannot type into one.',
  guidance: terminalGuidance('a Mistral Vibe CLI'),
  agentSessions: { loadsSkills: true, installsSkills: true, skillPrefix: '/' },
  reads: 'Mistral Vibe runs with its shell, edit, write_file and task tools disabled, on every start and resume; it reads files and searches; its Kehikot doors list it only tools that read.',
  delivery: { name: 'Mistral Vibe', program: 'Vibe' },
  adopt: ADOPT,
})
