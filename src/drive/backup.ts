import { exportEverything, hasContent, toBlob } from '../data/exportLibrary'
import { findLibrary, readLibrary, writeLibrary, type DriveFile, type OnProgress } from './files'

const FILENAME = 'meal-planner-library.json'
const KEY = 'meal-planner-drive'

/** What this browser knows about the file in Drive. */
interface Known {
  id: string
  /** Of the content that this browser last wrote or read. */
  checksum?: string
  exportedAt?: string
}

export function readKnown(): Known | undefined {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

function remember(file: DriveFile, exportedAt = readKnown()?.exportedAt): void {
  localStorage.setItem(KEY, JSON.stringify({ id: file.id, checksum: file.md5Checksum, exportedAt } satisfies Known))
}

export const findBackup = (): Promise<DriveFile | undefined> => findLibrary(readKnown()?.id)

/** Why people have to agree before the file in Drive is replaced. */
export interface Question {
  file: DriveFile
  reason: 'changed' | 'empty'
}

/**
 * Exports everything to the one file in Drive. When that would replace something that this browser has not written or
 * read, or replace it with nothing, it writes nothing and returns a question. `agreed` is the file of that question.
 */
export async function exportToDrive(onProgress: OnProgress, agreed?: DriveFile): Promise<Question | DriveFile> {
  const file = await findBackup()
  if (file && !(agreed && agreed.id === file.id && agreed.md5Checksum === file.md5Checksum)) {
    const known = readKnown()
    if (!(await hasContent())) return { file, reason: 'empty' }
    if (known?.id !== file.id || !known.checksum || known.checksum !== file.md5Checksum) return { file, reason: 'changed' }
  }
  const { library } = (await exportEverything())!
  const written = await writeLibrary(toBlob(library), FILENAME, file?.id, onProgress)
  remember(written, new Date().toISOString())
  return written
}

/** Gives the file's text to `load`, which says whether it was imported. */
export async function importFromDrive(file: DriveFile, onProgress: OnProgress, load: (text: string) => Promise<boolean>): Promise<void> {
  if (await load(await readLibrary(file, onProgress))) remember(file)
}
