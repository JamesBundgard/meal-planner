<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import type { Ingredient, RecipeIngredient } from '../../domain/ingredient'
import { IngredientIndex, isUnmatched, nameIn, readEntries } from '../../domain/ingredientIndex'
import { amountText } from '../formatAmounts'
import IngredientFields from './IngredientFields.vue'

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
const names = computed(() => [...index.value.byId.values()].map(({ name }) => name).sort((a, b) => a.localeCompare(b)))

const id = useId()
const fields = useTemplateRef('fields')
let lastKey = 0
const newKey = () => ++lastKey
/** What tells the rows apart, whatever moves. The last one is the empty row for a new ingredient. */
const keys = ref([...entries.value, undefined].map(newKey))
const rows = computed(() => keys.value.map((key, row) => ({ key, entry: entries.value[row] })))
/** Text that is being typed, by the row's key. It is read when the field is left. */
const typed = ref(new Map<number, string>())
/** The key of the row with its details open. */
const open = ref<number>()

/** Puts what a line says in place of its row. What people chose for the row stays when it still fits. */
function read(row: number): number {
  const key = keys.value[row]!
  const text = typed.value.get(key)
  typed.value.delete(key)
  const old = entries.value[row]
  if (text === undefined || text.trim() === old?.text) return 1
  const found = readEntries(text, index.value)
  const [first] = found
  if (first && old) {
    first.substitutions = old.substitutions
    if (!first.ingredientId && old.ingredientId && nameIn(old.text) === nameIn(first.text)) first.ingredientId = old.ingredientId
  }
  entries.value.splice(row, old ? 1 : 0, ...found)
  // The first one keeps the row. The empty row became an ingredient, so it needs a new one after it.
  if (old && !first) keys.value.splice(row, 1)
  else keys.value.splice(row + 1, 0, ...(old ? found.slice(1) : found).map(newKey))
  if (found.length !== 1 && open.value === key) open.value = undefined
  return found.length
}

async function focus(row: number) {
  await nextTick()
  fields.value?.querySelectorAll<HTMLInputElement>('input.text')[row]?.focus()
}

async function enter(row: number) {
  await focus(row + Math.max(1, read(row)))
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
  focus(at + found.length)
}

function move(row: number) {
  for (const list of [entries.value, keys.value] as unknown[][]) list.splice(row - 1, 0, ...list.splice(row, 1))
}

function remove(row: number) {
  entries.value.splice(row, 1)
  const [key] = keys.value.splice(row, 1)
  typed.value.delete(key!)
}

function summary({ ingredientId, amount, equivalent, preparation, substitutions }: RecipeIngredient): string {
  return [
    ingredientId && index.value.byId.get(ingredientId)?.name,
    amount && amountText(amount) + (equivalent ? ` = ${amountText(equivalent)}` : ''),
    preparation,
    substitutions.length && `or ${substitutions.map(({ text }) => text).join(', or ')}`,
  ].filter(Boolean).join(' · ')
}

/** Reads what is still being typed. For whoever saves the recipe. */
function finish() {
  for (const key of [...typed.value.keys()]) read(keys.value.indexOf(key))
}
defineExpose({ finish })
</script>

<template>
  <fieldset ref="fields">
    <legend>Ingredients</legend>
    <small>One per line, such as “2 cups rice, rinsed”. You can paste several lines at once. To change an amount, change its line.</small>
    <datalist :id="id"><option v-for="name in names" :key="name" :value="name" /></datalist>
    <ul>
      <li v-for="({ key, entry }, row) in rows" :key="key">
        <input
          class="field text" :aria-label="entry ? `Ingredient ${row + 1}` : 'New ingredient'" autocomplete="off" enterkeyhint="next"
          :placeholder="entry ? '' : 'Add an ingredient'" :value="typed.get(key) ?? entry?.text ?? ''"
          @input="typed.set(key, ($event.target as HTMLInputElement).value)" @change="read(row)"
          @keydown.enter.prevent="enter(row)" @paste="paste($event, row)"
        />
        <template v-if="entry">
          <button
            type="button" class="summary" :aria-expanded="open === key" :aria-label="`Details of ingredient ${row + 1}`"
            @click="open = open === key ? undefined : key"
          >
            <span><strong v-if="isUnmatched(entry)" class="error">Not in your ingredient list. </strong>{{ summary(entry) }}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </button>
          <IngredientFields
            v-if="open === key" :key="entry.text" :model-value="entry" :index="index" :names="id"
            @update:model-value="entries[row] = $event" @create="created.push($event)" @alias="(id, alias) => aliases.push({ id, alias })"
          >
            <button v-if="row > 0" type="button" class="secondary" @click="move(row)">Move up</button>
            <button type="button" class="secondary" @click="remove(row)">Remove</button>
          </IngredientFields>
        </template>
      </li>
    </ul>
  </fieldset>
</template>

<style scoped>
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
ul { margin: 0.375rem 0 0; }
ul li { padding: 0.5rem 0; }
.summary { display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 2.75rem; padding: 0.25rem 0.875rem; border: 0; background: none; color: var(--muted); font-size: 0.875rem; font-weight: 400; text-align: left; }
.summary span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.summary svg { flex: none; width: 1.25rem; fill: none; stroke: var(--accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.summary[aria-expanded='true'] svg { transform: rotate(90deg); }
</style>
