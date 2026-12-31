import type { HistoryState, RouterHistory } from 'vue-router'

type Listener = Parameters<RouterHistory['listen']>[0]

const PLAIN = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/

/** Hex for a part that is not plain, or that would look like something else. */
const toPart = (text: string) =>
  PLAIN.test(text) && !/^[qx]-/.test(text)
    ? text
    : `x-${[...new TextEncoder().encode(text)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`

function fromPart(part: string): string {
  if (!part.startsWith('x-')) return part
  return new TextDecoder().decode(Uint8Array.from(part.slice(2).match(/../g) ?? [], (hex) => parseInt(hex, 16)))
}

/**
 * A route as a plain name of letters, digits and hyphens, the only kind of hash that the page's own address passes on:
 * "/recipes/bean-chili?servings=4" is "recipes--bean-chili--q-servings-4".
 */
export function toName(route: string): string {
  const [path = '', query = ''] = route.split('?')
  const parts = path.split('/').filter(Boolean).map((part) => toPart(decodeURIComponent(part)))
  for (const [name, value] of new URLSearchParams(query)) parts.push(`q-${name}-${toPart(value)}`)
  return parts.join('--')
}

export function fromName(name: string): string {
  const path: string[] = []
  const query = new URLSearchParams()
  for (const part of name.split('--').filter(Boolean)) {
    const [, key, value] = /^q-([A-Za-z0-9]+)-(.+)$/.exec(part) ?? []
    if (key && value) query.append(key, fromPart(value))
    else path.push(encodeURIComponent(fromPart(part)))
  }
  return `/${path.join('/')}${query.size ? `?${query}` : ''}`
}

interface PageState extends HistoryState {
  back: string | null
  current: string
  forward: string | null
  position: number
}

/** Vue Router history on plain hashes. Each page is an entry in the browser's history, so the back gesture works. */
export function createPageHistory(): RouterHistory {
  const listeners = new Set<Listener>()
  const nameNow = () => window.location.hash.slice(1)
  let silent = false

  function read(): PageState | undefined {
    const state = window.history.state as PageState | null
    return state && typeof state.current === 'string' && toName(state.current) === nameNow() ? state : undefined
  }
  const write = (next: PageState) => window.history.replaceState(next, '', `#${toName(next.current)}`)

  let state: PageState = read() ?? { back: null, current: fromName(nameNow()), forward: null, position: 0 }

  function onChange() {
    const name = nameNow()
    const next = read()
    if (next ? next.position === state.position && next.current === state.current : name === toName(state.current)) return
    const from = state
    // Without a state, someone followed or typed a link to a name.
    state = next ?? { back: from.current, current: fromName(name), forward: null, position: from.position + 1 }
    if (!next) write(state)
    const delta = state.position - from.position
    if (silent) {
      silent = false
      return
    }
    const information = { type: 'pop', direction: delta > 0 ? 'forward' : delta < 0 ? 'back' : '', delta } as Parameters<Listener>[2]
    for (const listener of listeners) listener(state.current, from.current, information)
  }
  window.addEventListener('popstate', onChange)
  window.addEventListener('hashchange', onChange)

  return {
    base: '',
    get location() {
      return state.current
    },
    get state() {
      return state
    },
    push(to, data) {
      write({ ...state, forward: to })
      state = { ...data, back: state.current, current: to, forward: null, position: state.position + 1 }
      // Setting the hash tells whoever shows the page about it, unlike pushState.
      window.location.hash = toName(to)
      write(state)
    },
    replace(to, data) {
      state = { ...state, ...data, current: to }
      write(state)
    },
    go(delta, triggerListeners = true) {
      silent = !triggerListeners
      window.history.go(delta)
    },
    listen(callback) {
      listeners.add(callback)
      return () => listeners.delete(callback)
    },
    createHref: (location) => `#${toName(location)}`,
    destroy() {
      listeners.clear()
      window.removeEventListener('popstate', onChange)
      window.removeEventListener('hashchange', onChange)
    },
  }
}
