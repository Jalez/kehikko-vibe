import { type Context as MeterContext, meterWords, gaugeContext, emptyGauge, type Gauge } from 'kehikot-agent-kit/record/meter'
export { tokensSaid, costSaid, type Compaction, type Usage, windowFor, percentOf, emptyGauge, type Gauge } from 'kehikot-agent-kit/record/meter'

import type { Meta } from './program.ts'

/**
 * How full a conversation's context is, and the rest of what Vibe's own `/status` says about a
 * session — read without anybody typing anything into it.
 *
 * ## Where the figures come from, and it is the whole list
 *
 * **The conversation's newest generation** (`<save_dir>/unified/<id>/CURRENT`, which names
 * `generations/<g>/projection-state.json`): Vibe 3.0.4 writes the public session there each time
 * it publishes the conversation, with
 *
 *     snapshot.session.context_usage  { input_tokens, output_tokens, total_tokens, cached_input_tokens }
 *     snapshot.session.model          the model alias the session runs on
 *
 * `context_usage` is what was in the window at the last request (`_projection.py`). Only these
 * numbers and the model's name are kept; the conversation's history is not in that file (Vibe keeps
 * it apart, in chunks) and is never read for this.
 *
 * ## What cannot be known from here, and it is said rather than guessed
 *
 *  - **The window.** Vibe takes it from the model's preset (`max_context_length`) or its catalogue,
 *    neither of which is in the conversation's record; this module reads no config of the person's.
 *    So the meter says the tokens in the context, not a share of a window.
 *  - **The cost.** Vibe prices a run from prices in the person's config, and says itself they may
 *    be missing or out of date. `cost` is always null.
 *  - **Compactions.** Not in the public session. Never counted.
 */

/** Where "compacts soon" would start, for a window that is known; none here. */
export function thresholds(window: number): { compactAt: number; warnAt: number; effective: number } {
  return { compactAt: window, warnAt: Math.max(0, window - Math.round(window * 0.1)), effective: window }
}

/** The gauge a conversation's meta says (program.ts `metaOf`). */
export function gaugeOf(meta: Meta | null): Gauge | null {
  if (!meta) return null
  const gauge = emptyGauge()
  if (meta.model) gauge.model = meta.model
  if (meta.context) {
    const cached = Math.min(meta.context.input, meta.context.cached)
    gauge.tokens = meta.context.total
    gauge.usage = { input: meta.context.input - cached, cacheRead: cached, cacheWrite: 0, output: meta.context.output }
    gauge.usageAt = meta.updatedAt
  }
  return gauge
}

/** A model's name as a person reads it: `mistral-medium-3.5` is "Mistral Medium 3.5"; anything else as written. */
export function modelName(id: string): string {
  const said = /^(mistral|devstral|codestral|magistral|ministral)-(.+)$/i.exec(id.trim())
  if (!said) return id.trim().slice(0, 40)
  const family = said[1]!.charAt(0).toUpperCase() + said[1]!.slice(1).toLowerCase()
  const rest = said[2]!.split('-').filter(Boolean).map((word) => (/^\d/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
  return [family, ...rest].join(' ').slice(0, 40)
}

/** A session's context, whole: what the page draws, the list's rows carry and the MCP tool says. */
export type Context = MeterContext<'record'>

/** What is shown for a session, from its record. Null when it says nothing yet. */
export function contextOf(gauge: Gauge | null): Context | null {
  return gaugeContext(gauge, 'record', thresholds, modelName)
}

export function contextWords(context: Context) {
  return meterWords(context, { tokensOnly: true })
}
