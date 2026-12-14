import { MANIFEST_KIND, PROTOCOL, manifestSchema, type Manifest } from 'kehikot-module-protocol'
import pkg from './package.json'
import { SETTINGS } from './settings.ts'
import { EVENTS } from './events.ts'
import { ID, NOTICES } from './ids.ts'
/* This module's introduction (protocol 2.57.0): slides the host shows in its introduction dialog. Also
   read as a file from the repository, so a person can watch it before the module runs or is installed. */
import intro from './intro.json'

/** "How to use" (protocol 2.52.0). Each string one line of plain text. */
export const HELP = {
  summary: 'A terminal holding the Vibe session that belongs to the place you are on: this project, the space you are in and this kehikko.',
  sections: [
    {
      title: 'What it shows',
      points: [
        'Vibe itself, in a terminal, for the place on screen: the project, the space picked in the bar and this kehikko.',
        'The footer says what the conversation is doing (Working, Needs you or Finished), how full its context is, and holds Compact and Clear.',
        'In a container too small for a terminal, a tile: a ring for what the session is doing, and its title. Press it to see the session large; Answer replies to a waiting question in your words.',
        'A new conversation it starts for a place becomes that place’s own by itself once you say something in it, at any size, the tile included. A bar says so while nothing is connected yet.',
      ],
    },
    {
      title: 'How to use it',
      points: [
        'Type in the session as you would anywhere. Pick another space or another kehikko, and the session kept for that place opens.',
        'The Conversation chooser in the View menu lists this kehikko’s own conversation and the others here, with what each is doing; choose one to resume it, or New conversation, or Disconnect this conversation.',
        'Type /kehikot-here only in a conversation started elsewhere (a terminal, a background job) to connect it to the kehikko on screen. Copy /kehikot-here, in the footer, copies it for you.',
        'When a session asks you something, or a turn ended, Kehikot’s Inbox tells you. Go to it there brings you to the conversation, at the question where it can; answer it in the session.',
        'The module’s settings in Kehikot hold its choices, such as resuming conversations that a restart cut off.',
      ],
    },
    {
      title: 'What agents can do',
      points: [
        'sessions lists which sessions belong to which place, and whether each is working, waiting for you or finished.',
        'tell_finished says how a turn ended: done, research, or a decision for you, asked in its reply; the Inbox tells you, and you answer in the session.',
        'send_message and read_messages let the sessions in a project write to each other. A message is typed into the receiving session, quoted as its sender’s.',
      ],
    },
    {
      title: 'Rules',
      points: [
        'The session is yours. No agent can type into it as you, start one or end one; another session’s message is typed in marked as theirs.',
        'A message is never typed into a session waiting for your answer, or with something typed and not sent: it waits.',
        'Vibe keeps its own conversations. Which place each belongs to is kept in the project’s .kehikot folder.',
      ],
    },
  ],
}

/* Written in ids.ts, which the page imports instead of this file; said here for everything else. */
export { ID, NOTICES }

/** Where the host knocks when it has kept a message for a project (`agent.delivery`, protocol 2.96.0). */
export const DELIVER_PATH = '/api/delivery/deliver'

/** How a conversation started outside Kehikot is placed with this module, said to one the host does not know (`agent.delivery`'s `adopt`). */
export const ADOPT = 'Type /kehikot-here in it, when it runs in the folder of a project in Kehikot; from any other folder call set_my_place on the kehikko door.'
/** The module's version: package.json's, the one place it is written. A release is tagged with it. */
export const VERSION: string = pkg.version

/**
 * Where this module would like to answer. Said once, here, and read by `vite.config.ts` and
 * `register.ts`. Modules on this machine sit ten apart; 8140 is past the agent modules' numbers
 * (8100 Codex, 8110–8130 taken on this machine) and was free when it was chosen.
 *
 * A preference and not a promise: `live.ts` checks a handshake's `Origin` and `Host` against the
 * port this server actually bound, which `vite.config.ts` reads off the listening socket.
 */
export const PREFERRED_PORT = 8140

