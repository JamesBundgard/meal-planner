import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PlannerDb } from '../src/db'
import { importLibrary } from '../src/db/library'
import { db as appDb } from '../src/db'
import type { Claude, DocSnapshot } from './claude'
import { toDocId } from './docs'
import { startSync, type Sync } from './sync'

type Row = Record<string, unknown>
const settings = { retryAfter: 5, slowAfter: 40 }

/** The page's database and files, as far as the app uses them. */
class FakeClaude implements Claude {
  stored = new Map<string, Map<string, Row>>()
  /** Every set and delete that arrived, such as "set meals/1". */
  calls: string[] = []
  uploads: Blob[] = []
  /** Runs before each write. It can throw an error code or wait. */
  gate: (call: string) => Promise<void> | void = () => {}
  silent = false
  mostAtOnce = 0
  private atOnce = 0
  private listeners = new Map<string, Set<(snapshot: { docs: DocSnapshot[]; metadata: DocSnapshot['metadata'] }) => void>>()
  errors = new Map<string, (error: { code: string }) => void>()

  rows = (name: string) => this.stored.get(name) ?? this.stored.set(name, new Map()).get(name)!

  snapshot(name: string, rows = this.rows(name), fromCache = false) {
    const metadata = { fromCache, hasPendingWrites: false }
    const docs = [...rows].map(([id, row]) => ({ id, exists: true, data: () => Object.freeze(structuredClone(row)), metadata }))
    return { docs, metadata }
  }

  emit(name: string, rows?: Map<string, Row>, fromCache?: boolean) {
    for (const next of this.listeners.get(name) ?? []) next(this.snapshot(name, rows, fromCache))
  }

  /** A change from another device. */
  put(name: string, id: string, row: Row | undefined) {
    if (row) this.rows(name).set(id, row)
    else this.rows(name).delete(id)
    this.emit(name)
  }

  private async write(call: string, work: () => void, name: string) {
    this.mostAtOnce = Math.max(this.mostAtOnce, ++this.atOnce)
    try {
      await new Promise((resolve) => setTimeout(resolve, 1))
      await this.gate(call)
      this.calls.push(call)
      work()
      this.emit(name)
    } finally {
      this.atOnce--
    }
  }

  use(name: 'db' | 'assets'): Promise<never> {
    const api = {
      assets: {
        upload: async (blob: Blob) => {
          this.uploads.push(blob)
          return { id: `file${this.uploads.length}`, url: '' }
        },
      },
      db: {
        collection: (path: string) => ({
          doc: (id: string) => ({
            get: async () => this.snapshot(path).docs.find((doc) => doc.id === id) ?? {
              id, exists: false, data: () => undefined, metadata: { fromCache: false, hasPendingWrites: false },
            },
            set: (row: Row) => this.write(`set ${path}/${id}`, () => this.rows(path).set(id, structuredClone(row)), path),
            delete: () => this.write(`delete ${path}/${id}`, () => this.rows(path).delete(id), path),
          }),
          onSnapshot: (next: (snapshot: never) => void, error: (error: { code: string }) => void) => {
            this.listeners.set(path, (this.listeners.get(path) ?? new Set()).add(next as never))
            this.errors.set(path, error)
            if (!this.silent) setTimeout(() => next(this.snapshot(path) as never))
            return () => {}
          },
        }),
      },
    }
    return Promise.resolve(api[name] as never)
  }
}

let claude: FakeClaude
let db: PlannerDb
let count = 0
beforeEach(() => {
  claude = new FakeClaude()
  db = new PlannerDb(`page-${++count}`)
})
afterEach(() => vi.restoreAllMocks())

const meal = (id: string, title: string) => ({ id, date: '2026-12-28', slot: 'dinner' as const, title })
const wait = (time = 60) => new Promise((resolve) => setTimeout(resolve, time))
async function ready(): Promise<Sync> {
  const sync = startSync(db, claude, settings)
  await vi.waitFor(() => expect(sync.state.phase).toBe('ready'))
  return sync
}
/** Until everything is saved. */
const settle = async ({ state }: Sync) => {
  await wait()
  await vi.waitFor(() => expect(state.saving).toBe(0))
}

test('loads everything first and writes nothing back', async () => {
  claude.rows('meals').set('1', meal('1', 'Chili'))
  claude.rows('staples').set('~~ground~20beef', { key: 'ground beef', staple: true })
  claude.rows('recipeImages').set('chili', { recipeId: 'chili', src: 'img/12.webp' })
  const sync = await ready()
  expect(await db.meals.toArray()).toEqual([meal('1', 'Chili')])
  expect(await db.staples.toArray()).toEqual([{ key: 'ground beef', staple: true }])
  expect(await db.recipeImages.get('chili')).toEqual({ recipeId: 'chili', src: 'img/12.webp' })
  await settle(sync)
  expect(claude.calls).toEqual([])
})

