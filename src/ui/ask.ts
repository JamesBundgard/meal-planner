export type Ask = (question: string, action: string) => Promise<boolean>

let current: Ask = async (question) => confirm(question)

/** Asks a yes or no question. `action` names what a yes does. */
export const ask: Ask = (question, action) => current(question, action)

/** For places where the browser's own dialogs do not work. */
export function setAsk(next: Ask): void {
  current = next
}
