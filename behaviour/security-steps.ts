import { securityStepsFor } from 'kehikot-agent-kit/behaviour/security-steps'
import type { SecurityWorld } from './security-world.ts'

export const securitySteps = securityStepsFor<SecurityWorld>('/kehikot-here', define => {
  define('the module hands a conversation the doors Kehikot gives it', (w) => w.handsDoors())
  define('every door sends the launch key as its bearer token, from the session’s environment', (w) => w.doorsSendKey())
  define('the key itself is written in none of the doors', (w) => w.keyInNoDoor())
  define('the conversation is started with the key in its environment', (w) => w.sessionHasKey())

  define('Vibe runs {string} in the project', (w, title) => w.runsIn(String(title), 'the project'))
  define('a conversation {string} that Vibe does not list, and no project has a record of', (w, title) => w.stranger(String(title)))
  define('{string} uses {word} on {string} in the main checkout', (w, title, tool, file) => w.edits(String(title), String(tool), String(file), 'the main checkout'))
  define('{string} uses {word} on {string} by a path relative to the main checkout', (w, title, tool, file) => w.edits(String(title), String(tool), String(file), 'the main checkout', true))
  define('{string} uses {word} on {string} in the worktree {string}', (w, title, tool, file, worktree) => w.edits(String(title), String(tool), String(file), `the worktree ${worktree}`))
  define('{string} uses {word} on {string} outside any checkout', (w, title, tool, file) => w.edits(String(title), String(tool), String(file), 'outside any checkout'))
})
