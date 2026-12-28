import { randomBytes } from 'node:crypto'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { hostPlace as lookup, type DoorsAsked, type HostPlace, type SessionDoor } from 'kehikot-agent-kit/serve/host-place'
export { hostChangesOf, kehikkoSkillsOf, onStartingHost, type DoorsAsked, type HostPlace, type ModuleOn, type SessionDoor } from 'kehikot-agent-kit/serve/host-place'
import { LAUNCH_SECRET_ENV, askedHosts, launchKeyOf, loopbackOrigin, doorUrl } from 'kehikot-module-protocol/serve'

import { ID } from './manifest.ts'
import { PLACE_TOKEN } from './record.ts'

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

/**
 * A session's doors with this module's own among them, carrying the session's token
 * (Jalez/kehikko-claude#80). The notes tell a session to end its turns, and to message, on this
 * module's door. When the host handed no doors (none answered at the start) or left this module's
 * out, the session connected the person's own entry for it instead, which carries no token and so
 * lists no message tools, while its hook (which does carry the token) said it could message. So this
 * module adds its own door, at the starting host's stable address, when the host's list has none of this module's; the
 * host's own is kept when it handed one (it may be on the module's stable address). Null port or a
 * token that is not one: the doors as they were.
 */
export function withOwnDoor(doors: readonly SessionDoor[] | null, host: string | null, token: string): SessionDoor[] | null {
  if (doors?.some((door) => door.module === ID)) return [...doors]
  if (!host || !loopbackOrigin(host) || !PLACE_TOKEN.test(token)) return doors ? [...doors] : null
  /* On the stable address of the host that started this module (protocol 2.95.0): never this module's own port, which a restart onto a taken one moves. */
  const own: SessionDoor = { module: ID, name: OWN_DOOR, url: doorUrl(host, ID, token), transport: 'http' }
  return [...(doors ?? []).filter((door) => door.name !== OWN_DOOR), own]
}

/** A token for a conversation: 32 random bytes, URL-safe. */
export const freshToken = (): string => randomBytes(32).toString('base64url')

/** The hosts a session's place is asked of: the host that started this module alone, when it said so (`askedHosts`, protocol 2.95.0). */
export function hostOrigins(env: Record<string, string | undefined> = process.env): string[] {
  return askedHosts(env)
}

export function launchKey(env: Record<string, string | undefined> = process.env): string | null {
  return launchKeyOf(askedHosts(env)[0], env)
}

/**
 * Ask the host for a session's doors and the modules on its kehikko (`POST /host/place`). Null
 * when no host answers or it refuses. Asked again with the same token, it is the kehikko as it is
 * now: what `context.ts` tells a running session changed.
 */
export async function hostPlace(asked: DoorsAsked, options: { env?: Record<string, string | undefined>; fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<HostPlace | null> {
  return lookup(ID, asked, { ...options, env: options.env ?? process.env })
}

export async function hostDoors(asked: DoorsAsked, options: Parameters<typeof hostPlace>[1] = {}): Promise<SessionDoor[] | null> {
  return (await hostPlace(asked, options))?.doors ?? null
}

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

export function removeConfig(file: string | null): void {
  if (!file) return
  try {
    rmSync(file, { force: true })
  } catch {
    /* Gone already. */
  }
}
