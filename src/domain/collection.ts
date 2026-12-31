import * as v from 'valibot'
import { FilledText, nameKey } from './names'

/** Recipes and plans that belong together, such as those from one book. */
export const CollectionSchema = v.object({ id: FilledText, name: FilledText })
export type Collection = v.InferOutput<typeof CollectionSchema>

/** Where saved weeks and own recipes go. It is stored like the others, but it is always there and keeps its name. */
export const SAVED: Collection = { id: 'saved', name: 'Saved' }

/** Tells apart plans: two collections can each have a "Week 1". */
export const placeKey = ({ collectionId, name }: { collectionId: string; name: string }): string => `${collectionId}\n${nameKey(name)}`
