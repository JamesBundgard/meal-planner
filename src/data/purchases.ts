import { keyText, type ItemKey } from '../domain/itemKey'
import type { OwnAmount, Purchase } from '../domain/shoppingList'
import type { StoredOwnAmount, StoredPurchase } from './db'

/** The same on every device, so that two that tick one item don't make two of it. */
export const purchaseId = (week: string, key: ItemKey): string => `${week}:${keyText(key)}`

/** A decision about an item in a week, as it is stored. */
export function toStored(week: string, decision: Purchase): StoredPurchase
export function toStored(week: string, decision: OwnAmount): StoredOwnAmount
export function toStored<T extends Purchase | OwnAmount>(week: string, decision: T): T & { week: string; id: string } {
  return { ...decision, week, id: purchaseId(week, decision.key) }
}
