import type { ListedItem, ListedTyped } from '../data/shopping'
import { keyText } from '../domain/itemKey'

/** Tells an item apart from those of all lists. Only planned ones belong to a week. */
export const idOf = (item: ListedItem | ListedTyped): string => ('week' in item ? `${item.week} ${keyText(item.key)}` : item.id)

export const isTicked = (item: ListedItem | ListedTyped): boolean => ('week' in item ? item.isChecked : item.checked)
