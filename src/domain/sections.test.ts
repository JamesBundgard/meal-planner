import { expect, test } from 'vitest'
import { readLine } from './parseLine'
import { isUsualStaple, SECTIONS, usualSection, type Section } from './sections'

test('sections follow the walk through the store', () => {
  expect(SECTIONS.map(({ title }) => title)).toEqual([
    'Prepared food', 'Fruits and veggies', 'Seafood', 'Deli meat and cheese', 'Bread', 'Meat', 'Dry goods', 'Dairy', 'Frozen', 'Other',
  ])
})

const EXAMPLES: Record<Section, string[]> = {
  prepared: ['1 rotisserie chicken', 'ravioli', '17 ounces fresh cheese tortellini', 'potato salad'],
  produce: [
    '1 butternut squash', '1 head butter lettuce', '1 eggplant', '3 garlic cloves', '2 lemons', '5 cups chopped fresh parsley', '2 onions',
    'sugar snap peas', '3 ears corn', 'oyster mushrooms', 'strawberries', '1 pound green beans', 'potatoes', 'red bell pepper', 'salad mix',
  ],
  seafood: ['1 pound frozen shrimp', '4 cod fillets', '1 pound sea scallops', 'tuna steaks'],
  deli: ['7 ounces prosciutto', 'salami', '7 ounces cream cheese', 'ricotta', 'fresh mozzarella', '2 ounces feta', 'deli turkey'],
  bread: ['9 hamburger buns', 'naan', '12 corn tortillas', 'pizza dough', 'baguette', 'rolls'],
  meat: ['4 slices bacon', '1 pound ground beef', '2 chicken breasts', 'hot dogs', '1 pound sweet Italian sausage'],
  dry: [
    '4 cups chicken broth', '3 (11-ounce) cans coconut milk', '½ cup peanut butter', '5 teaspoons red pepper flakes',
    '5 cups jarred roasted red peppers', '5 tablespoons fish sauce', '7 tablespoons tomato paste', '1 teaspoon garlic powder',
    '5 cups panko bread crumbs', 'bread crumbs', '12 ounces egg noodles', 'cream of tartar', '1 (15-ounce) can corn', 'canned tuna',
    '1 (5-ounce) can crab', '5 pounds spaghetti', '5 cups hazelnuts, shelled', 'potato chips', 'evaporated milk',
    '7 cups extra-virgin olive oil', 'dry white wine', '5 teaspoons ground cumin', '1 teaspoon herbes de Provence', 'orange juice', 'oyster sauce',
  ],
  dairy: ['Milk', '9 tablespoons unsalted butter', '11 large eggs', '5 cups sour cream', '5 cups crème fraîche', 'half-and-half', 'Greek yogurt', 'buttermilk', 'oat milk'],
  frozen: ['7 cups frozen peas', 'ice cream', 'frozen ravioli', 'puff pastry'],
  other: ['Paper towels', 'Dish soap', 'Birthday candles'],
}

test.each(Object.entries(EXAMPLES).flatMap(([section, lines]) => lines.map((line) => [line, section])))('%s: %s', (line, section) => {
  const { name, equivalent } = readLine(line)[0]!
  expect(usualSection(name, equivalent?.unit?.endsWith('can'))).toBe(section)
})

test('only salt, pepper and oil of no particular kind are usual staples', () => {
  const staples = [
    'Salt', '1 tsp kosher salt', '1 tsp flaky sea salt', '1 tsp pepper', '1 tsp freshly ground black pepper', '½ tsp white pepper',
    '1 tbsp black peppercorns', '¼ cup oil', '5 cups oil for frying', 'Oil, a splash', '2 tbsp neutral oil', '1 tbsp cooking oil',
  ]
  const others = [
    '1 cup sugar', '9 cups all-purpose flour', '1 tbsp red wine vinegar', '1 tsp dried thyme', '1 bay leaf', '1 tsp cayenne pepper',
    '1 tsp red pepper flakes', '1 red bell pepper', '1 tsp garlic salt', '½ cup oil-packed sun-dried tomatoes',
    '2 tbsp olive oil', '5 cups extra-virgin olive oil', '5 cups vegetable oil', '1 tbsp vegetable or canola oil',
    '1 tbsp toasted sesame oil', '1 tsp chili oil', '1 tbsp coconut oil',
    '3 tablespoons sun-dried tomato oil', '12 ounces olive oil–packed tuna', '¼ cup jarred hot cherry peppers',
  ]
  for (const line of staples) expect(isUsualStaple(readLine(line)[0]!.name), line).toBe(true)
  for (const line of others) expect(isUsualStaple(readLine(line)[0]!.name), line).toBe(false)
})
