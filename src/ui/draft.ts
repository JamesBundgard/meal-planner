interface Hot {
  data?: unknown
  snapshot?(read: () => unknown): void
  ready?(callback: (data: unknown) => void): void
}

/** Only there when the app runs as a page in Claude, where a new version reloads it. */
const hot = (globalThis as { claude?: { hot?: Hot } }).claude?.hot

let kept = new Promise<unknown>((resolve) => {
  if (hot?.ready) hot.ready(resolve)
  else resolve(hot?.data)
})

/** Keeps unsaved text across a reload. `read` returns undefined when there is nothing to keep. */
export function keepDraft(name: string, read: () => unknown): void {
  hot?.snapshot?.(() => ({ name, draft: read() }))
}

export function dropDraft(): void {
  hot?.snapshot?.(() => ({}))
}

/** The text that was kept under this name, once. */
export async function takeDraft<T>(name: string): Promise<T | undefined> {
  const data = (await kept) as { name?: string; draft?: T } | undefined
  if (data?.name !== name) return undefined
  kept = Promise.resolve(undefined)
  return data.draft
}
