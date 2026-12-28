/**
 * What a conversation's own record says about how it ended: whether its last turn was still under
 * way, and whether the person has moved on since something was said about it.
 *
 * ## What Vibe's record does not say, and so what is not read
 *
 * Vibe 3.0.4 keeps a conversation as generations (`<save_dir>/unified/<id>/`): a pointer
 * (`CURRENT`), snapshots, and a journal of steps in its own internal format, with the history held
 * apart in content-addressed chunks. None of it is read here for turns or prompts: a turn a
 * restart cut off is told by the record's own `working` mark, which this module keeps from what Vibe
 * says on its terminal (`recover` in live.ts), and what the person said is never read.
 *
 * Claude Code writes a `<task-notification>` into a transcript for each background task that a
 * session's end cut off, and the Claude module tells the person about them. Vibe's background
 * processes are the session's own and end with it; so the one kind said here is the turn itself
 * (`turn`). `cutOffs` finds none, `movedOn` and `midTurn` say no.
 */

export { type CutKind, type CutOff, PERSON_FRAME, SUMMARY_CHARS, cutOffs, movedOn, lastPrompt, midTurn, cutOffWords } from 'kehikot-agent-kit/record/cutoff'
