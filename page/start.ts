// First, before Dexie loads. The page's browser storage may be missing or cleared, so Dexie works on a copy in memory.
import 'fake-indexeddb/auto'
import { db } from '../src/db'
import type { Claude } from './claude'
import { startSync } from './sync'

export const sync = startSync(db, (window as { claude?: Claude }).claude)