test('waits for real data, not a cached copy, and says when that takes long', async () => {
  claude.silent = true
  const { state } = startSync(db, claude, settings)
  await wait(10)
  for (const { name } of db.tables) claude.emit(name, new Map(), true)
  await wait(60)
  expect(state).toMatchObject({ phase: 'loading', slow: true })
  for (const { name } of db.tables) claude.emit(name)
  await vi.waitFor(() => expect(state).toMatchObject({ phase: 'ready', slow: false }))
})

test('saves local changes and deletions, each once', async () => {
  const sync = await ready()
  await db.meals.bulkPut([meal('1', 'Chili'), { ...meal('2', 'Soup'), recipeId: undefined }])
  await settle(sync)
  expect(claude.rows('meals').get('1')).toEqual(meal('1', 'Chili'))
  expect('recipeId' in claude.rows('meals').get('2')!).toBe(false)
  await db.meals.delete('1')
  await settle(sync)
  expect(claude.calls).toEqual(['set meals/1', 'set meals/2', 'delete meals/1'])
  expect(await db.meals.count()).toBe(1)
})

test('takes in remote changes without echoing them', async () => {
  claude.rows('meals').set('1', meal('1', 'Chili'))
  const sync = await ready()
  // The same content with its fields in another order is not a change.
  claude.put('meals', '1', { title: 'Chili', slot: 'dinner', id: '1', date: '2026-12-28' })
  claude.put('meals', '1', meal('1', 'Tacos'))
  claude.put('meals', '2', meal('2', 'Soup'))
  await settle(sync)
  expect((await db.meals.toArray()).map(({ title }) => title)).toEqual(['Tacos', 'Soup'])
  claude.put('meals', '1', undefined)
  await settle(sync)
  expect((await db.meals.toArray()).map(({ title }) => title)).toEqual(['Soup'])
  expect(claude.calls).toEqual([])
})

test('a snapshot that arrives while saving does not undo the change', async () => {
  claude.rows('meals').set('1', meal('1', 'Chili'))
  const sync = await ready()
  let release = () => {}
  claude.gate = () => new Promise((resolve) => (release = resolve))
  await db.meals.put(meal('1', 'Tacos'))
  await wait()
  claude.put('meals', '1', meal('1', 'From the other phone'))
  claude.put('meals', '2', meal('2', 'Soup'))
  await wait()
  expect((await db.meals.toArray()).map(({ title }) => title)).toEqual(['Tacos', 'Soup'])
  // Two more changes while the first is on its way are saved as one.
  await db.meals.put(meal('1', 'Pizza'))
  await db.meals.put(meal('1', 'Pasta'))
  claude.gate = () => {}
  release()
  await settle(sync)
  expect(claude.calls).toEqual(['set meals/1', 'set meals/1'])
  expect(claude.rows('meals').get('1')).toEqual(meal('1', 'Pasta'))
  expect((await db.meals.get('1'))!.title).toBe('Pasta')
})

test('a late snapshot with the old content does not undo a saved change', async () => {
  claude.rows('meals').set('1', meal('1', 'Chili'))
  const sync = await ready()
  await db.meals.put(meal('1', 'Tacos'))
  await db.meals.put(meal('2', 'Soup'))
  await settle(sync)
  claude.emit('meals', new Map([['1', meal('1', 'Chili')]]))
  await wait()
  expect((await db.meals.toArray()).map(({ title }) => title)).toEqual(['Tacos', 'Soup'])
  // But when someone really puts the old content back, it counts.
  claude.put('meals', '1', meal('1', 'Chili'))
  await wait()
  expect((await db.meals.get('1'))!.title).toBe('Chili')
  expect(claude.calls).toHaveLength(2)
})

test('slows down when asked to, and saves everything in the end', async () => {
  const sync = await ready()
  let refusals = 5
  claude.gate = () => {
    if (refusals-- > 0) throw { code: 'resource_exhausted' }
  }
  await db.meals.bulkPut(Array.from({ length: 40 }, (_, index) => meal(String(index), 'Soup')))
  await settle(sync)
  expect(claude.rows('meals').size).toBe(40)
  expect(claude.calls).toHaveLength(40)
  expect(claude.mostAtOnce).toBeLessThanOrEqual(4)
  expect(sync.state.failed).toBe(0)
})

test('tries once more when the data is out of reach, then says what is not saved', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const sync = await ready()
  let tries = 0
  claude.gate = () => {
    tries++
    throw { code: 'unavailable' }
  }
  await db.meals.put(meal('1', 'Chili'))
  await settle(sync)
  expect(tries).toBe(2)
  expect(sync.state.failed).toBe(1)
  // Other changes do not start it again, and the change stays on the screen.
  claude.put('meals', '2', meal('2', 'Soup'))
  await settle(sync)
  expect(tries).toBe(2)
  expect((await db.meals.get('1'))!.title).toBe('Chili')
  claude.gate = () => {}
  sync.retry()
  await settle(sync)
  expect(sync.state.failed).toBe(0)
  expect(claude.rows('meals').has('1')).toBe(true)
})

