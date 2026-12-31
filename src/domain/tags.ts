/** These come first in lists of tags. The others follow by name. */
const FIRST = ['main', 'pantry', 'basic', 'quick', 'top rated']

/** The same for tags that differ only in case and spaces. */
export const tagKey = (tag: string): string => tag.trim().replace(/\s+/g, ' ').toLowerCase()

/** A capital for every word. Other letters stay as typed, as in "BBQ". */
const capitalize = (tag: string) => tag.trim().replace(/\s+/g, ' ').replace(/(^|[\s/-])\p{Ll}/gu, (start) => start.toUpperCase())

/** Tags with capitals and without repeats or empty ones, each spelled as in `known` when it is there. */
export function cleanTags(tags: string[], known: string[] = []): string[] {
  const spelling = new Map(known.map((tag) => [tagKey(tag), tag]).reverse() as [string, string][])
  const unique = new Map<string, string>()
  for (const tag of tags) {
    const key = tagKey(tag)
    if (key && !unique.has(key)) unique.set(key, spelling.get(key) ?? capitalize(tag))
  }
  return [...unique.values()]
}

/** All tags that recipes have, in the order of a list. */
export function tagsIn(recipes: { tags: string[] }[]): string[] {
  const place = (tag: string) => (FIRST.indexOf(tagKey(tag)) + FIRST.length + 1) % (FIRST.length + 1)
  return cleanTags(recipes.flatMap(({ tags }) => tags)).sort((a, b) => place(a) - place(b) || a.localeCompare(b))
}

export const hasTags = ({ tags }: { tags: string[] }, wanted: string[]): boolean =>
  wanted.every((tag) => tags.some((own) => tagKey(own) === tagKey(tag)))

/** The recipes that have the text in their name and every one of the tags, in one collection or, without its id, in all. */
export function findRecipes<T extends { name: string; tags: string[]; collectionId?: string }>(recipes: T[], text: string, tags: string[], collectionId = ''): T[] {
  const term = text.trim().toLowerCase()
  return recipes.filter((recipe) => recipe.name.toLowerCase().includes(term) && hasTags(recipe, tags) && (!collectionId || recipe.collectionId === collectionId))
}
