<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { mainAmount } from '../../domain/editLine'
import type { Ingredient, RecipeIngredient } from '../../domain/ingredient'
import { IngredientIndex, isUnmatched, nameIn, readEntries } from '../../domain/ingredientIndex'
import { plural, singular } from '../../domain/plural'
import { amountText, lineAmount } from '../formatAmounts'
import IconButton from './IconButton.vue'
import IngredientEditor from './IngredientEditor.vue'

/** The ingredient list as it is stored. What this recipe adds to it is kept apart until the recipe is saved. */
const props = defineProps<{ known: Ingredient[] }>()
const entries = defineModel<RecipeIngredient[]>({ required: true })
const created = defineModel<Ingredient[]>('created', { required: true })
const aliases = defineModel<{ id: string; alias: string }[]>('aliases', { required: true })

const index = computed(() => {
  const all = [...props.known, ...created.value]
  return new IngredientIndex(all.map((ingredient) => {
    const added = aliases.value.filter(({ id }) => id === ingredient.id).map(({ alias }) => alias)
    return added.length ? { ...ingredient, aliases: [...ingredient.aliases, ...added] } : ingredient
  }))
})

const fields = useTemplateRef('fields')
let lastKey = 0
const newKey = () => ++lastKey
/** What tells the rows apart, whatever moves. The last one is the empty row for a new ingredient. */
const keys = ref([...entries.value, undefined].map(newKey))
const rows = computed(() => keys.value.map((key, row) => ({ key, entry: entries.value[row] })))
/** Text that is being typed, by the row's key. It is read when the field is left. */
const typed = ref(new Map<number, string>())
/** The key of the row with its editor open. */
const open = ref<number>()
const editor = useTemplateRef<InstanceType<typeof IngredientEditor>[]>('editor')
/** The key of the row that keeps the recipe from being saved. */
const blocking = ref<number>()
/** Lines that the recipe already had. They count as accepted, also without an ingredient, so that they never block a small edit. */
const stored = new Set(keys.value.slice(0, -1))
const isWaiting = (key: number, entry: RecipeIngredient) => isUnmatched(entry) && !stored.has(key)
const nameOf = ({ ingredientId = '', text }: RecipeIngredient) => index.value.byId.get(ingredientId)?.name ?? (nameIn(text) || text)

/** Puts what a line says in place of its row. What people chose for the row stays when it still fits. A line with a known ingredient closes its part, unless people are going on there: `stay`. */
function read(row: number, stay = false): number {
  const key = keys.value[row]!
  const text = typed.value.get(key)
  typed.value.delete(key)
  const old = entries.value[row]
  if (text === undefined || text.trim() === old?.text) return 1
  if (blocking.value === key) blocking.value = undefined
  const found = readEntries(text, index.value)
  const [first] = found
  if (first && old) {
    first.substitutions = old.substitutions
    if (!first.ingredientId && old.ingredientId && nameIn(old.text) === nameIn(first.text)) first.ingredientId = old.ingredientId
  }
  if (first && open.value === key && found.length === 1) {
    found[0] = editor.value?.[0]?.take(first) ?? first
    if (!isUnmatched(first) && !stay) open.value = undefined
  }
  entries.value.splice(row, old ? 1 : 0, ...found)
  // The first one keeps the row. The empty row became an ingredient, so it needs a new one after it.
  if (old && !first) keys.value.splice(row, 1)
  else keys.value.splice(row + 1, 0, ...(old ? found.slice(1) : found).map(newKey))
  if (found.length !== 1 && open.value === key) open.value = undefined
  return found.length
}

/** Goes to the icon of a row, or to its text field when it has none. */
async function focus(row: number, selector = '.icon-button') {
  await nextTick()
  const item = fields.value?.querySelectorAll('li')[row]
  const found = item?.querySelector<HTMLElement>(selector) ?? item?.querySelector<HTMLElement>('input.text')
  found?.focus()
  return found
}

/**
 * Reads a line when people leave it. When they press something in the line's own part, that waits for `settle`: the part would
 * change or go before the press is over, and the press would be lost.
 */
async function leave(row: number, event: FocusEvent) {
  const item = (event.target as HTMLElement).closest('li')
  const to = event.relatedTarget as HTMLElement | null
  const isInRow = !!to && !!item?.contains(to)
  // Another window or app came in front, and the cursor is still here.
  if (!document.hasFocus() || (isInRow && to.closest('.editor'))) return
  read(row)
  await nextTick()
  if (isInRow && !to.isConnected) focus(row)
}

/** Reads the line before a press in its part counts, so that it counts for the new text. Without the part there is nothing to press. */
function settle(row: number, event: Event) {
  const key = open.value
  read(row, true)
  if (open.value === key) return
  event.stopPropagation()
  focus(row)
}

async function enter(row: number) {
  read(row)
  await focus(entries.value.length)
}

/** Several pasted lines become several rows. */
function paste(event: ClipboardEvent, row: number) {
  const lines = event.clipboardData?.getData('text').split(/\r?\n/).filter((line) => line.trim()) ?? []
  if (lines.length < 2) return
  event.preventDefault()
  const found = lines.flatMap((line) => readEntries(line, index.value))
  const key = keys.value[row]!
  const isEmpty = !(typed.value.get(key) ?? entries.value[row]?.text ?? '').trim()
  const at = isEmpty ? row : Math.min(row + read(row), entries.value.length)
  typed.value.delete(key)
  const replaced = isEmpty && entries.value[row] ? 1 : 0
  entries.value.splice(at, replaced, ...found)
  keys.value.splice(at, replaced, ...found.map(newKey))
  focus(entries.value.length)
}

