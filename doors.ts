import { hostVouches } from 'kehikot-module-protocol/serve'
import { dispatch, hereDoor, deleteOther, projectSettings } from 'kehikot-agent-kit/serve/dispatch'
import { saidVars } from './posting.ts'
import { SETTINGS, SETTINGS_FILE, settingIssue } from './settings.ts'
import { TICKET, theRuns } from './live.ts'
import { DELIVER_PATH, ID, VERSION } from './manifest.ts'
import { isKehikkoKey, readPlaceKey } from './place.ts'
import { PROGRAM } from './program.ts'
import { PLACE_TOKEN, WHERE, assign, detach, rename, projectRoot, readSettings, rekey, writeSettings } from './record.ts'
import { here } from './here.ts'
import { skillAt } from './skills.ts'
import { hostCheck, ok, bad } from './doorProtocol.ts'
import { mcp } from './sessionTools.ts'
import { listing } from './sessionListing.ts'
import { deletePort } from './sessionDeletion.ts'
export { type Row, type Listing, contextSaid, runOf, ordered, listing, lookedIn } from './sessionListing.ts'
export { MANIFEST, servingAt, ours, MOST_READ, hostCheck, BUILD } from './doorProtocol.ts'
export { deletePort } from './sessionDeletion.ts'
export { TICKET }

const { settings, save } = projectSettings({
  ID, TICKET, SETTINGS, SETTINGS_FILE, projectRoot, hostCheck, readSettings, writeSettings, settingIssue, theRuns,
  vouch: (pass, about) => hostVouches(pass, about, { env: process.env }),
  empty: 'say which setting changes: resumeCutOff, model or agent',
})

export const { answer, stream } = dispatch({
  ID, VERSION, WHERE, TICKET, PLACE_TOKEN, DELIVER_PATH, settings, skillAt, mcp,
  theRuns, saidVars, listing, isKehikkoKey, rekey, readSettings, projectRoot,
  isId: id => PROGRAM.isId(id), readPlaceKey, assign, detach, rename,
  validateReplacement: true, refreshOnDetach: true,
  deleteConversation: deleteOther(deletePort),

  here: hereDoor({ program: PROGRAM, here, theRuns, hostCheck, fromRun: run => theRuns().conversationOfRun(run) }),

  state({ session, ticket, event, thread, agent }) {
    return theRuns().heard(session, ticket, event, thread, agent)
  },

  async context(query, _body, ticket) {
    return theRuns().context(query.get('event') ?? '', (query.get('session') ?? '').slice(0, 64), ticket)
  },

  deliver: async (_project, knock) => (await theRuns().delivery?.tick(knock.sessions)) ?? 0,

  async pageDoor(method, path, query, body, ticket) {
    if (path === '/api/standalone' && method === 'GET') {
      const id = (query.get('session') ?? '').slice(0, 64)
      if (!PROGRAM.isId(id)) return bad('that is not a session id')
      const found = await theRuns().standaloneOf(id, query.get('projectPath') || null)
      return found ? ok({ ok: true, ...found }) : bad('No conversation by that id is running here or recorded in a project.', 404)
    }
    return save(method, path, query, body, ticket)
  },
})
