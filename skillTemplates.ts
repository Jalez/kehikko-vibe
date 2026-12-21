import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { skillPath, skillTextIssue, type ModuleSkill } from 'kehikot-module-protocol'
import { askedHosts, launchSecretFile, originFor, preferred } from 'kehikot-module-protocol/serve'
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

export const ORIGIN_SLOT = '{{origin}}'
export const VERSION_SLOT = '{{version}}'
/**
 * Where the host's launch key file goes (protocol 2.152.0, `launchSecretFile`): `/kehikot-here`'s curl
 * reads the key from it into its `Authorization` header (`--variable`/`--expand-header`), so the key
 * is never in the skill, in argv, or printed. The file is the host's, 0600; nothing here reads or copies it.
 */
export const LAUNCH_KEY_SLOT = '{{launchKey}}'

/** The launch key file of the host this module answers to: the one that started it, else the first it would ask. */
export function launchKeyFile(env: Record<string, string | undefined> = process.env): string {
  const file = launchSecretFile(askedHosts(env)[0], env)
  /* The path sits in single quotes in the skill: one that holds a quote is left out (curl then says it cannot read it). */
  return file && !file.includes("'") ? file : ''
}

interface Offered {
  name: string
  summary: string
}

const OFFERED: readonly Offered[] = [
  {
    name: 'kehikot-here',
    summary: 'Type /kehikot-here in a Vibe conversation started in Kehikot to move that conversation to the kehikko on screen.',
  },
]

const LOOPBACK_ORIGIN = /^http:\/\/127\.0\.0\.1:\d{1,5}$/

export let served = originFor(preferred(PREFERRED_PORT))

/** Say the origin this process is really on (`http://127.0.0.1:<port>`). Refuses anything else. */
export function serveFrom(origin: string): void {
  if (!LOOPBACK_ORIGIN.test(origin)) throw new Error(`not a loopback origin: ${JSON.stringify(origin)}`)
  served = origin
}

export const servedOrigin = (): string => served

export function skillTemplate(name: string): string | null {
  if (!OFFERED.some((one) => one.name === name)) return null
  return readFileSync(join(PLUGIN_DIR, 'skills', name, 'SKILL.md'), 'utf8')
}

const sha12 = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12)

export function fill(template: string, origin: string, launchKey: string = launchKeyFile()): { text: string; version: string } {
  const placed = template.replaceAll(ORIGIN_SLOT, origin).replaceAll(LAUNCH_KEY_SLOT, launchKey)
  const version = sha12(placed)
  return { text: placed.replaceAll(VERSION_SLOT, version), version }
}

export function skillText(name: string, origin = served): string | null {
  const template = skillTemplate(name)
  return template === null ? null : fill(template, origin).text
}

/**
 * This module's skills, with their versions: the manifest's `declares.skills` (doors.ts). Written
 * for Vibe, and the manifest says this module installs them itself (`installsSkills`, protocol
 * 2.23.0), so a host shows them and installs none of them for Claude Code. A session started here
 * is given them; one started elsewhere has them when the host keeps them for every conversation.
 */
export function skillDeclarations(origin = served): ModuleSkill[] {
  return OFFERED.map((one) => ({ name: one.name, summary: one.summary, version: fill(skillTemplate(one.name)!, origin).version }))
}

export function skillAt(path: string): { name: string; text: string } | null {
  for (const one of OFFERED) {
    if (skillPath(one.name) !== path) continue
    const text = skillText(one.name)
    if (text === null || skillTextIssue(text, one.name)) return null
    return { name: one.name, text }
  }
  return null
}

export const isSkillPath = (path: string): boolean => OFFERED.some((one) => skillPath(one.name) === path)

/* ------------------------------------------------------------------------ *
 * A Claude Code skill, said for Vibe
 * ------------------------------------------------------------------------ */

/** What a skill is, once it is Vibe's: its text, and what its list entry says. */
export interface VibeSkill {
  name: string
  description: string
  /** False when the skill is only for the person to run (`disable-model-invocation: true`). */
  implicit: boolean
  text: string
}

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

/** The front matter's simple `key: value` lines; a quoted value is unquoted. */
function frontOf(text: string): { fields: Map<string, string>; body: string } {
  const match = FRONT.exec(text)
  const fields = new Map<string, string>()
  if (!match) return { fields, body: text }
  for (const raw of match[1]!.split(/\r?\n/)) {
    const said = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(raw)
    if (!said) continue
    let value = said[2]!.trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length > 1) {
      try {
        value = JSON.parse(value) as string
      } catch {
        value = value.slice(1, -1)
      }
    } else if (value.startsWith("'") && value.endsWith("'") && value.length > 1) value = value.slice(1, -1).replaceAll("''", "'")
    fields.set(said[1]!.toLowerCase(), value)
  }
  return { fields, body: text.slice(match[0].length) }
}

/** A YAML double-quoted scalar. */
const yamlString = (text: string): string => JSON.stringify(text.replace(/[\r\n]+/g, ' '))

const LOADED_COMMAND = /^!`([^`]+)`\s*$/gm

/**
 * A skill written for Claude Code, as Vibe is given it (see "Written for Claude Code, given to
 * Vibe" above). Pure. A text that has none of Claude Code's own syntax is the same text with
 * Vibe's front matter.
 */
export function forVibe(text: string, name: string, personOnly = false): VibeSkill {
  const { fields, body } = frontOf(text)
  const implicit = !personOnly && fields.get('disable-model-invocation')?.toLowerCase() !== 'true'
  const description = (fields.get('description') ?? '').slice(0, 1000)
  let said = body
  const session = said.includes('${CLAUDE_SESSION_ID}')
  said = said.replaceAll('${CLAUDE_SESSION_ID}', 'UNKNOWN-SESSION')
  let commands = 0
  said = said.replace(LOADED_COMMAND, (_line, command: string) => {
    commands += 1
    return [
      'Run this command first, with your shell tool, before going on (Claude Code runs it when the skill loads; Vibe does not). It talks to Kehikot on this computer, at 127.0.0.1. What it prints is what stands here:',
      '',
      '```sh',
      command,
      '```',
    ].join('\n')
  })
  const notes: string[] = []
  if (said.includes('$ARGUMENTS')) notes.push(`\`$ARGUMENTS\` below is whatever the person wrote after \`/${name}\` (nothing, when they wrote nothing). Put their words in its place, quoted for the shell, in any command you run from this skill.`)
  if (commands) notes.push('A fenced command that says to run it first stands where Claude Code would have put its output: run it, then read on.')
  if (session) notes.push('`UNKNOWN-SESSION` below stands where Claude Code would have put its session id; Vibe has none to give, so tell the person this skill needs one and stop if a command depends on it.')
  if (!implicit) notes.push(`Only the person runs this skill, by typing \`/${name}\`. Never use it on your own.`)
  const front = ['---', `name: ${name}`, `description: ${yamlString(description)}`, ...(implicit ? [] : ['disable-model-invocation: true']), '---', ''].join('\n')
  const note = notes.length ? `> For Vibe: ${notes.join(' ')}\n\n` : ''
  return { name, description, implicit, text: `${front}${note}${said.replace(/^\s*\n/, '')}` }
}
