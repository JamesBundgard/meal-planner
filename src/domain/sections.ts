import { singular } from './plural'

/** Parts of the store, in the order of a walk through it. */
export const SECTIONS = [
  { id: 'prepared', title: 'Prepared food' },
  { id: 'produce', title: 'Fruits and veggies' },
  { id: 'seafood', title: 'Seafood' },
  { id: 'deli', title: 'Deli meat and cheese' },
  { id: 'bread', title: 'Bread' },
  { id: 'meat', title: 'Meat' },
  { id: 'dry', title: 'Dry goods' },
  { id: 'dairy', title: 'Dairy' },
  { id: 'frozen', title: 'Frozen' },
  { id: 'other', title: 'Other' },
] as const
export type Section = (typeof SECTIONS)[number]['id']

/** Matches whole words. Items are compared in the singular. */
const has = (words: string) => new RegExp(`(?<![a-z])(?:${words})(?![a-z])`)
/** Matches the last words, which say what an item is: "chicken broth" is broth. */
const is = (words: string) => new RegExp(`(?<![a-z])(?:${words})$`)

const FISH = has(
  'fish|salmon|lox|cod|halibut|haddock|hake|pollock|pollack|tilapia|trout|catfish|snapper|sea bass|striped bass|swordfish|mahi-mahi|' +
    'arctic char|sole|flounder|tuna (?:steak|fillet)|shrimp|prawn|scallop|crab|lobster|mussel|clam|oyster|squid|calamari|octopus',
)