async function move(row: number) {
  for (const list of [entries.value, keys.value] as unknown[][]) list.splice(row - 1, 0, ...list.splice(row, 1))
  await focus(row - 1, row > 1 ? '.move' : undefined)
}

function remove(row: number) {
  entries.value.splice(row, 1)
  const [key] = keys.value.splice(row, 1)
  typed.value.delete(key!)
  open.value = undefined
  focus(row)
}

function accept(row: number, entry: RecipeIngredient, { created: made, alias }: { created?: Ingredient; alias?: { id: string; alias: string } }) {
  if (made) created.value.push(made)
  if (alias) aliases.value.push(alias)
  entries.value[row] = entry
  open.value = blocking.value = undefined
  // Other lines may have waited for the same ingredient.
  for (const [other, waiting] of entries.value.entries()) {
    if (!isUnmatched(waiting)) continue
    const [found, second] = readEntries(waiting.text, index.value)
    if (found?.ingredientId && !second) entries.value[other] = { ...found, substitutions: waiting.substitutions }
  }
  focus(row)
}

const details = ({ text, equivalent, amount, preparation, substitutions }: RecipeIngredient) =>
  [
    equivalent && mainAmount({ amount, equivalent }) === amount && `= ${amountText(equivalent)}${equivalent.unit ? '' : ` ${(equivalent.quantity > 1 ? plural : singular)(nameIn(text)).toLowerCase()}`}`,
    preparation,
    substitutions.length && `or ${substitutions.map(({ text }) => text).join(', or ')}`,
  ].filter(Boolean).join(' · ')

/** Reads what is still being typed, for whoever saves the recipe. False when a line needs something first. It is then in view. */
function finish(): boolean {
  for (const key of [...typed.value.keys()]) read(keys.value.indexOf(key))
  const isDone = editor.value?.[0]?.finish() ?? true
  const row = isDone ? rows.value.findIndex(({ key, entry }) => entry && isWaiting(key, entry)) : keys.value.indexOf(open.value!)
  blocking.value = keys.value[row]
  if (row < 0) return true
  focus(row).then((found) => found?.scrollIntoView?.({ block: 'center' }))
  return false
}
defineExpose({ finish })
</script>

<template>
  <fieldset ref="fields">
    <legend>Ingredients</legend>
    <small>One per line, such as “2 cups rice, rinsed” or “rice 2 cups”. You can paste several lines at once.</small>
    <ul>
      <li v-for="({ key, entry }, row) in rows" :key="key">
        <div v-if="entry && !isWaiting(key, entry)" class="accepted">
          <span class="name">{{ nameOf(entry) }}<small v-if="details(entry)">{{ details(entry) }}</small></span>
          <span class="amount">{{ lineAmount(entry) }}</span>
          <IconButton
            :class="{ error: isUnmatched(entry) }" :icon="isUnmatched(entry) ? 'alert' : 'edit'" :aria-expanded="open === key"
            :label="isUnmatched(entry) ? `Not an ingredient yet: ${nameOf(entry)}. Add it` : `Edit ${nameOf(entry)}`" @click="open = open === key ? undefined : key"
          />
        </div>
        <div v-else class="typing">
          <input
            class="field text" :aria-label="entry ? `Ingredient ${row + 1}` : 'New ingredient'" autocomplete="off" enterkeyhint="next" :aria-invalid="entry ? true : undefined"
            :placeholder="entry ? '' : 'Add an ingredient'" :value="typed.get(key) ?? entry?.text ?? ''"
            @input="typed.set(key, ($event.target as HTMLInputElement).value)" @focusout="leave(row, $event)"
            @keydown.enter.prevent="enter(row)" @paste="paste($event, row)"
          />
          <IconButton
            v-if="entry" class="error" icon="alert" :aria-expanded="open === key" :label="`Not an ingredient yet: ${nameOf(entry)}. Add it`"
            @click="open = open === key ? undefined : key"
          />
        </div>
        <p v-if="entry && blocking === key" class="error" role="alert">
          {{ open === key ? 'Add this ingredient or close this part first.' : `“${nameOf(entry)}” is not in your ingredients yet. Press the red icon to add it, or empty the line.` }}
        </p>
        <IngredientEditor
          v-if="entry && open === key" ref="editor" :entry="entry" :index="index"
          @click.capture="settle(row, $event)" @change.capture="settle(row, $event)" @focusout.capture="settle(row, $event)"
          @accept="(changed, extra) => accept(row, changed, extra)" @remove="remove(row)"
        >
          <IconButton v-if="row > 0" class="move" icon="up" :label="`Move up ${nameOf(entry)}`" @click="move(row)" />
        </IngredientEditor>
      </li>
    </ul>
  </fieldset>
</template>

<style scoped>
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
ul { margin: 0.375rem 0 0; }
ul li { padding: 0.25rem 0; }
ul li:last-child { border: 0; }
/* Red, against the usual colour of an icon. */
.icon-button.error { color: light-dark(#a12b1c, #ff9d8f); }
.accepted { display: flex; align-items: center; gap: 0.5rem; min-height: 3rem; }
.name { flex: 1; }
.name small { display: block; }
.amount { flex: 0 1 auto; max-width: 45%; font-weight: 600; text-align: right; }
.typing { position: relative; padding: 0.25rem 0; }
.typing .icon-button { position: absolute; top: 0.375rem; right: 0.125rem; }
.typing:has(.icon-button) .text { padding-right: 3rem; }
p { margin: 0.25rem 0; font-size: 0.875rem; }
.move { align-self: flex-start; }
</style>
