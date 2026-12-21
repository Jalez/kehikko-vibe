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
  const entryOf = (projectPath: string, id: string) => {
    const read = readPlaces(projectPath)
    return read.ok && Object.hasOwn(read.value.sessions, id) ? read.value.sessions[id]! : undefined
  }
  const left = async (_projectPath: string, id: string) => {
    const file = await recordFile('', id)
    return { removed: [], left: file ? [dirname(file)] : [] }
  }
  return {
    program: 'Vibe',
    place(projectPath, key) {
      const read = readPlaces(projectPath)
      if (!read.ok) return null
      return { sessions: sessionsAt(read.value, key), own: ownOf(read.value, key) }
    },
    async title(projectPath, id) {
      const one = entryOf(projectPath, id)
      const kept = theRuns().find(id)?.label || one?.title || one?.label
      if (kept) return kept
      /* Connected from elsewhere: what Vibe calls it. */
      return (await PROGRAM.sessions(projectPath, [id])).find((said) => said.id === id)?.label ?? ''
    },
    doing(projectPath, id) {
      const state = theRuns().find(id)?.state ?? null
      const one = entryOf(projectPath, id)
      if (state === 'working' || (state === null && (one?.working || one?.stated?.state === 'working'))) return 'working'
      if (state === 'needs-you' || (state === null && one?.stated?.state === 'needs-you')) return 'needs-you'
      return null
    },
    decisionWaiting: (projectPath, id) => Boolean(entryOf(projectPath, id)?.decision),
    wouldForget: left,
    disconnect: (projectPath, id) => {
      const written = disconnect(projectPath, id)
      return written.ok ? { ok: true } : written
    },
    forget: left,
  }
}
