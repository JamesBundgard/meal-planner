<script setup lang="ts">
import { computed, ref } from 'vue'
import { ingredientKey, makeIngredient, type Ingredient, type RecipeIngredient } from '../../domain/ingredient'
import { nameIn, readSubstitution, type IngredientIndex } from '../../domain/ingredientIndex'
import { withShop } from '../../domain/shop'

/** `names` is the id of a datalist with the names of all ingredients. */
const props = defineProps<{ index: IngredientIndex; names: string }>()
const entry = defineModel<RecipeIngredient>({ required: true })
const emit = defineEmits<{ create: [ingredient: Ingredient]; alias: [id: string, alias: string] }>()

const picked = computed(() => (entry.value.ingredientId ? props.index.byId.get(entry.value.ingredientId)?.name : undefined) ?? '')
/** A typed name that is not in the list. */
const unknown = ref(picked.value ? '' : nameIn(entry.value.text))

function set(change: Partial<RecipeIngredient>) {
  entry.value = withShop({ ...entry.value, ...change })
}

/** Links the line to an ingredient. Next time the line's own name finds it too. */
function link(id: string) {
  const name = nameIn(entry.value.text)
  if (name && !props.index.find(name)) emit('alias', id, name)
  unknown.value = ''
  set({ ingredientId: id })
}

function pick(text: string) {
  const found = props.index.find(text)
  if (found) return link(found.id)
  unknown.value = text.trim()
  set({ ingredientId: undefined })
}

function create() {
  const made = makeIngredient(unknown.value, props.index.byId)
  emit('create', made)
  const name = nameIn(entry.value.text)
  if (name && ingredientKey(name) !== ingredientKey(made.name) && !props.index.find(name)) emit('alias', made.id, name)
  unknown.value = ''
  set({ ingredientId: made.id })
}

const swapText = ({ text, note }: RecipeIngredient['substitutions'][number]) => (note ? `${text} (${note})` : text)
function setSwap(position: number, text: string) {
  const substitutions = [...entry.value.substitutions]
  if (text.trim()) substitutions[position] = readSubstitution(text, props.index)
  else substitutions.splice(position, 1)
  set({ substitutions })
}
const value = (event: Event) => (event.target as HTMLInputElement).value
</script>

<template>
  <div class="stack fields-of">
    <label>
      Ingredient
      <input class="field" :list="names" autocomplete="off" :value="picked || unknown" @change="pick(value($event))" @keydown.enter.prevent="pick(value($event))" />
      <small>Lines with the same ingredient add up on the shopping list.</small>
    </label>
    <button v-if="!picked && unknown" type="button" class="secondary" @click="create">Add “{{ unknown }}” to your ingredients</button>
    <label>
      Preparation
      <input class="field" autocomplete="off" :value="entry.preparation ?? ''" @change="set({ preparation: value($event).trim() || undefined })" @keydown.enter.prevent />
    </label>
    <div>
      <strong>Substitutions</strong>
      <input
        v-for="position in entry.substitutions.length + 1" :key="`${position} ${entry.substitutions.length}`" class="field swap" autocomplete="off"
        :aria-label="position > entry.substitutions.length ? 'New substitution' : `Substitution ${position}`"
        :placeholder="position > entry.substitutions.length ? 'Such as 3 shallots' : ''"
        :value="entry.substitutions[position - 1] ? swapText(entry.substitutions[position - 1]!) : ''"
        @change="setSwap(position - 1, value($event))" @keydown.enter.prevent="setSwap(position - 1, value($event))"
      />
    </div>
    <div class="actions"><slot /></div>
  </div>
</template>

<style scoped>
.fields-of { gap: 1rem; padding: 0.5rem 0 0.75rem 0.875rem; }
.fields-of label { align-items: stretch; min-height: 0; padding: 0; cursor: auto; }
.swap { margin-top: 0.375rem; }
.actions { margin-top: 0; }
</style>
