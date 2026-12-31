import { plural } from './plural'
import { COUNTED, measureOf, NUMBER as AMOUNT_NUMBER, PACKAGES, parseAmount, toNumber, unitNamed, type Amount } from './units'

/** What a line of text says. `name` is what to buy, as written. */
export interface LineParts {
  text: string
  name: string
  amount?: Amount
  /** The same amount in another way: "10 ounces (10 cups)", or 2 cans for 30 ounces. */
  equivalent?: Amount
  preparation?: string
}

const NUMBER = '[\\d¼½¾⅓⅔⅛⅜⅝⅞]'
/** One number, or a range such as "2-3". */
const AMOUNT = `(?:${AMOUNT_NUMBER})(?:\\s*[-–]\\s*(?:${AMOUNT_NUMBER}))?`
const COUNTED_BY_WORD = new Map(COUNTED.flatMap((unit): [string, string][] => [[unit, unit], [plural(unit), unit]]))

const SIZE_WORD = /^(extra-large|extra-small|small|medium|large|thin)\s+/i
/** "10 cups" or "8 ounces each", and nothing else. */
const OTHER_MEASURE = new RegExp(`^(${NUMBER}[\\d\\s¼½¾⅓⅔⅛⅜⅝⅞.]*)(cups?|tablespoons?|teaspoons?|ounces?|oz|pounds?|lbs?|grams?|g|ml)( each)?$`, 'i')
const LEADING =
  /^((?:(?:coarsely|finely|roughly|freshly) )?(?:chopped|minced|diced|grated|shredded|packed|crumbled|melted|softened|thawed|torn|ripe but firm|ripe)|thinly sliced)(?:\s+|$)/i
const TRAILING =
  /\s+((?:(?:sliced|cut|torn|chopped|broken)\s+(?:into|in|on|cross|length|thin|fine|coarse)|for (?:serving|frying|garnish|drizzling|seasoning|cooking|brining|sprinkling|dusting|greasing)|to taste|as needed)\b.*)$/i
const HERB = /^(fresh (?:basil|parsley|cilantro|mint|oregano|thyme|sage|rosemary|dill|chives|tarragon|marjoram)) leaves$/i

/** A third has no end as a decimal. Four places scale and print as thirds again. */
const round = (value: number): number => Number(value.toFixed(4))

/** Reads "15-ounce" or "6- to 8-ounce" as an amount, with the higher end of a range. Undefined for "6-inch". */
function readSize(size: string): Amount | undefined {
  const match = /^(?:.*\bto )?(\S+?)[\s-]*(fluid ounce|ounce|pound|gram|kg|g|ml|l)$/i.exec(size)
  if (!match) return undefined
  const quantity = parseAmount(match[1]!)?.amount
  const word = match[2]!.toLowerCase()
  return quantity === undefined ? undefined : { quantity, unit: unitNamed(word) ?? word }
}

/** Writes "5-7 oz" and "5- to 7-ounce" alike. */
const spellSize = (text: string) =>
  text
    .replace(/(\d)\s*[-–]\s*(?=\d)/, '$1- to ')
    .replace(/[\s-]*(?:fluid|fl\.?)[\s-]*(?:ounces?|oz)\b\.?/i, '-fluid ounce')
    .replace(/(?<!fluid)[\s-]*(?:ounces?|oz)\b\.?/i, '-ounce')
    .replace(/[\s-]*(?:pounds?|lbs?)\b\.?/i, '-pound')

