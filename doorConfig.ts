import { randomBytes } from 'node:crypto'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ID } from './manifest.ts'
import { LAUNCH_SECRET_ENV } from 'kehikot-module-protocol/serve'
import { sessionDoors, type SessionDoor, configRemover } from 'kehikot-agent-kit/serve/host-place'
export { hostChangesOf, kehikkoSkillsOf, onStartingHost, type DoorsAsked, type ModuleOn, type SessionDoor, type HostPlace } from 'kehikot-agent-kit/serve/host-place'

/**
 * A session's Kehikot doors, each carrying its place (protocol 2.4.0).
 *
 * When this module starts or resumes a conversation it asks the host for the
 * doors the session should have — the host's own and those of the modules on
 * the place's kehikko — with the conversation's token on every URL
 * (`?kehikot-place=<token>`), and hands them to Vibe for that one
 * process in `VIBE_MCP_SERVERS` (`doorEnv`). Every door the session calls then knows
 * which conversation is calling, and answers from this module's record of it
 * (`/api/kehikot/place`), whatever the person has switched the screen to.
 *
 * ## The names
 *
 * Each door goes under the name the person's agent config ALREADY uses for it
 * (the host reads that), so the session's entry replaces theirs by name — no
 * second copy of the same tools — and the person's other servers are kept. A door the person never connected is
 * added under the name the container's plug would give it.
 */

/** The name this module's own door goes under in a session's config when the host did not hand it (`withOwnDoor`): the one the notes name. */
export const OWN_DOOR = 'kehikko-vibe'
export const { withOwnDoor, hostOrigins, launchKey, hostDoors, hostPlace } = sessionDoors(ID, OWN_DOOR, () => process.env)
export const removeConfig = configRemover(rmSync)
export const freshToken = (): string => randomBytes(32).toString('base64url')

/** A door's name as Vibe takes one for an MCP server: letters, digits, `_` and `-` (`normalize_mcp_server_name`). */
export function serverName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 64) || 'kehikot'
}

/** The variable Vibe reads its MCP servers from, over the person's `config.toml` (its `VIBE_<KEY>` layer). */
export const MCP_ENV = 'VIBE_MCP_SERVERS'

/**
 * The environment that gives one Vibe process these doors: `VIBE_MCP_SERVERS`, a JSON list of
 * `{ name, transport, url }`. Vibe reads `VIBE_<KEY>` variables as a configuration layer above the
 * person's `config.toml` and merges `mcp_servers` with theirs by name (`WithUnionMerge(merge_key=
 * "name")` in Vibe 3.0.4's schema): a door under a name the person also uses replaces that one for
 * this process; their other servers are kept. Nothing is written.
 *
 * A Kehikot door is streamable HTTP (`streamable-http` in Vibe's words); an `sse` one is Vibe's
 * plain `http`. When the person's own environment already says `VIBE_MCP_SERVERS`, theirs are kept
 * too, under ours by name.
 *
 * ## The token is in the environment
 *
 * The door's address carries the place token. It travels in this process's environment, which is
 * not listed like its arguments are. The token is a pointer, not a credential (protocol 2.4.0,
 * `PLACE_PARAM`): it names one conversation's record and grants nothing a call could not do by
 * naming the place.
 *
 * ## The launch key is named, not written
 *
 * A host that keeps a launch secret (protocol 2.148.0) answers a door only with it, as the bearer
 * token. Each door says where Vibe finds it — `api_key_env: "KEHIKOT_LAUNCH_SECRET"`, sent as
 * `Authorization: Bearer {token}` (`api_key_header`, `api_key_format`; Vibe's MCP servers
 * documentation) — and the session runs with this module's environment (`personEnv` keeps the
 * variable). Without a secret (an older host) the doors are as they were.
 */
export function doorEnv(doors: readonly SessionDoor[], env: NodeJS.ProcessEnv = {}, secret: string | null = launchKey()): Record<string, string> {
  const seen = new Set<string>()
  const servers: Record<string, unknown>[] = []
  const key = secret ? { api_key_env: LAUNCH_SECRET_ENV, api_key_header: 'Authorization', api_key_format: 'Bearer {token}' } : {}
  for (const door of doors) {
    const name = serverName(door.name)
    if (seen.has(name)) continue
    seen.add(name)
    servers.push({ name, transport: door.transport === 'sse' ? 'http' : 'streamable-http', url: door.url, ...key })
  }
  if (!servers.length) return {}
  let theirs: unknown = null
  try {
    theirs = env[MCP_ENV] ? JSON.parse(env[MCP_ENV]!) : null
  } catch {
    theirs = null
  }
  const kept = Array.isArray(theirs) ? theirs.filter((one): one is Record<string, unknown> => !!one && typeof one === 'object' && typeof (one as { name?: unknown }).name === 'string' && !seen.has((one as { name: string }).name)) : []
  return { [MCP_ENV]: JSON.stringify([...kept, ...servers]) }
}

/** Where a session's folders are kept: this user's temporary folder, readable by this user alone. */
export function configDirOf(base = tmpdir()): string {
  return join(base, `kehikot-vibe-${process.getuid?.() ?? 'user'}`)
}
