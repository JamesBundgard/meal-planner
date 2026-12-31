import { liveQuery, type Table } from 'dexie'
import { reactive } from 'vue'
import type { PlannerDb } from '../src/db'
import type { Claude, ClaudeAssets, ClaudeDb } from './claude'
import { toDocId, toText } from './docs'

type Row = Record<string, unknown>

export interface SyncState {
  /** Nothing can be changed before "ready", so an edit can never replace data that has not arrived yet. */
  phase: 'loading' | 'ready' | 'unavailable'
  /** Loading takes long. */
  slow: boolean
  /** Rows that are being saved. */
  saving: number
  /** Rows that were given up on. They are only on this screen. */
  failed: number
  /** The connection to the data is gone until the page is opened again. */
  lost: boolean
}

export interface SyncOptions {
  slowAfter: number
  /** Wait before a second try, and the first wait when told to slow down. */
  retryAfter: number
  concurrency: number
}

const LOST = new Set(['revoked', 'not_granted', 'capability_disabled', 'capability_removed'])
const SLOW_DOWN = new Set(['resource_exhausted', 'rate_limited'])
/** For how long a snapshot with text that was just replaced is taken for an old one. */
const RECENT = 60_000

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? 'unavailable'
const sleep = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

function toBlob(dataUrl: string): Blob {
  const [head = '', body = ''] = dataUrl.split(/,(.*)/s)
  const type = /^data:([^;]+)/.exec(head)?.[1] ?? ''
  const text = /;base64$/i.test(head) ? atob(body) : decodeURIComponent(body)
  return new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))], { type })
}

/** An error from uploading a picture. It never means that the data itself is out of reach. */
class PictureError extends Error {
  constructor(readonly code: string) {
    super(`The picture could not be saved: ${code}`)
  }
}

/**
 * Keeps one table of the working copy and its collection the same. It compares states instead of logging changes:
 * `known` is what the collection is known to hold, so a row that differs from it is a local change to save, and a
 * document that differs from it is a remote change to apply. A saved or applied row equals `known`, so nothing echoes.
 */
