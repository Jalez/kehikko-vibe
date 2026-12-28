import { hereWords, moduleHere, type HereNeeds as Needs, recordedFolder } from 'kehikot-agent-kit/serve/here'

import { freshToken } from './doorConfig.ts'
import { placeOf, projectIdAt, rememberPlaced, type Showing } from './live.ts'
import { ID } from './manifest.ts'
import { placeKey } from './place.ts'
import { placeSpace } from './spaces.ts'
import { folderOfRecord, type Program } from './program.ts'
import * as record from './record.ts'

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

export type HereNeeds = Needs<Program, Showing, NodeJS.ProcessEnv>

export function here(id: string, say: string, needs: HereNeeds): Promise<string> {
  return moduleHere<record.NamedPlace, record.Places['places'][string], record.Places>(id, say, needs, {
    words: hereWords('/kehikot-here', 'Vibe', 'a'),
    where: (one) => recordedFolder(one, needs, folderOfRecord),
    module: ID, record, freshToken, projectIdAt, rememberPlaced, placeOf, placeKey, placeSpace,
  })
}
