import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { hereSkill, launchKeyFile as keyFor, type ConvertedSkill, convertSkill } from 'kehikot-agent-kit/serve/skill-templates'
import { join } from 'node:path'
import { PREFERRED_PORT } from './manifest.ts'

/**
 * The skills a Vibe session started here is given, in Vibe's own format, and the session's folder.
 *
 * ## Vibe's skills, as found (3.0.4, its docs "Skills" and its source)
 *
 * A Vibe skill is the open Agent Skills format, the same as Claude Code's: a folder with a
 * `SKILL.md` whose front matter has `name` and `description`, and Vibe's own `user-invocable`
 * (default true: the skill is a `/name` slash command) and `disable-model-invocation` (true: only
 * the person runs it). Vibe finds skills in `skill_paths`, the project's `.vibe/skills/` and
 * `.agents/skills/` (trusted folders only), and `~/.vibe/skills/` and `~/.agents/skills/`.
 *
 * ## So, in a folder of the session's own
 *
 * A folder given with `--add-dir` is trusted for that session and read like a project root
 * (`HarnessFilesManager.project_roots` in Vibe's source): its `.vibe/skills/` holds skills, its
 * `.vibe/hooks.toml` hooks, and its `AGENTS.md` is put in the session's instructions. So every
 * skill a session is given is written into its own folder (`sessionKit`), 0700 under this user's
 * temporary folder, and goes with it (`removeKit`). Nothing is written in `~/.vibe`,
 * `~/.agents` or the project, and no other conversation ever sees these skills.
 *
 * The session is told its skills at its start (`skillsText`, in its `AGENTS.md`): each a `/name`
 * it can be asked to run, and what was not given and why.
 *
 * ## Which skills
 *
 * This module's own (`kehikot-here`), every skill of every module on the session's kehikko (those
 * whose door the host gave it), read at that module's origin, and the skills the host keeps for
 * every conversation (`everywhere`, protocol 2.23.0). A kehikko-bound skill (protocol 2.12.0,
 * `needs`) only when every need is met by a module on the kehikko — judged on their manifests
 * (protocol 2.21.0). A name a skill of the person's already has (in `~/.vibe/skills`,
 * `~/.agents/skills` or the project's `.vibe/skills` or `.agents/skills`) is not given.
 *
 * And first of all, the skills the person wrote for the session's kehikko (protocol 2.53.0), as the
 * host hands them: each written as it comes, so a name the person chose for the kehikko is theirs
 * over any module's. The session's notes list them under their own heading (the protocol's
 * `sessionNotes`), not among the `/name` entries here; one added after the session started, or one
 * a skill of the person's own by the same name hides, is said there with the host's tool to read it.
 *
 * ## Written for Claude Code, given to Vibe
 *
 * The modules' skills are written for Claude Code, which fills some things in when a skill loads
 * that Vibe does not (`forVibe`): a `` !`command` `` line, which Claude Code runs before the model
 * reads the skill, becomes an instruction to run that command first; `$ARGUMENTS` is said to be what
 * the person typed after the skill's name; `${CLAUDE_SESSION_ID}` has no Vibe counterpart (Vibe
 * sets no variable naming the conversation) and is said to be unknown; Claude Code's own front
 * matter (`allowed-tools`, `argument-hint`, …) goes. `/name` stays `/name`: Vibe's slash command.
 */

/** This module's own skill templates: `plugin/skills/<name>/SKILL.md`, with the origin filled in. */
export const PLUGIN_DIR = join(import.meta.dirname, 'plugin')

export const launchKeyFile = (env: Record<string, string | undefined> = process.env) => keyFor(env)
export { ORIGIN_SLOT, VERSION_SLOT, LAUNCH_KEY_SLOT } from 'kehikot-agent-kit/serve/skill-templates'

export const { serveFrom, servedOrigin, skillTemplate, fill, skillText, skillDeclarations, skillAt, isSkillPath } = hereSkill(PREFERRED_PORT, 'Type /kehikot-here in a Vibe conversation started in Kehikot to move that conversation to the kehikko on screen.', {
  read: name => readFileSync(join(PLUGIN_DIR, 'skills', name, 'SKILL.md'), 'utf8'),
  sha256: text => createHash('sha256').update(text).digest('hex'),
  onOrigin: origin => { served = origin },
  launchKey: launchKeyFile,
})
export let served = servedOrigin()

export type VibeSkill = ConvertedSkill

export function forVibe(text: string, name: string, personOnly = false): VibeSkill {
  return convertSkill(text, name, {
    provider: 'Vibe',
    source: 'Claude Code',
    sessionSlot: '${CLAUDE_SESSION_ID}',
    session: 'UNKNOWN-SESSION',
    personOnly,
    disableInFront: true,
    missingSession: '`UNKNOWN-SESSION` below stands where Claude Code would have put its session id; Vibe has none to give, so tell the person this skill needs one and stop if a command depends on it.',
    command: 'Run this command first, with your shell tool, before going on (Claude Code runs it when the skill loads; Vibe does not). It talks to Kehikot on this computer, at 127.0.0.1. What it prints is what stands here:',
  })
}
