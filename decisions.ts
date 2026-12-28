import { decisionRows as rows, inboxDecisions as inbox } from 'kehikot-agent-kit/run/decision-commands'
import { ID } from './ids.ts'

export { chatDecision, decisionPriority } from 'kehikot-agent-kit/run/decision-commands'
export const decisionRows = rows.bind(null, ID)
export const inboxDecisions = inbox.bind(null, ID)

/** Vibe has no prompt-submit hook. Accept only a plain, uninterrupted command
 * typed from an empty idle prompt. Discard edits, escape sequences and pastes. */
export class ChatCommands {
  private lines = new WeakMap<object, { session: string; prefix: string; sentAt: number }>()

  reset(run: object): void {
    this.lines.delete(run)
  }

  input(run: { prompt: { chars: number; sentAt: number } }, session: string, data: string): string | null {
    const previous = this.lines.get(run)
    this.lines.delete(run)
    const { chars, sentAt } = run.prompt
    if (chars && (!previous || previous.session !== session || previous.sentAt !== sentAt || [...previous.prefix].length !== chars)) return null
    const line = (chars ? previous!.prefix : '') + data
    if (line.length > 4096 || /[\x00-\x1f\x7f]/.test(line.replace(/\r$/, ''))) return null
    if (!['reply ', 'cancel ', 'supersede '].some(word => word.startsWith(line) || line.startsWith(word))) return null
    if (line.endsWith('\r')) return line.slice(0, -1)
    this.lines.set(run, { session, prefix: line, sentAt })
    return null
  }
}