function readPiece(input: string): LineParts {
  const plain = input.trim()
    .replace(/\bextra (?=(?:large|small|virgin)\b)/gi, 'extra-')
    .replace(/\bbnls sknls\b/i, 'boneless, skinless')
    .replace(/^(?:an? )?(?=(?:pinch|dash|handful|bunch)\b)/i, '1 ')
    // Commas inside a name, kept from being read as the start of preparation.
    .replace(/\bboneless,? skinless\b/i, 'boneless\u0001 skinless')
    .replace(/(-grain), (?=.*-grain)/g, '$1\u0001 ')
    .replace(/\bwith garlic, basil, and oregano\b/i, 'with garlic\u0001 basil\u0001 and oregano')
  const read = parseAmount(plain)
  // Buy enough for the upper end of a range.
  const quantity = read?.maxAmount ?? read?.amount
  let unit = read?.unit
  let rest = read?.rest ?? plain
  let amount: Amount | undefined
  let equivalent: Amount | undefined
  const preparation: string[] = []

  const readEquivalent = (inside: string): Amount | undefined => {
    const match = OTHER_MEASURE.exec(inside)
    if (!match) return undefined
    const other = parseAmount(match[3] ? inside.slice(0, -match[3].length) : inside)
    if (!other?.unit) return undefined
    return { quantity: round(other.amount * (match[3] ? (quantity ?? 1) : 1)), unit: other.unit }
  }

  if (quantity !== undefined) {
    if (!unit) rest = rest.replace(/^(?:fluid|fl\.?)\s*(?:ounces?|oz)\b\.?\s*/i, () => ((unit = 'fluid ounce'), ''))
    let size: string | undefined
    rest = rest.replace(/^\(([^()]*)\)\s*/, (found, inside: string) => {
      if (unit) return (equivalent = readEquivalent(inside)) ? '' : found
      size = spellSize(inside)
      return ''
    })
    if (!unit) {
      let word = ''
      rest = rest.replace(SIZE_WORD, (_, found: string) => ((word = found.toLowerCase()), ''))
      const counted = /^([a-z]+)\s+(?:of\s+)?(?!steaks?\b)(.+)$/i.exec(rest)
      const container = counted && COUNTED_BY_WORD.get(counted[1]!.toLowerCase())
      if (container) rest = counted[2]!
      unit = [word, container].filter(Boolean).join(' ') || undefined
      const measured = size ? readSize(size) : undefined
      const total = measured && { quantity: round(measured.quantity * quantity), unit: measured.unit! }
      if (total && container && PACKAGES.has(container)) {
        amount = total
        equivalent = { quantity, unit: `${size} ${container}` }
      } else if (size) {
        preparation.push(size)
        equivalent = total
      }
    }
    amount ??= { quantity: round(quantity), ...(unit && { unit }) }
  }

  rest = rest.replace(/\s*\(([^()]*)\)/g, (found, inside: string, offset: number) => {
    const before = rest.slice(0, offset)
    // Only a part of the whole, as in "3 ounces cheese, 2 ounces grated (1 cup)".
    const isPart = new RegExp(`[,;].*${NUMBER}[\\d\\s¼½¾⅓⅔⅛]* ?(?:cups?|tablespoons?|ounces?|pounds?)\\b`, 'i').test(before)
    const fruit = /^(\d+) (?:lemon|lime|orange)s?(?:, (.*))?$/i.exec(inside)
    if (fruit) {
      equivalent = { quantity: Number(fruit[1]) }
      return fruit[2] ? `, ${fruit[2]}` : ''
    }
    const other = isPart ? undefined : readEquivalent(inside)
    if (!other) return found
    equivalent ??= other
    return ''
  })

  const comma = rest.search(/\s*(?:[,;]|\s[–—]\s|\s\(|\splus\s)/)
  let name = (comma < 0 ? rest : rest.slice(0, comma)).trim()
  const after = comma < 0 ? '' : rest.slice(comma).replace(/^\s*[,;]?\s*/, '').trim()
  // Canned diced tomatoes are sold as such.
  const isSoldPrepared = equivalent?.unit !== undefined && [...PACKAGES].some((container) => equivalent!.unit!.endsWith(container))
  for (let found = LEADING.exec(name); found && !isSoldPrepared && !PACKAGES.has(unit ?? ''); found = LEADING.exec(name)) {
    preparation.push(found[1]!.toLowerCase())
    name = name.slice(found[0].length)
  }
  let purpose = ''
  name = name.replace(TRAILING, (_, words: string) => ((purpose = words), ''))
  name = name.replace(HERB, (_, herb: string) => (preparation.push('leaves'), herb))
  const inner = /^(garlic|celery) (clove|rib|stalk)s?$/i.exec(name)
  if (inner && amount && !amount.unit) {
    name = inner[1]!
    amount.unit = /^clove/i.test(inner[2]!) ? 'clove' : 'rib'
  }
  const fruit = /^(lemon|lime|orange) (zest|juice|wedges)$/i.exec(name)
  // "Orange juice" without an amount is a carton.
  if (fruit && (amount || !/^orange juice$/i.test(name))) {
    name = fruit[1]!
    // "grated" and "zest" are one form.
    preparation.push([preparation.pop(), fruit[2]!.toLowerCase()].filter(Boolean).join(' '))
  }
  if (purpose) preparation.push(purpose)
  if (after) preparation.push(after)
  // A pinch is nothing to add up or to buy.
  if (amount?.unit === 'pinch') amount = undefined
  const restore = (words: string) => words.replace(/\u0001/g, ',')
  return {
    text: input.trim(),
    name: restore(name),
    ...(amount && { amount }),
    ...(amount && equivalent && { equivalent }),
    ...(preparation.length && { preparation: restore(preparation.join(', ')).replace(/, \(/g, ' (').replace(/^\(([^()]*)\)?$/, '$1') }),
  }
}

/** Splits at "plus" outside brackets. What follows "plus extra" or "plus salt" is no amount, so it stays with the rest. */
function splitPlus(line: string): string[] {
  const pieces: string[] = []
  let start = 0
  for (const { index, 0: found } of line.matchAll(/,?\s+(?:plus|\+)\s+/gi)) {
    const before = line.slice(0, index)
    if (before.split('(').length !== before.split(')').length) continue
    if (/^(?:extra|salt)\b/i.test(line.slice(index + found.length))) continue
    pieces.push(line.slice(start, index))
    start = index + found.length
  }
  return [...pieces, line.slice(start)]
}

const BARE = new RegExp(`^${NUMBER}[\\d¼½¾⅓⅔⅛ /]*(?: ?(teaspoons?|tablespoons?|cups?|tsp|tbsp))?$`, 'i')

const CONTAINERS = [...PACKAGES].flatMap((unit) => [plural(unit), unit]).join('|')
/** "15 oz can black beans" and "2 15-ounce cans tomatoes". */
const SIZED = new RegExp(`^(?:(\\d+) )?(\\d+(?:\\.\\d+)?)([ -]?)(fl\\.? oz|fluid ounces?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l)\\.? (${CONTAINERS})(?= )`, 'i')

/** An amount after the name: "flour 2 cups", "flour, 200 g", "eggs x3" or "butter 1/2 cup, melted". */
const AT_END = new RegExp(`^(.*?\\p{L}.*?),? ([x×] ?)?((?!0)${AMOUNT})( ?[x×])?(?: ?(fl\\.? oz|\\p{L}+)\\.?)?(,.*)?$`, 'iu')
/** Words after which a number is no amount of the ingredient: "cut into 2", "type 55" or "for 4". */
const LEADS_ON = /(?:^|[ ,])(?:into|in|to|for|of|at|about|per|each|by|or|and|plus|then|type|no\.?|number|grade|size)$/i

/** The line with its amount in front, where the rest of the app looks for it. An amount that is there already stays. */
function amountFirst(typed: string): string {
  // "3x eggs" are 3 eggs.
  const text = typed.replace(/^(\d+) ?[x×] (?=\p{L})/iu, '$1 ')
  const sized = SIZED.exec(text)
  if (sized) return `${sized[1] ?? 1} (${sized[2]}${sized[3]}${sized[4]}) ${text.slice(sized[0].length - sized[5]!.length)}`
  if (parseAmount(text)) return text
  const [, name = '', before, amount = '', after, unit = '', rest = ''] = AT_END.exec(text) ?? []
  if (!name || LEADS_ON.test(name) || /[()]/.test(name + rest)) return text
  const isUnit = unitNamed(unit) || COUNTED_BY_WORD.has(unit.toLowerCase()) || /^fl/i.test(unit)
  if (unit && (before || after || !isUnit)) return text
  // Without a unit, "onion, cut in rings, 2" says too little, and "80/20" is a kind of beef.
  if (!unit && (name.includes(',') || (/^\d+\/\d+$/.test(amount) && toNumber(amount) >= 1))) return text
  return `${amount}${unit && ` ${unit}`} ${name}${rest}`
}

/** Reads a line as one part for each ingredient, or form of it, that it names. */
export function readLine(line: string): LineParts[] {
  const text = amountFirst(line.trim().replace(/\s+/g, ' '))
  if (!text) return []
  const both = /^(salt) and ((?:black )?pepper)\b(.*)$/i.exec(text)
  if (both) return [both[1]!, both[2]!].map((name) => readPiece(`${name[0]!.toUpperCase()}${name.slice(1)}${both[3]}`))
  const pieces = splitPlus(text)
  if (pieces.length === 1) return [readPiece(text)]

  // "5 tablespoons plus 2 teaspoons oil": the first amount has no name of its own.
  const [first = '', second = ''] = pieces
  if (pieces.length === 2) {
    const last = readPiece(second)
    if (/^(?:a )?pinch$/i.test(first)) return [{ ...last, text }]
    const unit = last.amount?.unit
    const measure = unit === undefined || unit === 'fluid ounce' ? undefined : measureOf(unit)
    const other = BARE.test(first) ? parseAmount(first) : undefined
    if (other && measure?.base === 'tsp') {
      const otherMeasure = other.unit === undefined ? measure : measureOf(other.unit)!
      const small = otherMeasure.factor < measure.factor ? otherMeasure : measure
      const total = other.amount * otherMeasure.factor + last.amount!.quantity * measure.factor
      return [{ ...last, text, amount: { quantity: round(total / small.factor), unit: small === measure ? unit : other.unit } }]
    }
  }

  const fruit = /\b(lemon|lime|orange)\b/i.exec(first)?.[1]
  return pieces.map((piece, index) => {
    // "1 tablespoon juice" means nothing without the lemon before it.
    const whole = index && fruit ? piece.replace(/^(\S+ \S+ )(juice|zest)\b/, `$1${fruit} $2`) : piece
    return readPiece(whole[0]!.toUpperCase() + whole.slice(1))
  })
}

/** Nobody buys water, so such a line needs no ingredient. */
export const isWater = (name: string): boolean =>
  /^(?:(?:boiling|hot|warm|cold|ice|tap|room-temperature|lukewarm) )*water$/i.test(name.trim())