class TableSync {
  readonly name: string
  private readonly keys = new Map<string, string>()
  private readonly known = new Map<string, string>()
  /** The newest snapshot, with this page's own saves since. */
  private latest = new Map<string, Row>()
  /** Text that this page has replaced. A late snapshot can still hold it. */
  private readonly replaced = new Map<string, { texts: Set<string | undefined>; until: number }>()
  private readonly busy = new Set<string>()
  /** The text of rows that were given up on. */
  readonly failed = new Map<string, string | undefined>()
  private last: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly table: Table<Row, string>,
    readonly remote: ReturnType<ClaudeDb['collection']>,
    private readonly enqueue: (table: TableSync, id: string) => void,
    private readonly options: SyncOptions,
  ) {
    this.name = table.name
  }

  private keyOf(row: Row | undefined): string | undefined {
    const key = row?.[this.table.schema.primKey.keyPath as string]
    return typeof key === 'string' ? key : undefined
  }

  /** One at a time, so that a row and `known` are always read and changed together. */
  private lock<T>(work: () => Promise<T>): Promise<T> {
    const result = this.last.then(work)
    this.last = result.catch(() => {})
    return result
  }

  private async readLocal(): Promise<Map<string, string>> {
    const rows = await this.table.toArray()
    return new Map(rows.map((row) => {
      const key = this.keyOf(row)!
      const id = toDocId(key)
      this.keys.set(id, key)
      return [id, toText(row)]
    }))
  }

  /** Takes in a complete snapshot. */
  receive(docs: { id: string; data(): Row | undefined }[]): void {
    const next = new Map<string, Row>()
    for (const doc of docs) {
      const row = doc.data()
      const key = this.keyOf(row)
      if (!row || key === undefined || toDocId(key) !== doc.id) {
        console.warn(`Ignored ${this.name}/${doc.id}, because its id and content do not match`)
        continue
      }
      this.keys.set(doc.id, key)
      next.set(doc.id, row)
    }
    for (const [id, { texts, until }] of this.replaced) {
      if (Date.now() > until) this.replaced.delete(id)
      else if (texts.has(next.has(id) ? toText(next.get(id)) : undefined)) {
        const own = this.latest.get(id)
        if (own) next.set(id, own)
        else next.delete(id)
        void this.verify(id)
      }
    }
    this.latest = next
  }

  /** Asks for a document whose snapshot looks old, in case someone really did put the old content back. */
  private async verify(id: string): Promise<void> {
    await sleep(this.options.retryAfter)
    try {
      const doc = await this.remote.doc(id).get()
      if (doc.metadata.fromCache || !this.replaced.has(id) || this.busy.has(id)) return
      this.replaced.delete(id)
      if (doc.exists) this.latest.set(id, doc.data()!)
      else this.latest.delete(id)
      await this.apply()
    } catch {
      // The next snapshot settles it.
    }
  }

  /** Puts remote changes into the working copy, except where a local change still has to be saved. */
  apply(): Promise<void> {
    return this.lock(async () => {
      const changed = new Map<string, string | undefined>()
      await this.table.db.transaction('rw', this.table, async () => {
        const local = await this.readLocal()
        for (const id of new Set([...this.latest.keys(), ...this.known.keys()])) {
          const row = this.latest.get(id)
          const text = row && toText(row)
          if (this.busy.has(id) || text === this.known.get(id)) continue
          if (local.get(id) !== text) {
            if (local.get(id) !== this.known.get(id)) continue
            // A copy, because snapshots are frozen.
            if (text !== undefined) await this.table.put(JSON.parse(text) as Row)
            else await this.table.delete(this.keys.get(id)!)
          }
          changed.set(id, text)
        }
      })
      for (const [id, text] of changed) this.setKnown(id, text)
    })
  }

  private setKnown(id: string, text: string | undefined): void {
    if (text === undefined) this.known.delete(id)
    else this.known.set(id, text)
  }

  /** Finds rows that have to be saved. */
  scan(): Promise<void> {
    return this.lock(async () => {
      const local = await this.readLocal()
      for (const id of new Set([...local.keys(), ...this.known.keys()])) {
        const text = local.get(id)
        if (this.failed.has(id) && this.failed.get(id) === text) continue
        this.failed.delete(id)
        if (text !== this.known.get(id)) this.enqueue(this, id)
      }
    })
  }

  /** Saves a row as it is now. Rejects when that did not work. */
  async save(id: string, assets: () => Promise<ClaudeAssets | null>): Promise<void> {
    const key = this.keys.get(id)!
    this.busy.add(id)
    try {
      let row = await this.lock(() => this.table.get(key))
      if (row && this.name === 'recipeImages' && String(row.src).startsWith('data:')) row = await this.upload(row, assets)
      const text = row && toText(row)
      const before = this.known.get(id)
      if (text === before) return
      const doc = this.remote.doc(id)
      const body = text === undefined ? undefined : (JSON.parse(text) as Row)
      await (body ? doc.set(body) : doc.delete())
      const old = this.replaced.get(id)
      const texts = (old && old.until > Date.now() ? old.texts : new Set<string | undefined>()).add(before)
      texts.delete(text)
      this.replaced.set(id, { texts, until: Date.now() + RECENT })
      this.setKnown(id, text)
      if (body) this.latest.set(id, body)
      else this.latest.delete(id)
    } finally {
      this.busy.delete(id)
    }
  }

  /** Stores a picture as a file and lets its row point there, so that a second try does not upload it again. */
  private async upload(row: Row, assets: () => Promise<ClaudeAssets | null>): Promise<Row> {
    const store = await assets()
    if (!store) throw new PictureError('not_available')
    let id: string
    try {
      ;({ id } = await store.upload(toBlob(row.src as string)))
    } catch (error) {
      throw new PictureError(codeOf(error))
    }
    const stored = { ...row, src: `/_blob/${id}` }
    await this.lock(() =>
      this.table.where(':id').equals(this.keyOf(row)!).modify((current: Row) => {
        if (current.src === row.src) current.src = stored.src
      }),
    )
    return stored
  }

  async markFailed(id: string): Promise<void> {
    const row = await this.lock(() => this.table.get(this.keys.get(id)!))
    this.failed.set(id, row && toText(row))
  }
}

export interface Sync {
  state: SyncState
  /** Tries again to save what was given up on. */
  retry(): void
}

