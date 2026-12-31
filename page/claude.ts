/** The parts of window.claude that this page uses. */
export interface DocSnapshot {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
}

export interface ClaudeDb {
  collection(path: string): {
    doc(id: string): {
      get(): Promise<DocSnapshot>
      set(data: Record<string, unknown>): Promise<void>
      delete(): Promise<void>
    }
    onSnapshot(
      next: (snapshot: { docs: DocSnapshot[]; metadata: DocSnapshot['metadata'] }) => void,
      error?: (error: { code: string }) => void,
    ): () => void
  }
}

export interface ClaudeAssets {
  upload(blob: Blob): Promise<{ id: string; url: string }>
}

export interface Claude {
  use(name: 'db'): Promise<ClaudeDb | null>
  use(name: 'assets'): Promise<ClaudeAssets | null>
}