test('does not try again when the space is used up', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const sync = await ready()
  let tries = 0
  claude.gate = () => {
    tries++
    throw { code: 'quota_exceeded' }
  }
  await db.meals.put(meal('1', 'Chili'))
  await settle(sync)
  expect([tries, sync.state.failed]).toEqual([1, 1])
})

test('says so when the data cannot be reached at all', async () => {
  const none = startSync(db, { use: async () => null } as Claude, settings)
  await vi.waitFor(() => expect(none.state.phase).toBe('unavailable'))
  expect(startSync(db, undefined, settings).state.phase).toBe('loading')
  const sync = await ready()
  claude.errors.get('meals')!({ code: 'revoked' })
  await db.meals.put(meal('1', 'Chili'))
  await wait()
  expect(sync.state).toMatchObject({ phase: 'ready', lost: true })
  expect(claude.calls).toEqual([])
})

test('stores new pictures as files, and leaves stored ones alone', async () => {
  claude.rows('recipeImages').set('a', { recipeId: 'a', src: 'img/1.webp' })
  const sync = await ready()
  await db.recipeImages.put({ recipeId: 'b', src: `data:image/webp;base64,${btoa('picture')}` })
  await settle(sync)
  expect(claude.uploads).toHaveLength(1)
  expect(claude.uploads[0]!.type).toBe('image/webp')
  expect(await claude.uploads[0]!.text()).toBe('picture')
  expect(claude.rows('recipeImages').get('b')).toEqual({ recipeId: 'b', src: '/_blob/file1' })
  expect(await db.recipeImages.get('b')).toEqual({ recipeId: 'b', src: '/_blob/file1' })
  expect(claude.calls).toEqual(['set recipeImages/b'])
})

test('a refused picture leaves the rest of the data in use', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const use = claude.use.bind(claude)
  claude.use = ((name: 'db' | 'assets') => (name === 'assets' ? Promise.resolve(null) : use(name))) as typeof claude.use
  const sync = await ready()
  await db.recipeImages.put({ recipeId: 'b', src: 'data:image/webp;base64,AAAA' })
  await db.meals.put(meal('1', 'Chili'))
  await settle(sync)
  expect(sync.state).toMatchObject({ failed: 1, lost: false })
  expect(claude.calls).toEqual(['set meals/1'])
})

test('keys that are not valid ids get a stable id', async () => {
  expect(toDocId('2026-12-28:dinner')).toBe('2026-12-28:dinner')
  expect(toDocId('ground beef')).toBe('~~ground~20beef')
  expect(toDocId('jalapeño')).toBe('~~jalape~C3~B1o')
  expect(toDocId('~~x')).toBe('~~~7E~7Ex')
  const long = [`${'a b'.repeat(100)}1`, `${'a b'.repeat(100)}2`].map(toDocId)
  expect(new Set(long).size).toBe(2)
  expect(long.every((id) => id.length <= 200 && /^[A-Za-z0-9_\-.~:@+]+$/.test(id))).toBe(true)

  const sync = await ready()
  await db.sections.put({ key: 'ground beef', section: 'meat' })
  await settle(sync)
  expect(claude.rows('sections').get('~~ground~20beef')).toEqual({ key: 'ground beef', section: 'meat' })
  await db.sections.delete('ground beef')
  await settle(sync)
  expect(claude.rows('sections').size).toBe(0)
})

test('importing a file again sees that a stored picture is the same recipe', async () => {
  const src = 'data:image/webp;base64,AAAA'
  const recipe = { id: 'a', name: 'A', servings: 4, ingredients: [{ text: '1 egg', substitutions: [] }], steps: [], link: '', notes: '', tags: [] }
  const plan = { id: 'p', name: 'P', overview: '', meals: [{ day: 0, slot: 'dinner' as const, recipeId: 'a' }] }
  const library = { format: 'meal-planner-library' as const, version: 2 as const, ingredients: [], recipes: [recipe], images: { a: src }, collections: [], plans: [plan] }
  await importLibrary(library)
  await appDb.recipeImages.put({ recipeId: 'a', src: 'img/1.webp' })
  expect(await importLibrary(library)).toMatchObject({ added: [], overwritten: [], recipesAdded: 0, unchanged: 1 })
  // A new plan shares the recipe instead of adding a second one.
  expect(await importLibrary({ ...library, plans: [{ ...plan, id: 'q', name: 'Q' }] })).toMatchObject({ added: ['Q'], renamed: [] })
})
