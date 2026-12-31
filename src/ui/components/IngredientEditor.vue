<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef } from 'vue'
import { changeLine, mainAmount } from '../../domain/editLine'
import { ingredientKey, makeIngredient, type Ingredient, type RecipeIngredient } from '../../domain/ingredient'
import { closeIngredients, isTypo, nameIn, readSubstitution, type IngredientIndex } from '../../domain/ingredientIndex'
import { cleanName } from '../../domain/names'
import { isWater } from '../../domain/parseLine'
import type { Section } from '../../domain/sections'
import { toText } from '../../domain/toText'
import { toTotal } from '../../domain/totals'
import AmountControl from './AmountControl.vue'
import IconButton from './IconButton.vue'
import SectionChoice from './SectionChoice.vue'

/** The parts of one ingredient line. Nothing changes until people accept it. `isNew` is for a line without a known ingredient. */
const props = defineProps<{ entry: RecipeIngredient; index: IngredientIndex; isNew: boolean }>()
const emit = defineEmits<{
  /** `created` is new in the ingredient list, and `alias` a new name for one that is there. */
  accept: [entry: RecipeIngredient, extra: { created?: Ingredient; alias?: { id: string; alias: string } }]
  remove: []
}>()

const own = nameIn(props.entry.text)
const linked = props.index.byId.get(props.entry.ingredientId ?? '')
const startName = linked?.name ?? own
const name = ref(startName)
const amount = shallowRef(mainAmount(props.entry))
const preparation = ref(props.entry.preparation ?? '')
const substitutions = shallowRef(props.entry.substitutions)
const chosenSection = ref<Section>()

const wanted = computed(() => cleanName(name.value))
const found = computed(() => (wanted.value === startName && linked) || props.index.find(wanted.value))
const isUnknown = computed(() => !found.value && !isWater(wanted.value) && /\p{L}/u.test(wanted.value))
const close = computed(() => (found.value ? [] : closeIngredients([...props.index.byId.values()], wanted.value)))
const section = computed({
  get: () => chosenSection.value ?? makeIngredient(wanted.value, new Set()).section,
  set: (value) => (chosenSection.value = value),
})
const known = props.entry.amount ? [toTotal(props.entry.amount, props.entry.equivalent)] : []
const shownName = computed(() => wanted.value || 'ingredient')
const nameField = useTemplateRef('nameField')

function accept() {
  if (!found.value && !isUnknown.value && !isWater(wanted.value)) return nameField.value?.focus()
  const created = isUnknown.value ? { ...makeIngredient(wanted.value, props.index.byId), section: section.value } : undefined
  const ingredient = found.value ?? created
  // A slip of the finger is corrected. Another word for something in the list stays, and finds it the next time too.
  const isOtherWord = props.isNew && found.value && own && !props.index.find(own) && ![found.value.name, wanted.value].some((right) => isTypo(own, right))
  const isRenamed = wanted.value !== startName && ingredientKey(wanted.value) !== ingredientKey(own) && !isOtherWord
  const entry = changeLine(props.entry, {
    amount: amount.value,
    ...(isRenamed && { name: wanted.value }),
    ingredient,
    preparation: preparation.value.trim() || undefined,
    substitutions: substitutions.value,
  })
  emit('accept', entry, { created, ...(isOtherWord && { alias: { id: found.value!.id, alias: own } }) })
}

/** Accepts changes that are still open, for whoever saves the recipe. False when they need a decision: a new ingredient. */
function finish(): boolean {
  const isChanged =
    wanted.value !== startName || preparation.value.trim() !== (props.entry.preparation ?? '') ||
    toText([amount.value, substitutions.value]) !== toText([mainAmount(props.entry), props.entry.substitutions])
  if (!isChanged) return true
  if (!found.value && !isWater(wanted.value)) return false
  accept()
  return true
}
defineExpose({ finish })

const swapText = ({ text, note }: RecipeIngredient['substitutions'][number]) => (note ? `${text} (${note})` : text)
function setSwap(position: number, event: Event) {
  const text = (event.target as HTMLInputElement).value
  const old = substitutions.value[position]
  if (text === (old ? swapText(old) : '')) return
  const changed = [...substitutions.value]
  if (text.trim()) changed[position] = readSubstitution(text, props.index)
  else changed.splice(position, 1)
  substitutions.value = changed
}
</script>

<template>
  <div class="stack editor" role="group" :aria-label="isNew ? `Add ${shownName}` : `Edit ${shownName}`">
    <div class="first">
      <AmountControl :name="shownName" :amount="amount" :known="known" :save="async (next) => ((amount = next), true)" />
      <IconButton icon="remove" :label="`Remove ${shownName}`" @click="emit('remove')" />
      <IconButton class="accept" :icon="isNew ? 'add' : 'accept'" :label="isNew ? `Add ${shownName} to the recipe` : `Accept ${shownName}`" @click="accept" />
    </div>
    <div>
      <label>
        Ingredient
        <input ref="nameField" v-model="name" class="field" autocomplete="off" enterkeyhint="done" @keydown.enter.prevent="accept" />
      </label>
      <div v-if="close.length" class="chips" role="group" aria-label="Ingredients like this">
        <button v-for="{ id, name: other } in close" :key="id" type="button" class="chip" @click="name = other">{{ other }}</button>
      </div>
      <template v-if="isUnknown">
        <small class="new">New ingredient. It is added to your list when you save the recipe.</small>
        <SectionChoice v-model="section" />
      </template>
    </div>
    <label>
      Preparation
      <input v-model="preparation" class="field" autocomplete="off" @keydown.enter.prevent />
    </label>
    <div>
      <strong>Substitutions</strong>
      <input
        v-for="position in substitutions.length + 1" :key="`${position} ${substitutions.length}`" class="field swap" autocomplete="off"
        :aria-label="position > substitutions.length ? 'New substitution' : `Substitution ${position}`"
        :placeholder="position > substitutions.length ? 'Such as 3 shallots' : ''"
        :value="substitutions[position - 1] ? swapText(substitutions[position - 1]!) : ''"
        @change="setSwap(position - 1, $event)" @keydown.enter.prevent="setSwap(position - 1, $event)"
      />
    </div>
    <slot />
  </div>
</template>

<style scoped>
.editor { gap: 1rem; padding: 0.25rem 0 0.75rem; }
.editor label { align-items: stretch; min-height: 0; padding: 0; cursor: auto; }
.editor .section { flex-direction: row; align-items: center; gap: 0.75rem; }
.section :deep(select) { height: 2.75rem; }
.first { display: flex; align-items: center; gap: 0.125rem; }
/* Filled, so that it doesn't look like the plus of the amount. */
.accept { background: var(--accent); color: var(--on-accent); }
.new { display: block; margin-top: 0.5rem; }
.swap { margin-top: 0.375rem; }
</style>
