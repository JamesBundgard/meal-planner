/** Lets the app reach its own files in Google Drive: https://developers.google.com/identity/oauth2/web/reference/js-reference */

import { UserError } from '../domain/userError'

interface TokenResponse {
  access_token: string
  /** Seconds. */
  expires_in: number | string
  error?: string
}

interface Google {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string
        scope: string
        /** Empty asks only when Google has to. */
        prompt: string
        callback(response: TokenResponse): void
        error_callback(error: { type: string }): void
      }): { requestAccessToken(): void }
      hasGrantedAllScopes(response: TokenResponse, scope: string): boolean
      revoke(token: string, done: () => void): void
    }
  }
}

declare global {
  var google: Google | undefined
}

/** The access has run out or was taken away, so people have to connect again. */
export class AccessError extends UserError {}

/** Public, not a secret. Empty when Google Drive is not set up. */
export const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''
/** Only files that this app made. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SCRIPT = 'https://accounts.google.com/gsi/client'

/** Only here, so that it is gone when the app is closed. */
let access: { token: string; until: number } | undefined

let loading: Promise<void> | undefined

/** Loads Google's script. It has to be there before the tap that connects, or the browser blocks the window. */
export function loadGoogle(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    if (globalThis.google?.accounts?.oauth2) return resolve()
    const script = document.createElement('script')
    script.src = SCRIPT
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      loading = undefined
      reject(new UserError('Google could not be reached. Check your connection, then try again.'))
    }
    document.head.append(script)
  })
  return loading
}

export const isConnected = (): boolean => access !== undefined && Date.now() < access.until

/** The token for a request. */
export function getToken(): string {
  if (!isConnected()) throw expired()
  return access!.token
}

/** Forgets the token, because Google no longer takes it. */
export function expired(): AccessError {
  access = undefined
  return new AccessError('Your connection to Google Drive has run out. Connect again, then repeat what you did.')
}

/** Opens Google's window. Call it straight from a tap, or the browser blocks the window. */
export function connect(clientId = CLIENT_ID): Promise<void> {
  return new Promise((resolve, reject) => {
    const { oauth2 } = globalThis.google!.accounts
    const refused = () => reject(new UserError('Google Drive was not connected, because access was not given. Connect again and allow it.'))
    oauth2
      .initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        prompt: '',
        callback(response) {
          if (response.error && response.error !== 'access_denied') {
            return reject(new UserError(`Google refused the connection (${response.error}). Check the client ID and its settings in Google Cloud.`))
          }
          if (response.error || !oauth2.hasGrantedAllScopes(response, SCOPE)) return refused()
          // A minute less, so that it does not run out on the way.
          access = { token: response.access_token, until: Date.now() + (Number(response.expires_in) - 60) * 1000 }
          resolve()
        },
        error_callback({ type }) {
          if (type === 'popup_failed_to_open') return reject(new UserError('Your browser blocked Google’s window. Allow pop-ups for this app, then try again.'))
          if (type !== 'popup_closed') return reject(new UserError('Google’s window did not work. Try again.'))
          // The page can't see an error that Google shows in its window.
          reject(new UserError(`Google’s window was closed before it was done. If it showed an error, check that the client ID is right and allows ${location.origin}.`))
        },
      })
      .requestAccessToken()
  })
}

/** Takes the access away, on all devices. Files in Drive stay. */
export function disconnect(): Promise<void> {
  const token = access?.token
  access = undefined
  return new Promise((resolve) => (token && globalThis.google ? globalThis.google.accounts.oauth2.revoke(token, resolve) : resolve()))
}
