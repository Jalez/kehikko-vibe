import { inUse, contextLine, compactionRow, requestRows } from 'kehikot-agent-kit/page/context-line'
export { ARMED_MS, type Command } from 'kehikot-agent-kit/page/context-controls'
import { contextWords, costSaid, percentOf, tokensSaid, type Context } from '../../meter.ts'
import { CLEAR_MEANS, COMPACT_MEANS } from './footer.ts'
import { Button } from '@/components/ui/button'

export const CLEAR_ARMED = 'Clear starts this session over as a new conversation. This one is kept: reopen it from the View menu or with /resume. Press Clear again to clear.'
export const NO_SPLIT = 'How the context splits into instructions, tools and messages is not in Vibe’s record of the conversation: it carries totals.'

const number = (value: number) => value.toLocaleString('en-US')

function describe(context: Context) {
  const words = contextWords(context)
  const rows: [string, string][] = context.window
    ? [
        ['In use', inUse(context, words.percent, 'nothing sent yet')],
        ['Window', `${number(context.window)} tokens`],
      ]
    : [
        ['In use', context.tokens === null ? 'nothing sent yet' : `${number(context.tokens)} tokens at the last request`],
        ['Window', 'not in Vibe’s record of the conversation: it is the model’s, as your Vibe config or Mistral’s catalogue says. Vibe compacts by itself as it nears it.'],
      ]
  rows.push(...requestRows(context, 'Last request', 'none since the last compaction: the figure is what it compacted to'))
  rows.push(['Cost', context.cost ? costSaid(context.cost.usd) : 'not reported: Vibe prices a run from figures in your config, which it says may be missing or out of date'])
  rows.push(compactionRow(context.compacted, tokensSaid, 'not counted: Vibe’s record does not say'))
  return rows
}

export const ContextLine = contextLine<Context>({
  Button, program: 'Vibe', empty: 'Nothing has been sent in this conversation yet: Vibe counts the context from its first request.',
  describe, percentOf, contextWords, tokensSaid, costSaid, CLEAR_ARMED, NO_SPLIT, COMPACT_MEANS, CLEAR_MEANS,
})