/**
 * What this app says about itself when a host asks.
 *
 * ## What it is
 *
 * A terminal with one program in it: the Mistral Vibe CLI session that belongs to the place the
 * person is looking at. The sibling of the Claude and Codex modules, with the same promises: a
 * session belongs to the epic, the parts picked out of it and the kehikko, and moves when any of
 * them does.
 *
 * ## What is declared
 *
 * - **`partless`**, **modes `epic` and `project`** (2.29.0): a conversation is kept for its space —
 *   the open space at any depth, the project itself being the root space — never the kehikko, and
 *   picking sub-spaces makes no other place (protocol 2.133.0, the agent kit's `page/place`). The
 *   same in every agent module.
 * - **`uses: ['activity:report']`** (1.5.0): the whole list of its sessions' states, for the Inbox;
 *   **`uses: ['events:emit']`, `emits: [NOTICES]`** for a host that does not answer the list.
 * - **`uses: ['steps:record']`** (protocol 2.124.0): a conversation started for a step adds each turn to
 *   the step's record with `record.add` (stepRecord.ts): what the agent did, and what the person said where
 *   the module can read it, one summary line each. A host before 2.124.0 does not answer it; nothing is
 *   said and nothing fails.
 * - **`uses: ['content:report']`** (protocol 2.179.0): `content.changed` with `topic: 'facts'` and a session's token,
 *   when that session's place or facts move (`FactsPush`, the agent kit's `serve/facts-push`), so the host reads it
 *   once instead of asking every session each minute. A host before 2.179.0 drops both and asks on its clock.
 * - **`uses: ['view:expand']`** (protocol 2.58.0): in a container too small for a terminal the page
 *   is a tile, and pressing it asks the host to show the container large over the canvas. A host
 *   that does not answer the method is not asked: the tile shows the conversation in place.
 * - **`uses: ['agents:message']`** (protocol 2.41.0): `send_message` and `read_messages` on its door, a thin
 *   adapter over the host's messages between agent sessions, and a session's unread ones in its notes.
 *   A host before 2.41.0 keeps none: the door lists neither tool and the notes say nothing.
 * - **`agentSessions: { loadsSkills: true, installsSkills: true }`** (2.21.0, 2.23.0): it runs
 *   agent sessions and gives each the skills of the modules on its kehikko, and it gives skills
 *   itself — in each session's own folder (`--add-dir`, skills.ts), never anywhere a person's own
 *   Vibe reads. A host routes the kehikko-bound skills here, tells it which skills it keeps for every
 *   conversation (`everywhere`), and installs none of this module's own skills for Claude Code.
 * - **`skills`**: its own `/kehikot-here`, written for Vibe (doors.ts adds the list, whose versions
 *   follow the origin it serves on).
 * - **`mcp.as: 'kehikko-vibe'`**: the id would derive `vibe`, the name of the program an agent is
 *   likely to be, and a door called that reads as the agent's own.
 * - **`prompt: false`**: nothing here sends a prompt to anything. The person types.
 * - **`storage: true`**: the page opens a WebSocket to its own origin.
 * - **An MCP door with one tool that reads**: which sessions belong to which place.
 * - **`settings`** (2.15.0): resuming conversations a restart cut off, the model and when Vibe
 *   asks before acting — each a person's (settings.ts).
 */
