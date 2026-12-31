/** Stands in for Google in tests: its sign-in, and the part of the Drive API that the app uses. The app never loads it. */

interface FakeFile {
  id: string
  name: string
  mimeType: string
  parents: string[]
  appProperties: Record<string, string>
  trashed: boolean
  modifiedTime: string
  content?: Blob
  md5Checksum?: string
}

const SESSION = 'https://upload.test/'

export class FakeDrive {
  readonly files = new Map<string, FakeFile>()
  /** Every request, as "METHOD url". */
  readonly log: string[] = []
  /** Answers instead of Drive when it returns something. Throwing is a lost connection. */
  intercept: (method: string, url: string) => { status: number; reason?: string } | undefined = () => undefined
  /** What Google's window does. */
  window: 'allow' | 'refuse' | 'untick' | 'close' | 'block' | string = 'allow'
  tokens = new Set<string>()
  /** Milliseconds for each tenth of an upload. */
  delay = 0
  private count = 0
  private readonly sessions = new Map<string, { id?: string; about: Partial<FakeFile> }>()
  private readonly restore: Record<string, unknown> = {}

  install(): this {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the class below has a "this" of its own
    const drive = this
    const google = {
      accounts: {
        oauth2: {
          initTokenClient: (config: { callback(response: object): void; error_callback(error: { type: string }): void }) => ({
            requestAccessToken: () =>
              setTimeout(() => {
                if (drive.window === 'close') return config.error_callback({ type: 'popup_closed' })
                if (drive.window === 'block') return config.error_callback({ type: 'popup_failed_to_open' })
                if (drive.window === 'refuse') return config.callback({ error: 'access_denied' })
                if (!['allow', 'untick'].includes(drive.window)) return config.callback({ error: drive.window })
                const token = `token ${++drive.count}`
                drive.tokens.add(token)
                config.callback({ access_token: token, expires_in: 3599 })
              }),
          }),
          hasGrantedAllScopes: () => drive.window !== 'untick',
          revoke: (token: string, done: () => void) => (drive.tokens.delete(token), done()),
        },
      },
    }
    class Upload {
      status = 0
      responseText = ''
      upload: { onprogress?: (event: { loaded: number }) => void } = {}
      onload?: () => void
      onerror?: () => void
      private address = ''
      open(_: string, address: string) { this.address = address }
      setRequestHeader() {}
      async send(data: Blob) {
        try {
          for (let part = 1; part <= 10; part++) {
            if (drive.delay) await new Promise((resolve) => setTimeout(resolve, drive.delay))
            this.upload.onprogress?.({ loaded: Math.floor((data.size * part) / 10) })
          }
          const response = await drive.finish(this.address, data)
          this.status = response.status
          this.responseText = await response.text()
        } catch {
          return this.onerror?.()
        }
        this.onload?.()
      }
    }
    for (const [name, value] of Object.entries({ google, fetch: this.fetch, XMLHttpRequest: Upload })) {
      this.restore[name] = (globalThis as Record<string, unknown>)[name]
      ;(globalThis as Record<string, unknown>)[name] = value
    }
    return this
  }

  uninstall(): void {
    Object.assign(globalThis, this.restore)
  }

  /** The library file, if there is just one. */
  get only(): FakeFile {
    const found = [...this.files.values()].filter(({ content, trashed }) => content && !trashed)
    if (found.length !== 1) throw new Error(`There are ${found.length} files`)
    return found[0]!
  }

  /** As if another device had written the file. */
  async change(id: string, content: Blob): Promise<void> {
    const digest = await crypto.subtle.digest('SHA-256', await content.arrayBuffer())
    const md5Checksum = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    Object.assign(this.files.get(id)!, { content, md5Checksum, modifiedTime: new Date().toISOString() })
  }

  private answer(value: unknown, status = 200, headers?: Record<string, string>): Response {
    return new Response(JSON.stringify(value), { status, headers })
  }

  private refuse(status: number, reason = ''): Response {
    return this.answer({ error: { code: status, message: reason, errors: [{ domain: 'global', reason, message: reason }] } }, status)
  }

  private show(file: FakeFile) {
    const { content, ...rest } = file
    return { ...rest, ...(content && { size: String(content.size) }) }
  }

  private make(about: Partial<FakeFile>): FakeFile {
    const file: FakeFile = {
      id: `file${++this.count}`, name: '', mimeType: '', parents: [], appProperties: {}, trashed: false, modifiedTime: new Date().toISOString(), ...about,
    }
    this.files.set(file.id, file)
    return file
  }

  private readonly fetch = async (address: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(address)
    const method = init.method ?? 'GET'
    this.log.push(`${method} ${address}`)
    const instead = this.intercept(method, address)
    if (instead) return this.refuse(instead.status, instead.reason)
    const headers = init.headers as Record<string, string>
    if (!this.tokens.has(headers.Authorization!.replace('Bearer ', ''))) return this.refuse(401, 'authError')
    const id = /\/files\/([^/]+)$/.exec(url.pathname)?.[1]
    const file = id ? this.files.get(id) : undefined
    if (id && !file) return this.refuse(404, 'notFound')

    const about = init.body ? (JSON.parse(init.body as string) as Partial<FakeFile>) : {}
    if (url.pathname.startsWith('/upload/')) {
      const session = `${SESSION}${++this.count}`
      this.sessions.set(session, { id, about })
      return new Response(null, { headers: { Location: session } })
    }
    if (method === 'POST') return this.answer({ id: this.make(about).id })
    if (file) return url.searchParams.get('alt') === 'media' ? new Response(file.content) : this.answer(this.show(file))
    const mark = /value='(\w+)' } and trashed = false$/.exec(url.searchParams.get('q')!)![1]
    const found = [...this.files.values()].filter(({ appProperties, trashed }) => !trashed && appProperties.mealPlanner === mark)
    return this.answer({ files: found.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime)).slice(0, 1).map(this.show) })
  }

  private async finish(session: string, content: Blob): Promise<Response> {
    this.log.push(`PUT ${session}`)
    const instead = this.intercept('PUT', session)
    if (instead) return this.refuse(instead.status, instead.reason)
    const { id, about } = this.sessions.get(session)!
    const file = id ? this.files.get(id)! : this.make(about)
    await this.change(file.id, content)
    return this.answer({ id: file.id })
  }
}
