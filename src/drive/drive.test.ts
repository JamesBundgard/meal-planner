import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../data/db'
import { exportEverything, toBlob } from '../data/exportLibrary'
import { importLibrary } from '../data/importLibrary'
import { putMeal } from '../data/meals'
import { dinner, reset } from '../data/testing'
import { parseLibrary } from '../domain/libraryFile'
import type { PlanMeal } from '../domain/plan'
import { AccessError, connect, disconnect, isConnected } from './auth'
import { exportToDrive, findBackup, importFromDrive, readKnown, type Question } from './backup'
import { FakeDrive } from './fakeDrive'

let drive: FakeDrive
const quiet = () => {}
const stored = new Map<string, string>()

/** Pictures of random bytes, as text. */
function picture(bytes: number): string {
  const parts: string[] = []
  for (let left = bytes; left > 0; left -= 30_000) parts.push(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(Math.min(left, 30_000)))))
  return `data:image/webp;base64,${btoa(parts.join(''))}`
}

async function fill(bytes = 1000) {
  for (const id of ['soup', 'pie']) {
    await db.recipes.put({ id, name: `${id} “é”`, collectionId: 'book', servings: 4, ingredients: [], steps: [], link: '', notes: '', tags: [] })
    await db.recipeImages.put({ recipeId: id, src: picture(bytes) })
  }
  await db.collections.put({ id: 'book', name: 'Book' })
  await db.plans.put({ id: 'p', name: 'Plan', collectionId: 'book', overview: '', meals: [{ ...dinner(0, 'soup', { slot: 'other', servings: 2 }), name: 'soup “é”' } as PlanMeal] })
}
const clear = reset
const content = () => Promise.all(db.tables.map((table) => table.toArray()))
const load = async (text: string) => 'added' in (await importLibrary(parseLibrary(text)))

beforeEach(async () => {
  stored.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) })
  vi.stubGlobal('location', { origin: 'http://localhost:5173' })
  drive = new FakeDrive().install()
  await clear()
  await connect('id')
})

afterEach(async () => {
  await disconnect()
  drive.uninstall()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('over 5 MB goes up in a resumable upload, and comes back the same with its pictures', async () => {
  await fill(2_500_000)
  const before = await content()
  const steps: number[] = []
  await exportToDrive((part) => steps.push(part))
  expect(drive.only.content!.size).toBeGreaterThan(5_000_000)
  expect(drive.log.filter((line) => line.includes('/upload/'))).toEqual(['POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id'])
  expect(steps.at(-1)).toBe(1)
  expect(drive.only).toMatchObject({ name: 'meal-planner-library.json', mimeType: 'application/json' })
  expect(drive.files.get(drive.only.parents[0]!)).toMatchObject({ name: 'Meal Planner', mimeType: 'application/vnd.google-apps.folder' })

  await clear()
  const read: number[] = []
  await importFromDrive((await findBackup())!, (part) => read.push(part), load)
  expect(read.at(-1)).toBe(1)
  expect(await content()).toEqual(before)
})

test('later exports update the same file, also after it was renamed', async () => {
  await fill()
  await exportToDrive(quiet)
  const { id } = drive.only
  drive.only.name = 'Mine.json'
  await db.recipes.delete('pie')
  expect(await exportToDrive(quiet)).toMatchObject({ id, name: 'Mine.json' })
  expect(drive.only.id).toBe(id)
  expect(await drive.only.content!.text()).not.toContain('pie')
  expect(drive.log.filter((line) => line.startsWith('PATCH'))).toHaveLength(1)
  expect(readKnown()).toMatchObject({ id, exportedAt: expect.any(String) })
})

test('asks before it replaces what this browser has not seen', async () => {
  await fill()
  await exportToDrive(quiet)
  // A new browser finds the file by its mark.
  stored.clear()
  const question = (await exportToDrive(quiet)) as Question
  expect(question).toMatchObject({ reason: 'changed', file: { id: drive.only.id } })
  const old = drive.only.content
  // Changed again while the question was open.
  await drive.change(drive.only.id, new Blob(['other']))
  const next = (await exportToDrive(quiet, question.file)) as Question
  expect(next.reason).toBe('changed')
  expect(drive.only.content).not.toBe(old)
  expect(await drive.only.content!.text()).toBe('other')
  await exportToDrive(quiet, next.file)
  expect(await drive.only.content!.text()).toContain('meal-planner-library')
  // Another device writes it.
  await drive.change(drive.only.id, new Blob(['newer']))
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'changed' })
})

