import { joinHome, type HomeItem } from './home'
import { toText } from './toText'

/** Food at home that is different here and in a file. */
export interface HomeConflict {
  /** Of the ingredient, as it is here. */
  id: string
  name: string
  own: HomeItem
  file: HomeItem
}

/** Replace these, which someone has seen, or keep the own ones. What is new is added either way. */
export type HomeDecision = HomeConflict[] | 'keep'

/** Compares the food at home in a file with the own. `toOwn` gives the id that an ingredient has here. */
export function matchHomeItems(items: HomeItem[], stored: HomeItem[], toOwn: (id: string) => string, names: ReadonlyMap<string, string>): { added: HomeItem[]; different: HomeItem[]; conflicts: HomeConflict[] } {
  // Two ingredients of a file can be one here.
  const placed = new Map<string, HomeItem>()
  for (const item of items) {
    const id = toOwn(item.ingredientId)
    const other = placed.get(id)
    placed.set(id, other ? joinHome(other, item, id) : { ...item, ingredientId: id })
  }
  const mine = new Map(stored.map((item) => [item.ingredientId, item]))
  const added = [...placed.values()].filter(({ ingredientId }) => !mine.has(ingredientId))
  const different = [...placed.values()].filter((item) => mine.has(item.ingredientId) && toText(mine.get(item.ingredientId)) !== toText(item))
  const conflicts = different.map((file) => ({ id: file.ingredientId, name: names.get(file.ingredientId) ?? file.ingredientId, own: mine.get(file.ingredientId)!, file }))
  return { added, different, conflicts }
}