export const MANIFEST: Manifest = manifestSchema.parse({
  kind: MANIFEST_KIND,
  protocol: PROTOCOL,
  id: ID,
  name: 'Vibe',
  /* The icon a host draws beside the name: a key of the protocol's module icons. The protocol has
     no Mistral mark (`BRAND_MODULE_ICONS`), so a neutral Lucide one no other agent module uses. */
  icon: 'lucide:zap',
  version: VERSION,
  /* The format of `.kehikot/vibe/places.json`. Raise it only in the release
     that first writes data an older release cannot read. */
  dataVersion: 1,
  summary: 'A terminal holding the Mistral Vibe session that belongs to this space and this kehikko.',
  tags: ['agents', 'code'],
  /* What every agent session on the kehikko is told of this module (protocol 2.36.0), beside its name. */
  agentSays: 'The person keeps a Mistral Vibe session for each place here. Call `sessions` on kehikko-vibe before starting work one of them may already hold; you cannot type into one.',
  guidance:
    'A person on this canvas has a Mistral Vibe CLI session open in a terminal, kept for exactly the space and the '
    + 'kehikko in front of them. It is theirs: they type in it, and nothing here lets you type into it, '
    + 'start one or end one. Call `sessions` with the project path to see which sessions belong to which place — '
    + 'their first prompt, when each was last active, and whether a running one is working, waiting for its person '
    + 'or finished — before starting work that one of them may already hold. Call `sessions` with `place` to be told '
    + 'in words what a place holds.',
  /* "How to use" (protocol 2.52.0), and the introduction (protocol 2.57.0). */
  help: HELP,
  intro,
  entry: '/app',
  /* What its content belongs to (protocol 2.29.0): one mode per scope, the default first. */
  modes: [
    { id: 'vibe', label: 'Vibe', scope: 'epic', scopeSays: 'the Vibe sessions kept for the open space, at any depth' },
    { id: 'vibe-project', label: 'Vibe (project)', scope: 'project', scopeSays: 'the Vibe sessions kept for the project itself, its root space' },
  ],
  mcp: {
    url: '/mcp',
    transport: 'http',
    as: 'kehikko-vibe',
    about:
      'Which Vibe sessions a person keeps for which place, and whether one is working, waiting or finished;'
      + ' tell_finished says how a turn ends: done, a decision, or research.',
  },
  extensions: { emits: [NOTICES], consumes: [] },
  partless: 'A conversation belongs to the space it was started in, at any depth; picking sub-spaces does not make another place.',
  /* Another module may ask for one of a place's conversations to be shown (`view.goto { show }`,
     protocol 2.28.0): a work queue, going to the session that queued a run. See `showStep`. */
  shows: ['agent-session'],
  /* The protocol's turn events (2.55.0, `TURN_EVENTS`): "Research complete" (2.31.0, a case of `done`),
     and the `attention` ones a turn's end can be. An older host ignores them. See events.ts and research.ts. */
  events: EVENTS,
  /* Its sessions run in its own process, so a restart of it ends them (protocol 2.33.0): a host does
     not restart it on its own account — an automatic update waits for them to end. */
  holds: ['live-sessions'],
  /* A terminal must not be resized by a hover (protocol 2.42.0): a resize is a SIGWINCH and Vibe
     redraws its whole screen. The host's focus-mode header and footer come OVER the page instead, and
     the view keeps its last line above them (`kehikot-agent-kit/page/keep-last`). An older host ignores this. */
  reveal: 'over',
  declares: {
    protocol: `>=${PROTOCOL} <${PROTOCOL + 1}`,
    uses: ['events:emit', 'activity:report', 'agents:message', 'view:expand', 'state:keep', 'services:read', 'steps:record', 'spaces:read', 'content:report'],
    /* skillPrefix (protocol 2.149.0): Vibe runs a skill as `/name`, so an empty module says that command. */
    agentSessions: { loadsSkills: true, installsSkills: true, skillPrefix: '/' },
    storage: true,
    prompt: false,
    settings: SETTINGS,
  },
  health: '/healthz',
  /* What Kehikot itself calls when a person adopts an item that belongs to no epic (protocol 2.88.0,
     services.ts): which Vibe conversations worked on it, filing one under a place, and a new
     conversation fed a brief. Each route answers only the host's server. */
  services: {
    'conversations.finder': { name: 'Vibe', program: 'Mistral Vibe', find: '/api/conversations/find', bring: '/api/conversations/bring' },
    /* `stop` (protocol 2.122.0, asked for a module since 2.125.0): a task's conversation is stopped as on a person's End. */
    /* `prepare` (protocol 2.126.0): a conversation that only reads, held to it by Vibe's own disabled tools (`READ_ONLY_DISABLED` in program.ts). */
    'agent.tasks': {
      name: 'Vibe',
      program: 'Mistral Vibe',
      start: '/api/tasks/start',
      view: '/app?session={session}',
      stop: '/api/tasks/stop',
      /* `folder` (protocol 2.117.0): a task runs in the space's worktree it was sent, and is resumed there (the kit's `serve/folder`). */
      takes: ['folder', 'prepare'],
      reads: 'Mistral Vibe runs with its shell, edit, write_file and task tools disabled, on every start and resume; it reads files and searches; its Kehikot doors list it only tools that read.',
    },
    /* Messaging is the host's (protocol 2.96.0); this module delivers to its conversations and places an outside one (`/kehikot-here`). */
    'agent.delivery': { name: 'Mistral Vibe', program: 'Vibe', deliver: DELIVER_PATH, adopt: ADOPT },
  },
})