test('an empty app always asks, and importing first makes the file known', async () => {
  await fill()
  await exportToDrive(quiet)
  await clear()
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'empty' })
  stored.clear()
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'empty' })
  // A canceled import does not count.
  await importFromDrive((await findBackup())!, quiet, async () => false)
  expect(readKnown()).toBeUndefined()
  await importFromDrive((await findBackup())!, quiet, load)
  expect(await exportToDrive(quiet)).toMatchObject({ id: drive.only.id })
})

test('weeks and typed items are worth asking about too', async () => {
  await fill()
  await exportToDrive(quiet)
  stored.clear()
  await clear()
  await putMeal({ date: '2026-12-28', slot: 'dinner' }, 'own')
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'changed' })
  await clear()
  await db.typedItems.put({ id: 'a', text: 'Milk', checked: false, createdAt: 1 })
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'changed' })
  await clear()
  expect(await exportToDrive(quiet)).toMatchObject({ reason: 'empty' })
})

test('makes a new file, and a new folder, when the old ones are in the trash or gone', async () => {
  await fill()
  await exportToDrive(quiet)
  for (const file of drive.files.values()) file.trashed = true
  expect(await findBackup()).toBeUndefined()
  await exportToDrive(quiet)
  expect(drive.files.size).toBe(4)
  expect(drive.files.get(drive.only.parents[0]!)!.trashed).toBe(false)
  drive.files.delete(drive.only.id)
  expect(await findBackup()).toBeUndefined()
  await exportToDrive(quiet)
  expect(drive.only.trashed).toBe(false)
  expect(drive.files.size).toBe(4)
})

test.each([
  ['close', 'http://localhost:5173'],
  ['block', 'Allow pop-ups'],
  ['refuse', 'access was not given'],
  ['untick', 'access was not given'],
  ['invalid_client', 'Check the client ID'],
])('says what went wrong when Google’s window ends with %s', async (outcome, message) => {
  await disconnect()
  drive.window = outcome
  await expect(connect('id')).rejects.toThrow(message)
  expect(isConnected()).toBe(false)
})

test.each([
  [403, 'storageQuotaExceeded', 'Drive is full'],
  [403, 'accessNotConfigured', 'not turned on'],
  [403, 'userRateLimitExceeded', 'busy'],
  [503, 'backendError', 'busy'],
  [400, 'badRequest', 'error 400'],
])('explains error %i %s, at every step', async (status, reason, message) => {
  await fill()
  await exportToDrive(quiet)
  const before = drive.only.content
  for (const step of ['GET ', 'PATCH ', 'PUT ']) {
    drive.intercept = (method) => (`${method} ` === step ? { status, reason } : undefined)
    await expect(exportToDrive(quiet)).rejects.toThrow(message)
  }
  expect(drive.only.content).toBe(before)
  expect(isConnected()).toBe(true)
})

test('a lost connection changes nothing', async () => {
  await fill()
  await exportToDrive(quiet)
  const [before, known] = [drive.only.content, readKnown()]
  for (const step of ['GET', 'PATCH', 'PUT']) {
    drive.intercept = (method) => { if (method === step) throw new TypeError('Failed to fetch'); return undefined }
    await expect(exportToDrive(quiet)).rejects.toThrow('could not be reached')
  }
  expect(drive.only.content).toBe(before)
  expect(readKnown()).toEqual(known)
})

test('asks to connect again when the access runs out, also in the middle', async () => {
  await fill()
  drive.intercept = (method) => (method === 'POST' ? { status: 401, reason: 'authError' } : undefined)
  await expect(exportToDrive(quiet)).rejects.toThrow(AccessError)
  expect(isConnected()).toBe(false)
  await expect(findBackup()).rejects.toThrow('Connect again')
  drive.intercept = () => undefined
  await connect('id')
  await exportToDrive(quiet)
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3_600_000 })
  await expect(findBackup()).rejects.toThrow(AccessError)
})

test('keeps no token, and disconnecting takes the access away', async () => {
  await fill()
  await exportToDrive(quiet)
  expect([...stored.values()].join()).not.toContain('token')
  await disconnect()
  expect(drive.tokens.size).toBe(0)
  expect(isConnected()).toBe(false)
})

test('the file is the same as the export of everything', async () => {
  await fill()
  await exportToDrive(quiet)
  expect(await drive.only.content!.text()).toBe(await toBlob((await exportEverything())!.library).text())
})
