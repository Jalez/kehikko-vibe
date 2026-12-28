/**
 * Vibe's usage limits, read from the conversation's own record: the shared part is the agent kit's `UsageLimits`.
 *
 * Vibe saves how each turn ended in the projection program.ts reads anyway (`session_api.turn_outcomes`, 3.2.4):
 *
 *     { "<turn>": { startedAt, completedAt, termination: { outcome: "failed", error: { code, message, … } } } }
 *
 * Only the two codes for a refused payment (the provider's 402) are a limit; a rate limit or a failed stream is not.
 * The reset is only in the provider's own sentence, which is not read: it is unknown, counted from `completedAt`.
 */

const OUT = new Set(['model_billing_denied', 'completion_billing_denied'])

/** The newest turn that says whether there was usage: `out`, or answered. Null when none does. */
export interface Outcome {
  at: number
  out: boolean
}

type Fields = Record<string, unknown>
const fields = (value: unknown): Fields => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {})

/** What a projection's turns say of usage. A turn with no readable time says nothing, nor does one stopped or failed otherwise. */
export function outcomeOf(projection: unknown): Outcome | null {
  let newest: Outcome | null = null
  for (const turn of Object.values(fields(fields(fields(projection).session_api).turn_outcomes))) {
    const { completedAt: at, termination } = fields(turn)
    const { outcome, error } = fields(termination)
    const out = outcome === 'failed' && OUT.has(String(fields(error).code))
    if ((!out && outcome !== 'completed') || typeof at !== 'number' || !Number.isSafeInteger(at) || at <= 0) continue
    if (!newest || at > newest.at) newest = { at, out }
  }
  return newest
}

/** When the record is read after a turn ends, in ms after the read before: Vibe saves it about then, before or after it says so. */
export const OUTCOME_READS = [0, 500, 2000]

/** The Inbox row's words. */
export const limitWords = (): { label: string; detail: string } => ({
  label: 'Vibe is out of usage',
  detail: 'It did not say when the limit resets. It can be tried again in a few minutes.',
})
