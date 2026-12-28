# Vibe use cases

The README and module help describe these journeys. behaviour/features.test.ts discovers the features and checks step coverage. The conversation and placement scenarios use the module with a stand-in CLI. program-steps.ts checks the adapter and the header and footer produced by dev/rows.ts. It needs no account.

The same suite runs the pinned protocol’s testing/agent-conformance.feature through behaviour/conformance.ts for keyed messaging, completion reports, host task starts and failures, worktree isolation, resume, read-only runs and idle host traffic.

Run `bun test` as in module CI. Each scenario below names a journey in its linked feature.

## UC-VIBE-1 [One conversation per space](../behaviour/one-conversation.feature)

- A space opens its own conversation, not the run Root started there
- A space opens its own conversation, whatever an older release left as its last open
- A run that ends done leaves the space by itself, and is not said in the Inbox
- A run waiting for the person stays until it is answered
- Another conversation of the space is said in the Inbox, and deleted after one question
- Delete is refused while the conversation is working

## UC-VIBE-2 [Keep edits in the right checkout](../behaviour/edit-guards.feature)

- An edit in the project's main checkout is refused with the module's words
- Edits in a worktree, or outside any checkout, go through

## UC-VIBE-3 [Authenticate Kehikot and protect its launch key](../behaviour/launch-key.feature)

- The module answers a program only with Kehikot's launch key
- A conversation's doors send the launch key, and none of them holds it

## UC-VIBE-4 [Control who can place or identify a conversation](../behaviour/placement.feature)

- Only Kehikot may file a conversation through the module
- Only Kehikot may ask which conversations worked on a change
- Kehikot never takes a conversation filed under another space
- /kehikot-here refuses a conversation nothing has seen
- /kehikot-here refuses a conversation in a folder Kehikot does not hold
- A conversation cannot send a message as another by giving its key

## UC-VIBE-5 [Disconnect and reconnect a conversation](../behaviour/connections.feature)

- Recover the same session after disconnecting it

## UC-VIBE-6 [Prepare, start and resume a session](../behaviour/program.feature)

- Start and resume the selected conversation
- Prepare without changing the project
- Keep an ambiguous brief out of command parsing

## UC-VIBE-7 [Follow a turn and respond to interruptions](../behaviour/program.feature)

- Follow the turn through a request for help

## UC-VIBE-8 [Choose settings and permissions for a session](../behaviour/program.feature)

- Use a supported space setting and fall back on older versions
- Apply the project model to one process
- Run in an extra folder with a space policy

## UC-VIBE-9 [Discover and invoke a skill](../behaviour/program.feature)

- Read the invocation rule for a manual skill

## UC-VIBE-10 [Find conversations and manage context](../behaviour/program.feature)

- Choose another conversation and control context
- Keep child sessions out of my conversations
- Read the Vibe context meter from the latest projection

## UC-VIBE-11 [Connect a session to its project](../behaviour/program.feature)

- Connect an unplaced conversation
- Recover after the project moves

## UC-VIBE-12 [Retry a failed installation](../behaviour/program.feature)

- Inspect a failed installation and retry

## UC-VIBE-13 [Answer one pending decision](../behaviour/decisions.feature)

The Inbox keeps each question and its options through new tasks and restarts. Reply on its own item or type a command at an empty idle Vibe prompt using the displayed code. Use `reply CODE answer`, `cancel CODE` or `supersede OLD NEW` to confirm that a newer question replaces an older one. Edited or pasted commands may be ignored. A repeated reply cannot settle another question.

## UC-VIBE-14 [See when a conversation is out of usage](../behaviour/usage.feature)

- Only the conversation whose payment was refused is out of usage, for fifteen minutes
- A later answer ends the limit, whatever order the turns are saved in
- Any other failure is not a usage limit
- A turn with no readable time says nothing