/** The first rule that fits decides, so names that mislead come before the words that they contain. */
const RULES: [Section, RegExp][] = [
  ['prepared', has('rotisserie|hummus|guacamole|sushi|(?:chicken|egg|potato|pasta|tuna|macaroni|caesar) salad|coleslaw')],
  ['seafood', new RegExp(`${has('frozen').source}.*${FISH.source}`)],
  ['frozen', has('frozen|ice cream|sorbet|popsicle|puff pastry|phyllo|ice cube|veggie burger')],

  // Produce that is named after something else.
  ['produce', has('butter lettuce|sugar snap|snap pea|snow pea|green bean|string bean|wax bean|bean sprout|oyster mushroom|cauliflower rice|spaghetti squash')],
  ['produce', has('(?:collard|mustard|turnip|salad|mixed|baby|spring) (?:green|mix)|(?:salad|coleslaw|spring) mix|fresh (?:coriander|oregano|marjoram|bay leaf)')],
  ['dairy', has('(?:almond|oat|soy|rice) milk')],
  ['deli', has('deli')],

  // What is made from an item, or keeps for months, is on a shelf.
  ['dry', has('canned|jarred|dried|oil-packed|packed in|sun-dried|powdered|instant')],
  ['dry', /oil[-–]packed/],
  ['dry', has('(?:peanut|almond|cashew|nut|apple|cookie) butter|butter bean|(?:coconut|evaporated|condensed) milk|coconut cream|cream of (?:tartar|wheat|\\w+ soup)|(?:macaroni|mac) and cheese|egg noodle')],
  ['dry', is('broth|stock|bouillon|soup|gravy|oil|vinegar|sauce|paste|powder|syrup|jelly|jam|preserve|puree|juice|cider|flour|sugar|starch|salt|seasoning|rub|extract|seed|mix|chip|cracker|crumb|crouton|jerky|dressing|relish|ketchup')],
  ['dry', has('oil|breadcrumb|panko|applesauce|roasted red pepper|(?:crushed|diced|stewed|whole peeled|fire-roasted) tomato(?:es)?')],
  ['dry', has('(?:red )?pepper flake|(?:black|white|cayenne|ground) pepper|peppercorn|chipotle|taco shell')],
  ['dry', has('ground (?:allspice|cardamom|cinnamon|clove|coriander|cumin|ginger|mustard|nutmeg|turmeric)')],

  ['prepared', has('ravioli|tortellini|tortelloni|gnocchi|pierogi|dumpling|fresh (?:\\w+ )?(?:pasta|noodle|fettuccine|linguine|lasagna)')],

  ['deli', is('cheese')],
  ['deli', has('prosciutto|pancetta|salami|pepperoni|soppressata|mortadella|pastrami|lunch meat|cold cut|roast beef|(?:sliced|smoked) (?:turkey|chicken|ham)')],
  ['bread', has('bread|bun|pita|naan|tortilla|bagel|baguette|ciabatta|focaccia|brioche|croissant|english muffin|flatbread|pizza dough|(?:sub|hot dog|dinner|hamburger|kaiser|hoagie|sandwich) roll')],
  ['bread', /^rolls?$/],
  ['seafood', FISH],
  ['meat', has('beef|chicken|turkey|pork|lamb|veal|duck|bison|steak|chop|bacon|sausage|chorizo|andouille|kielbasa|bratwurst|hot dog|ham|cutlet|tenderloin|brisket|short rib|spare ?rib|meatball|burger')],

  ['produce', has(
    'apple|apricot|avocado|banana|\\w*berry|cherry|clementine|date|fig|grape|grapefruit|kiwi|lemon|lime|mandarin|mango|melon|cantaloupe|' +
      'watermelon|nectarine|orange|papaya|peach|pear|persimmon|pineapple|plantain|plum|pomegranate|fruit',
  )],
  ['produce', has(
    'artichoke|arugula|asparagus|beet|bok choy|broccoli|broccolini|brussel sprout|cabbage|carrot|cauliflower|celery|celeriac|chard|chicory|' +
      'corn|cucumber|edamame|eggplant|endive|escarole|fennel|frisee|garlic|ginger|jicama|kale|kimchi|kohlrabi|leek|lemongrass|lettuce|romaine|' +
      'mushroom|cremini|shiitake|okra|onion|parsnip|pea|(?:bell|sweet|cubanelle) pepper|jalapeno|poblano|serrano|habanero|anaheim|chile|potato|' +
      'yam|pumpkin|radicchio|radish|rutabaga|scallion|shallot|spinach|squash|tofu|tomatillo|tomato|turnip|watercress|zucchini|salad|vegetable|veggie',
  )],
  ['produce', has('basil|chive|cilantro|dill|mint|parsley|rosemary|sage|tarragon|thyme|herb')],

  ['deli', has(
    'cheese|ricotta|mozzarella|parmesan|pecorino|cheddar|feta|' +
      'brie|gouda|gruyere|provolone|halloumi|paneer|cotija|queso fresco|monterey jack|pepper jack',
  )],
  ['dairy', has('milk|buttermilk|butter|egg|cream|half-and-half|creme fraiche|yogurt|kefir')],
  ['dry', has(
    'rice|couscous|farro|bulgur|barley|quinoa|polenta|grit|cornmeal|oat|oatmeal|granola|cereal|pasta|noodle|spaghetti|linguine|fettuccine|' +
      'penne|ziti|rigatoni|fusilli|farfalle|orzo|orecchiette|bucatini|macaroni|small shell|campanelle|ditalini|lasagna|vermicelli|soba|udon|ramen',
  )],
  ['dry', has('bean|lentil|chickpea|split pea|almond|walnut|pecan|cashew|pistachio|hazelnut|peanut|macadamia|nut|raisin|currant|prune|coconut|tuna|anchovy|sardine')],
  ['dry', has('caper|olive|pickle|salsa|pesto|tahini|harissa|horseradish|mustard|mayonnaise|mayo|sriracha|honey|molasses')],
  ['dry', has(
    'yeast|baking soda|cornstarch|vanilla|chocolate|cocoa|gelatin|bay leaf|herbes? de provence|oregano|marjoram|paprika|cumin|coriander|cinnamon|' +
      'nutmeg|allspice|cardamom|cardamom pod|clove|turmeric|curry|saffron|salt|pepper|spice',
  )],
  ['dry', has('wine|sake|mirin|madeira|marsala|sherry|vermouth|beer|coffee|tea|soda|sparkling water|cookie|cooky|pretzel|popcorn|candy')],
]

/** A guess where to find an item. What fits nowhere is in "other". People can overrule this. */
export function usualSection(name: string, isCanned = false): Section {
  const text = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const words = text.replace(/[a-z]+/g, (word) => singular(word))
  const section = RULES.find(([, pattern]) => pattern.test(words))?.[0] ?? 'other'
  // "1 (15-ounce) can corn" is only known by its amount.
  return isCanned && section !== 'other' ? 'dry' : section
}

/**
 * Salt, pepper and oil of no particular kind. Named oils, such as olive oil, are not included, and neither are
 * seasonings such as garlic salt and cayenne pepper.
 */
const STAPLE = new RegExp(
  [
    '^(?:(?:neutral|neutral-flavored|flavorless|cooking|frying|high-heat) )*oil$',
    '^(?:(?:coarse|fine|flaky|flake|sea|kosher|table|himalayan|pink|iodized) )*salt$',
    '^(?:(?:freshly|coarsely|finely|ground|cracked|whole|black|white) )*pepper(?:corn)?$',
  ].join('|'),
)

/** Whether an item is one that most kitchens always have. People can overrule this for each item. */
export const isUsualStaple = (name: string): boolean => STAPLE.test(singular(name.trim().toLowerCase()))
