/* The shared test preload (protocol 2.104.0): the running app's environment never reaches a test. */
import 'kehikot-module-protocol/testing/setup'
import { isolatedMachine, isolatedHome } from 'kehikot-agent-kit/behaviour/module-checks'

import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * A machine of its own, for the run.
 *
 * Everything this module reads outside a project is pointed at a scratch
 * folder HERE, before any test file is imported, so that no test can read
 * somebody's real Vibe sessions, find their real binary, or write a
 * registration into their real host: the home folder, Vibe's config
 * folder, the module registry and PATH are all the test's own. A test that
 * wants a `vibe` puts the stand-in (`test/stand-in/vibe`) on its PATH.
 */
const SCRATCH = mkdtempSync(join(tmpdir(), 'kehikko-vibe-test-'))
isolatedHome(SCRATCH, process.env, join, mkdirSync, 'VIBE_HOME', 'vibe-home')
/* The Bun these tests run on, for the stand-in `vibe` (test/stand-in/vibe runs vibe.ts with it). */
isolatedMachine(SCRATCH, process.env, join, mkdirSync, 'KEHIKOT_VIBE', process.execPath)
process.env.KEHIKOT_VIBE_TOOL_DIRS = ''
