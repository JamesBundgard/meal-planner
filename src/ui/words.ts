/** "1 plan" or "3 plans". */
export const count = (number: number, word: string): string => `${number} ${word}${number === 1 ? '' : 's'}`

/** "9.1 MB" or "12 KB". */
export const formatSize = (bytes: number): string => (bytes < 1e6 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`)
