import { recordIgnore, recordStorage, strictRecord } from 'kehikot-agent-kit/record/storage'
import { refusedFolders } from './folders.ts'
import { DEFAULTS, settingsOf } from './settings.ts'
import { ID } from './manifest.ts'
import { tidy, empty } from './recordModel.ts'

export const IGNORE = recordIgnore('Vibe', `(Vibe's own folder, ~/.vibe), so the list means little
# anywhere else, and it holds the first line of what was asked in each.`)

export const { readPlaces, readSettings, readRefusedFolders, writeSettings, flushRecord, recordParses, change, projectRoot } = recordStorage({
  strict: strictRecord('Vibe'),
  ID, IGNORE, empty, tidy, DEFAULTS, settingsOf, refusedFolders,
})
