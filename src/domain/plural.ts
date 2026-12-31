export function plural(name: string): string {
  if (/(?:s|zucchini|broccolini|garlic|corn|celery|shrimp|bread|chicken)$/i.test(name)) return name
  if (/(?:leaf|loaf)$/i.test(name)) return name.replace(/f$/i, 'ves')
  if (/[^aeiou]y$/i.test(name)) return name.replace(/y$/i, 'ies')
  return name + (/(?:ch|sh|x|tomato|potato|mango)$/i.test(name) ? 'es' : 's')
}

export function singular(name: string): string {
  if (/(?:ss|us|molasses|herbes de provence)$/i.test(name)) return name
  if (/(?:leaves|loaves)$/i.test(name)) return name.replace(/ves$/i, 'f')
  if (/[^aeiou]ies$/i.test(name)) return name.replace(/ies$/i, 'y')
  return name.replace(/(ch|sh|x|o)es$/i, '$1').replace(/s$/i, '')
}
