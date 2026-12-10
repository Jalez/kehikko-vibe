import { AGENT_DEFAULTS, MODEL, agentSettingFields, agentSettingIssue, agentSettingsOf, type AgentSettings } from 'kehikot-agent-kit/serve/settings'
import { KEHIKOT_DIR, settingsDeclarationSchema, type SettingField } from 'kehikot-module-protocol'

import { folderFlags, foldersIssue, foldersOf } from './folders.ts'

/**
 * Vibe's settings as a host shows them (protocol 2.15.0, `declares.settings`), kept in the
 * project's `.kehikot/vibe/settings.json` — the same file the page's toggle writes, in the same
 * format. Pure; the door is in `doors.ts`; what a setting becomes is `sessionFlags` and
 * `sessionEnv`.
 *
 * Each is the person's (`personOnly`): an agent is refused. Resuming a conversation a restart cut
 * off sends a sentence on the person's account; the model changes what a session costs; how often
 * Vibe asks before it acts is theirs to say.
 *
 * What is NOT a choice here, on purpose: Vibe's `auto-approve` agent and `--auto-approve`/`--yolo`,
 * which run every tool unasked. A session opened here asks at least as often as Vibe's own
 * `smart-approve` does.
 */
export const SETTINGS_FILE = `${KEHIKOT_DIR}/vibe/settings.json`

/** The agents (approval modes) Vibe 3.0.4 ships that this module may start a session with. Never `auto-approve`. */
export const AGENTS = ['ask', 'accept-edits', 'smart-approve'] as const

/**
 * "Permission mode for runs that spaces start" (`spaceRunMode`): the approval policy a conversation Kehikot starts for
 * a space (`agent.tasks`'s `start`: start_in_space, a plan's step) is run with, as `--approval-policy` (`spaceRunFlags`
 * in program.ts), at every start and resume. This value is the person's own choice for every session (the `agent`
 * setting above, or their Vibe config): today's behaviour. A conversation the person opens never gets it, and one that
 * only reads stays held to reading. `auto-approve` is never offered, and a file naming it reads as the default.
 */
export const SPACE_RUN_YOURS = 'yours'

/** The approval policies a run that a space starts may be given. Never `auto-approve`. */
export const SPACE_RUN_MODES = ['smart-approve', 'accept-edits'] as const

/*
 * The common ones — resume, the model, other folders, the protocol's three — are the agent kit's
 * (`agentSettingFields`), in the one order every agent module uses; the agent is Vibe's own, after the model,
 * and the mode for runs that spaces start after the kit's own.
 */
export const SETTINGS: SettingField[] = agentSettingFields(
  {
    resume: 'A conversation a restart stopped mid-turn is told what happened when you open it again, and carries on. Off: it waits for you.',
    model: 'as your Vibe config names it (for example mistral-medium-3.5). Empty: your Vibe config’s active model.',
    folders:
      'Folders outside this project that sessions here may also work in, one absolute path a line: each is given to Vibe as one more working directory for file access (`--add-dir`). Tools there still ask as the agent setting says. Applies when a session starts or restarts.',
  },
  settingsDeclarationSchema.parse([
    {
      key: 'agent',
      label: 'When Vibe asks before acting',
      description: 'Ask: before every tool. Accept edits: file edits run, other actions ask. Smart approve: Vibe judges each call and asks before risky ones. Vibe config: your default agent. Never runs everything unasked.',
      type: 'choice',
      choices: [
        { value: 'default', label: 'Vibe config' },
        { value: 'ask', label: 'Ask' },
        { value: 'accept-edits', label: 'Accept edits' },
        { value: 'smart-approve', label: 'Smart approve' },
      ],
      default: 'default',
      personOnly: true,
    },
  ]),
  settingsDeclarationSchema.parse([
    {
      key: 'spaceRunMode',
      label: 'Permission mode for runs that spaces start',
      description:
        'For conversations Kehikot starts for a space, never for ones you open. Nobody is watching those, so a question about a tool stops one until you answer it. A run that only reads stays read-only whatever this says. Applies when a run starts; Vibe keeps the policy a conversation started with.',
      type: 'choice',
      choices: [
        { value: SPACE_RUN_YOURS, label: 'Your default: as "When Vibe asks before acting" says; it usually stalls' },
        { value: 'smart-approve', label: 'Smart approve: safe calls run unasked; risky ones refused, seldom asked' },
        { value: 'accept-edits', label: 'Accept edits: edits files freely; asks before other tools, so it stalls' },
      ],
      default: 'smart-approve',
      personOnly: true,
    },
  ]),
)

/** A project's settings for this module: the agent kit's shape, Vibe's agent, and the mode for runs that spaces start. */
export interface Settings extends AgentSettings {
  agent: string
  spaceRunMode: string
}

export const DEFAULTS: Settings = { resumeCutOff: AGENT_DEFAULTS.resumeCutOff, model: AGENT_DEFAULTS.model, agent: 'default', folders: [], wakeOnMessages: AGENT_DEFAULTS.wakeOnMessages, actOnMessages: AGENT_DEFAULTS.actOnMessages, remindTurnEnd: AGENT_DEFAULTS.remindTurnEnd, spaceRunMode: 'smart-approve' }

/** Why `value` cannot be setting `key`, or null: the kit's one check, the folders by `foldersIssue`. */
export function settingIssue(key: string, value: unknown): string | null {
  return agentSettingIssue(SETTINGS, key, value, foldersIssue)
}

/** Settings off a file, each value the default where the file says nothing it could be; folders by spelling only. */
export function settingsOf(raw: unknown): Settings {
  return agentSettingsOf(raw, SETTINGS, foldersOf, DEFAULTS)
}

/**
 * The arguments a project's settings give a session started or resumed here: one `--add-dir` for each
 * of `folders` (the project's other folders that are there now, `extraFolders`), and `--agent`, one of
 * `AGENTS`. Nothing for a setting left at its default — the person's own Vibe config decides, as
 * in any terminal. (Vibe keeps the agent a resumed conversation last ran on, whatever is passed.)
 */
export function sessionFlags(settings: Settings, folders: readonly string[] = [], policy: readonly string[] = []): string[] {
  /* A run a space started is given its own policy (`policy`, `--approval-policy`): the agent setting, which names a policy, is then left out, so the two never meet. */
  return [...folderFlags(folders), ...(policy.length ? policy : (AGENTS as readonly string[]).includes(settings.agent) ? ['--agent', settings.agent] : [])]
}

/**
 * The environment a project's settings give a session: `VIBE_ACTIVE_MODEL`, Vibe's own override
 * of `active_model` for one process (`--model` is for its headless mode only).
 */
export function sessionEnv(settings: Settings): Record<string, string> {
  return settings.model && MODEL.test(settings.model) ? { VIBE_ACTIVE_MODEL: settings.model } : {}
}
