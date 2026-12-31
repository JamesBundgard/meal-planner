/** Everything about how a row is stored as a document. Other programs write these documents too, so do not change it. */

const SAFE = /^[A-Za-z0-9_\-.~:@+]+$/
const MAX = 200

/** 53 bits, from cyrb53. */
function hash(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16)
}

/**
 * The document id for a primary key. Keys of letters, digits and _ - . ~ : @ + stay as they are. Others become "~~" and
 * the key's UTF-8 bytes, with ~XX (hex) for all but letters, digits and _ - . : @ +: "ground beef" is "~~ground~20beef".
 * An id over 200 characters is cut to 180 and gets "~~" and a hash of the whole key.
 */
export function toDocId(key: string): string {
  if (SAFE.test(key) && !key.startsWith('~~') && key !== '.' && key !== '..' && key.length <= MAX) return key
  const bytes = [...new TextEncoder().encode(key)]
  const id = `~~${bytes
    .map((byte) => {
      const char = String.fromCharCode(byte)
      return /[A-Za-z0-9_\-.:@+]/.test(char) ? char : `~${byte.toString(16).toUpperCase().padStart(2, '0')}`
    })
    .join('')}`
  return id.length <= MAX ? id : `${id.slice(0, 180)}~~${hash(key)}`
}

/** A row as text that is equal for equal rows, whatever the order of their fields. Undefined fields do not count. */
export function toText(row: unknown): string {
  return JSON.stringify(row, (_, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  )
}
