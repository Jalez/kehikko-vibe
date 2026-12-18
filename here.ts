
import { issuePlaceToken } from 'kehikot-module-protocol/serve'
import { answerHere } from 'kehikot-agent-kit/serve/here'

import { freshToken } from './doorConfig.ts'
import { placeOf, projectIdAt, rememberPlaced, type Showing } from './live.ts'
import { ID } from './manifest.ts'
import { placeKey } from './place.ts'
import { placeSpace } from './spaces.ts'
import { folderOfRecord, type Program } from './program.ts'
import { assign, disconnect, homeOf, isDetached, ownOf, projectRoot, readPlaces, tokenFor, type NamedPlace, type Places } from './record.ts'

/**
 * `/kehikot-here`: a person types it in a Vibe conversation, and that conversation is
 * assigned to the kehikko they have on screen.
 *
 * A conversation started from a Vibe container does not need it: it is filed under the place it
 * was started at by itself, the same way (`autoFile` in context.ts). `/kehikot-here` is for one
 * started anywhere else, and for moving one.
 *
 * ## Why a skill can, where the MCP door cannot
 *
 * Vibe never tells an MCP server which conversation is calling, and sets no variable naming it in
 * the commands it runs. A session this module started has the run's own id in its environment
 * (`KEHIKOT_TELL_SESSION`): the skill (`plugin/skills/kehikot-here/SKILL.md`, in Vibe's format) has
 * the model run one `curl` to `POST /api/here?run=$KEHIKOT_TELL_SESSION&say=<words>` on this
 * module's port, and the door takes the conversation that run is on (`conversationOfRun`). Its
 * `disable-model-invocation: true` keeps the model from using it unasked. A Vibe conversation
 * started outside Kehikot has no run, and is not given the skill either (skills.ts).
 *
 * ## What the door believes, and what it does not
 *
 * Anything on this machine can reach the door without a ticket, so the id it is given is a claim.
 * It is believed only for a conversation a Vibe process holds RIGHT NOW (its lease, `active`
 * in program.ts), and only in that conversation's own folder: the folder its record names is the
 * project, and it must be a project the host holds. When that cannot be asked, the record's folder
 * has to be a project this server knows. An id nothing has seen is refused.
 *
 * The target is never guessed: the place a framed page of this module has on screen in that
 * project, with a Vibe container on the open kehikko (`Runs.showingIn`). None, or more than one,
 * is said with the kehikot to choose from (`kehikko: <key>`), and nothing is written.
 *
 * What it can do is what "Assign here" in the container does: file one conversation under one
 * place of its own project, and make it that place's own when it had none or `own` was said. It
 * starts, ends and types nothing, and what it writes is undone the same way as a press.
 *
 * `/kehikot-here off` is the container's "Disconnect this conversation" for a conversation that is
 * on screen in none (one in an outside terminal): it is taken off every place, and stays off until
 * somebody assigns it again.
 */

export interface HereNeeds {
  program: Program
  /** The places pages have on screen in a project, latest first (`Runs.showingIn`). */
  showingIn(projectPath: string): Showing[]
  /** The projects this server knows: where a record is looked for when the program cannot be asked. */
  knownProjects(): string[]
  /**
   * Whether the host holds a folder as a project; `null` when no host answered in time (busy or restarting,
   * Jalez/kehikko#629) — which says nothing about the folder, and is never said as "not a project".
   */
  hostHas(folder: string): Promise<boolean | null>
  /** The record changed under this project: the lists are said again, and the page on `assigned`'s place puts it on screen. */
  told(projectPath: string, assigned?: { key: string; session: string }): void
  env?: NodeJS.ProcessEnv
}

/**
 * Where a conversation is running, as the program says — the folder its record names, for one a
 * Vibe process holds now (its lock file) — or, when that cannot be asked, where its record is.
 */
async function folderOf(id: string, needs: HereNeeds): Promise<{ folder: string; via: 'running' | 'record' } | null> {
  const found = needs.program.find(needs.env)
  if (found.file && (await needs.program.supports(found.file)).lists) {
    const running = await needs.program.active(found.file, needs.env)
    if (running.known) {
      const it = running.active.find((one) => one.session === id)
      return it?.cwd ? { folder: it.cwd, via: 'running' } : null
    }
  }
  /* The program could not be asked. The record's own folder, when that is a project this server
     knows, is the evidence there is. */
  const folder = await folderOfRecord(id, needs.env)
  if (!folder) return null
  const known = needs.knownProjects().filter((project) => project === folder)
  return known.length === 1 ? { folder: known[0]!, via: 'record' } : null
}

/**
 * Do what `/kehikot-here <say>` asks for the conversation `id`, and say what was done in one answer for the
 * person: the agent kit's (`answerHere`), in this module's words, with where this program says the
 * conversation runs (`folderOf`) and this module's record.
 */
export function here(id: string, say: string, needs: HereNeeds): Promise<string> {
  return answerHere<NamedPlace, Places['places'][string], Places>(id, say, {
    words: {
      command: '/kehikot-here',
      aConversation: 'a Vibe conversation',
      aContainer: 'a Vibe container',
      notFound: 'Vibe does not list this conversation as running, and no Kehikot project has its record',
    },
    isId: (one) => needs.program.isId(one),
    where: (one) => folderOf(one, needs),
    projectRoot,
    hostHas: (folder) => needs.hostHas(folder),
    readPlaces,
    showingIn: (project) => needs.showingIn(project),
    placeOf,
    placeKey,
    placeSpace,
    homeOf,
    ownOf,
    isDetached,
    assign: (project, place, one, options) => assign(project, place, one, options),
    disconnect: (project, one) => disconnect(project, one),
    told: (project, assigned) => needs.told(project, assigned),
    issueKey: async (project, one, kehikko) => {
      const token = tokenFor(project, one, freshToken)
      if (!token) return null
      const issued = await issuePlaceToken({ module: ID, token, project, projectId: await projectIdAt(project), kehikko })
      /* So its tell_finished, with this key, finds it (protocol 2.99.0). */
      if (issued) rememberPlaced(token, project)
      return issued ? token : null
    },
  })
}
