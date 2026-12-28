import { restartMarker } from 'kehikot-agent-kit/record/restart-marker'

export { stableAddress, writeKeptGuards, readKeptGuards } from 'kehikot-agent-kit/record/restart-marker'

/**
 * A session that outlived a restart of Kehikot (or of this module) and the tools it lost.
 *
 * When Kehikot restarts, the host and every module go away for a while. A session that keeps
 * running has its MCP servers unreachable until they are back, and an agent that sees the work
 * queue's tool fail tends to run the heavy command itself. Vibe opens a fresh connection to an HTTP MCP server
 * for every call and keeps the tools it listed, so its tools usually come back by themselves once
 * Kehikot does; still, at the first hook call this module answers after it started again, the
 * session is told once (`restartNote` in workQueue.ts): the tools may fail for a while, the shell path
 * that does the same — the run line of the work queue the host names, when there is one — and how the
 * person refreshes them.
 *
 * Vibe has no hook at a prompt, so "since its last turn" is a marker beside what the session was told
 * (`restartedSince`): this process's start, written at every hook call that asks what to tell it.
 * Another start's marker means this module restarted in between, and so its door, and Kehikot's,
 * were away.
 */
export const { BOOT, restartedSince } = restartMarker()
