import type { RecipeIngredient, Shop } from './ingredient'

/** Words about what to do at home. What is left of a preparation says what to look for in the shop. */
const AT_HOME = new RegExp(
  '\\b(?:chopped|minced|sliced|diced|cubed|cut|cored|peel|peeled|peel\\+seed|unpeeled|halved|quartered|trimmed|divided|rinsed|drained|' +
    'undrained|patted|picked|thawed|deveined|pounded|stemmed|seeded|pitted|toasted|crumbled|grated|shredded|softened|melted|smashed|crushed|' +
    'torn|shaved|warmed|split|separated|removed|discarded|reserved|poked|broken|washed|cooked|chilled|beaten|mashed|packed(?! in)|only|needed|' +
    'optional|room temperature|to taste|leaves|florets|yolks|zest|juice|wedges|extra|salt|from the jar|marinade|unpeeled|coarse|fine|with the)\\b|^for\\b',
  'i',
)

function readNotes(preparation = ''): string[] {
  // The brackets of "(21 to 25 per pound)" and the dash of "crumbled – with blueberry coating" also end a part.
  return preparation.split(/[,;]\s*(?:and |then )?|\s[–—]\s|[()]/).map((part) => part.trim()).filter((part) => part && !AT_HOME.test(part))
}

/** Comes with the ingredient itself, so it adds nothing to buy: the oil from a jar of tomatoes. */
const COMES_ALONG = /^(?:oil from the jar|marinade|celery leaves)\b/i

/** Reads what a line means in the shop. Undefined when it says nothing beyond its amount. */
export function readShop({ text, amount, equivalent, preparation = '' }: Omit<RecipeIngredient, 'shop'>): Shop | undefined {
  const notes = [...new Set(readNotes(preparation))]
  const has = (word: RegExp) => word.test(preparation)
  const part = has(/\bjuice\b/i) ? 'juice' : has(/\bzest\b/i) ? 'zest' : has(/\bwedges\b/i) && !amount ? 'wedges' : undefined
  const shop: Shop = {
    ...(notes.length && { notes }),
    ...(part && { part }),
    ...(equivalent && has(/with the wedges/i) && { hasWedges: true }),
    // A pinch is too little to be "extra".
    ...((amount ? has(/\bplus (?:extra|salt)\b/i) : !/^(?:a )?pinch\b/i.test(text)) && { isExtra: true }),
    ...(COMES_ALONG.test(preparation) && { isIncluded: true }),
  }
  return Object.keys(shop).length ? shop : undefined
}

/** A line with what it means in the shop. Use it for every line that is new or changed. */
export function withShop(entry: RecipeIngredient): RecipeIngredient {
  const { shop: _, ...line } = entry
  const shop = readShop(line)
  return { ...line, ...(shop && { shop }) }
}
