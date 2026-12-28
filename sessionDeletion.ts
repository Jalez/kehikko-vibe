import { retainedRecord, sessionDeletion } from 'kehikot-agent-kit/serve/session-deletion'
import { dirname } from 'node:path'
import { type DeletePort } from 'kehikot-agent-kit/serve/delete-extra'
import { theRuns } from './live.ts'
import { PROGRAM, recordFile } from './program.ts'
import { disconnect, ownOf, readPlaces, sessionsAt } from './record.ts'

/**
 * What Delete needs of this module: the record, what is running, and Vibe's own record of the conversation.
 * Vibe's command line has no command that deletes a saved session, so Delete takes it off the place and out of this
 * module's record of the place, and leaves its folder where Vibe keeps it (`unified/<id>`), and says so.
 */
export function deletePort(): DeletePort {
  return sessionDeletion({
    program: 'Vibe',
    readPlaces, sessionsAt, ownOf,
    find: id => theRuns().find(id),
    sessions: (path, ids) => PROGRAM.sessions(path, ids),
    disconnect,
    ...retainedRecord(async (_projectPath, id) => {
      const file = await recordFile('', id)
      return file ? [dirname(file)] : []
    }),
  })
}
