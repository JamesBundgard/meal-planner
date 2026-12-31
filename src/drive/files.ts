import { UserError } from '../domain/userError'
import { expired, getToken } from './auth'

/** A file as Google Drive describes it. Sizes are text there. */
export interface DriveFile {
  id: string
  name: string
  size?: string
  modifiedTime: string
  md5Checksum?: string
  trashed?: boolean
}

export type OnProgress = (part: number) => void

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FIELDS = 'id,name,size,modifiedTime,md5Checksum,trashed'
const FOLDER = { name: 'Meal Planner', mimeType: 'application/vnd.google-apps.folder' }

/** Marks what this app made, whatever people call it later. Only this app sees the marks. */
type Mark = 'library' | 'folder'
const markOf = (mark: Mark) => ({ appProperties: { mealPlanner: mark } })

class NotFound extends UserError {}

const offline = () => new UserError('Google Drive could not be reached. Check your connection, then try again.')

/** What an answer other than a success means. */
function problem(status: number, body: string): UserError {
  if (status === 401) return expired()
  if (status === 404) return new NotFound('The file is no longer in Google Drive. Try again to make a new one.')
  if (/storageQuotaExceeded/.test(body)) return new UserError('Your Google Drive is full. Make room there, then try again.')
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project/.test(body)) {
    return new UserError('The Google Drive API is not turned on in the Google Cloud project. Turn it on, wait a few minutes, then try again.')
  }
  if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(body)) return expired()
  if (status === 429 || status >= 500 || /[rR]ateLimitExceeded/.test(body)) return new UserError('Google Drive is busy. Try again in a minute.')
  return new UserError(`Google Drive refused this (error ${status}). Try again.`)
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = { ...init.headers, Authorization: `Bearer ${getToken()}` }
  const response = await fetch(url, { ...init, headers }).catch(() => {
    throw offline()
  })
  if (!response.ok) throw problem(response.status, await response.text().catch(() => ''))
  return response
}

const json = (value: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(value) })

async function search(mark: Mark): Promise<DriveFile | undefined> {
  const q = `appProperties has { key='mealPlanner' and value='${mark}' } and trashed = false`
  const query = new URLSearchParams({ q, orderBy: 'modifiedTime desc', pageSize: '1', fields: `files(${FIELDS})` })
  const { files } = (await (await request(`${API}?${query}`)).json()) as { files: DriveFile[] }
  return files[0]
}

/** Finds the library by the id it had, or else by its mark. One in the trash does not count. */
export async function findLibrary(id?: string): Promise<DriveFile | undefined> {
  if (id) {
    try {
      const file = await readFile(id)
      if (!file.trashed) return file
    } catch (error) {
      if (!(error instanceof NotFound)) throw error
    }
  }
  return search('library')
}

const readFile = async (id: string): Promise<DriveFile> =>
  (await request(`${API}/${encodeURIComponent(id)}?${new URLSearchParams({ fields: FIELDS })}`)).json()

async function findOrMakeFolder(): Promise<string> {
  const found = await search('folder')
  if (found) return found.id
  const made = await request(`${API}?fields=id`, { method: 'POST', ...json({ ...FOLDER, ...markOf('folder') }) })
  return ((await made.json()) as { id: string }).id
}

/**
 * Writes the library over the file with this id, or as a new file. The upload is of the resumable kind, because others
 * end at 5 MB. The file only changes once all of it has arrived.
 */
export async function writeLibrary(data: Blob, name: string, id: string | undefined, onProgress: OnProgress): Promise<DriveFile> {
  const about = id ? {} : { name, mimeType: 'application/json', parents: [await findOrMakeFolder()], ...markOf('library') }
  const { headers, body } = json(about)
  const start = await request(`${UPLOAD}${id ? `/${encodeURIComponent(id)}` : ''}?uploadType=resumable&fields=id`, {
    method: id ? 'PATCH' : 'POST',
    headers: { ...headers, 'X-Upload-Content-Type': 'application/json', 'X-Upload-Content-Length': String(data.size) },
    body,
  })
  const address = start.headers.get('Location')
  if (!address) throw new UserError('Google Drive did not start the upload. Try again.')
  const file = await readFile((JSON.parse(await send(address, data, onProgress)) as { id: string }).id)
  if (Number(file.size) !== data.size) throw new UserError('The file in Google Drive is not complete. Try again.')
  return file
}

/** With XMLHttpRequest, because fetch can't tell how far an upload is. The address itself gives the access. */
const send = (address: string, data: Blob, onProgress: OnProgress) =>
  new Promise<string>((resolve, reject) => {
    const upload = new XMLHttpRequest()
    upload.open('PUT', address)
    upload.setRequestHeader('Content-Type', 'application/json')
    upload.upload.onprogress = ({ loaded }) => onProgress(Math.min(1, loaded / data.size))
    upload.onload = () => (upload.status >= 200 && upload.status < 300 ? resolve(upload.responseText) : reject(problem(upload.status, upload.responseText)))
    upload.onerror = () => reject(offline())
    upload.send(data)
  })

export async function readLibrary(file: DriveFile, onProgress: OnProgress): Promise<string> {
  const response = await request(`${API}/${encodeURIComponent(file.id)}?alt=media`)
  const size = Number(file.size)
  const parts: Uint8Array<ArrayBuffer>[] = []
  let loaded = 0
  try {
    for (const reader = response.body!.getReader(); ; ) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      loaded += value.length
      if (size) onProgress(Math.min(1, loaded / size))
    }
  } catch {
    throw offline()
  }
  return new Blob(parts).text()
}
