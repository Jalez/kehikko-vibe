import { sessionClient, type SessionClient, resumeSettings, type ResumeSettings } from 'kehikot-agent-kit/page/session-client'
import { answered, ask } from 'kehikot-module-protocol/client'

import type { Listing } from '../doors.ts'
import type { ActivityRow, Metered, Notice, SessionsChanged, Stated } from '../live.ts'

/**
 * This module's own `/api`, as the page calls it. `ask` carries the ticket —
 * on the read as well, since the read says what somebody has been working on
 * (see doors.ts) — and turns every failure into one sentence.
 */
/** What a conversation was told: the last full notes, and each change since (context.ts `Said`). */
export type { Told } from 'kehikot-agent-kit/page/told'

export interface Api extends SessionClient<Listing, ActivityRow, Metered, Notice, SessionsChanged, Stated>, ResumeSettings {
  standalone?(session: string, projectPath?: string | null): Promise<Standalone>
}

/** What `/api/standalone` answers: where a conversation shown on its own is. */
export interface Standalone {
  projectPath: string
  projectId: string | null
  place: { epic: string | null; parts: string[]; kehikko: { key: string } | { id: number } | null; kehikkoName?: string }
  session: string
}

export const api: Api = {
  ...sessionClient<Listing, ActivityRow, Metered, Notice, SessionsChanged, Stated>(),
  async standalone(session, projectPath) {
    return answered(await ask<Standalone & { ok: true }>('./api/standalone', { query: { session, ...(projectPath ? { projectPath } : {}) }, ticket: true }))
  },
  ...resumeSettings,
}