/** Loads the page's data into the working copy, then keeps both the same. */
export function startSync(db: PlannerDb, claude: Claude | undefined, custom: Partial<SyncOptions> = {}): Sync {
  const options: SyncOptions = { slowAfter: 10_000, retryAfter: 1000, concurrency: 4, ...custom }
  const state = reactive<SyncState>({ phase: 'loading', slow: false, saving: 0, failed: 0, lost: false })
  const slowTimer = setTimeout(() => (state.slow = true), options.slowAfter)
  const assets = () => claude!.use('assets')

  const tables: TableSync[] = []
  /** In order of the first change. A row that changes again while it waits is saved once. */
  const queue = new Map<string, { table: TableSync; id: string }>()
  const tries = new Map<string, number>()
  let active = 0
  let pausedUntil = 0
  let pauses = 0

  function count() {
    state.saving = queue.size + active
    state.failed = tables.reduce((sum, { failed }) => sum + failed.size, 0)
  }

  function lose() {
    clearTimeout(slowTimer)
    if (state.phase === 'loading') state.phase = 'unavailable'
    state.lost = true
    queue.clear()
    count()
  }

  function enqueue(table: TableSync, id: string) {
    if (state.lost) return
    const name = `${table.name}/${id}`
    if (!queue.has(name)) queue.set(name, { table, id })
    pump()
  }

  const running = new Set<string>()
  function pump() {
    const wait = pausedUntil - Date.now()
    if (wait > 0) setTimeout(pump, wait)
    else {
      for (const [name, { table, id }] of queue) {
        if (active >= options.concurrency) break
        // One save at a time for each row. The next one starts when this one is done.
        if (running.has(name)) continue
        queue.delete(name)
        running.add(name)
        active++
        void run(name, table, id)
      }
    }
    count()
  }

  async function run(name: string, table: TableSync, id: string) {
    let again = false
    try {
      await table.save(id, assets)
      tries.delete(name)
      pauses = 0
    } catch (error) {
      const code = codeOf(error)
      const count = (tries.get(name) ?? 0) + 1
      if (LOST.has(code) && !(error instanceof PictureError)) lose()
      else if (SLOW_DOWN.has(code)) {
        pausedUntil = Date.now() + Math.min(30_000, options.retryAfter * 2 ** pauses++) * (1 + Math.random() / 4)
        again = true
      } else if (['unavailable', 'store_unavailable'].includes(code) && count < 2) {
        tries.set(name, count)
        await sleep(options.retryAfter * (1 + Math.random()))
        again = true
      } else {
        console.error(`Saving ${name} failed`, error)
        tries.delete(name)
        await table.markFailed(id)
      }
    }
    running.delete(name)
    active--
    if (again) enqueue(table, id)
    else {
      // The row may have changed on either side in the meantime.
      await table.scan()
      await table.apply()
    }
    pump()
  }

  function subscribe(table: TableSync, first: () => void) {
    let wait = options.retryAfter
    const listen = () => {
      table.remote.onSnapshot(
        ({ docs, metadata }) => {
          // A cached copy can be old or incomplete. The real one follows.
          if (metadata.fromCache) return
          wait = options.retryAfter
          table.receive(docs)
          if (state.phase === 'ready') void table.apply()
          else first()
        },
        (error) => {
          const code = codeOf(error)
          if (LOST.has(code) || code === 'invalid_argument') return lose()
          setTimeout(listen, wait)
          wait = Math.min(30_000, wait * 2)
        },
      )
    }
    listen()
  }

  async function start() {
    const remote = await claude?.use('db')
    if (!remote) return lose()
    tables.push(...db.tables.map((table) => new TableSync(table, remote.collection(table.name), enqueue, options)))
    await Promise.all(tables.map((table) => new Promise<void>((resolve) => subscribe(table, resolve))))
    await Promise.all(tables.map((table) => table.apply()))
    if (state.lost) return
    clearTimeout(slowTimer)
    state.slow = false
    state.phase = 'ready'
    for (const table of tables) {
      // Something may have arrived during the first load.
      void table.apply()
      liveQuery(() => db.table(table.name).toArray()).subscribe(() => void table.scan())
    }
  }

  start().catch((error) => {
    console.error('Loading the data failed', error)
    lose()
  })

  return {
    state,
    retry() {
      for (const table of tables) {
        const ids = [...table.failed.keys()]
        table.failed.clear()
        for (const id of ids) enqueue(table, id)
      }
    },
  }
}
