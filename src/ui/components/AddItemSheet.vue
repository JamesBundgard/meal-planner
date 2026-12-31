<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { listIngredients } from '../../data/ingredients'
import { addItem, readUsualUnit } from '../../data/shopping'
import { makeIngredient, type Ingredient } from '../../domain/ingredient'
import { IngredientIndex, searchIngredients } from '../../domain/ingredientIndex'
import { cleanName } from '../../domain/names'
import { readLine } from '../../domain/parseLine'
import type { Section } from '../../domain/sections'
import type { Amount } from '../../domain/units'
import { say } from '../message'
import { useAction } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import AmountControl from './AmountControl.vue'
import AppIcon from './AppIcon.vue'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import SectionChoice from './SectionChoice.vue'

const emit = defineEmits<{ close: [] }>()

const ingredients = useLiveQuery(listIngredients)
const index = computed(() => new IngredientIndex(ingredients.value ?? []))
const text = ref('')
/** "2 cups rice" looks for rice, and starts with that amount. A name can begin with a number too, as brands do. */
const typed = computed((): { name: string; amount?: Amount } => {
  const [read, second] = readLine(text.value)
  const isBrand = !read?.amount?.unit && /^\s*\d+\p{L}/u.test(text.value)
  if (!read?.amount || !read.name || second || isBrand || index.value.find(text.value)) return { name: cleanName(text.value) }
  return { name: read.name, amount: read.amount }
})
const matches = computed(() => searchIngredients(ingredients.value ?? [], typed.value.name))
const canCreate = computed(() => ingredients.value && /\p{L}/u.test(typed.value.name) && !index.value.find(typed.value.name))

/** What people chose. Without an id it is new. */
const chosen = ref<{ id?: string; name: string }>()
const section = ref<Section>('other')
const amount = shallowRef<Amount>()
const unit = ref('')
const field = useTemplateRef('field')
const submit = useTemplateRef('submit')
const { error, busy, run } = useAction()

onMounted(() => field.value?.focus())

async function choose(ingredient?: Ingredient) {
  amount.value = typed.value.amount
  if (!(await run(async () => (unit.value = ingredient ? await readUsualUnit(ingredient.id) : '')))) return
  if (!ingredient) {
    const { name, section: usual } = makeIngredient(typed.value.name, new Set())
    chosen.value = { name }
    section.value = usual
  } else chosen.value = { id: ingredient.id, name: ingredient.name }
  await nextTick()
  submit.value?.focus()
}

function enter() {
  if (typed.value.name && ingredients.value) choose(index.value.find(typed.value.name) ?? matches.value[0])
}

async function back() {
  chosen.value = undefined
  await nextTick()
  field.value?.focus()
}

async function add() {
  const what = chosen.value!
  if (!(await run(() => addItem(what.id ? { ingredientId: what.id } : { name: what.name, section: section.value }, amount.value)))) return
  say(`Added ${what.name}.`)
  emit('close')
}
</script>

<template>
  <AppSheet title="Add item" @close="emit('close')">
    <div v-if="!chosen" class="search">
      <form @submit.prevent="enter">
        <input ref="field" v-model="text" aria-label="Search ingredients" placeholder="Search ingredients" autocomplete="off" enterkeyhint="search" />
      </form>
      <ul>
        <li v-for="ingredient in matches.slice(0, 30)" :key="ingredient.id">
          <button type="button" class="row" @click="choose(ingredient)"><span>{{ ingredient.name }}</span></button>
        </li>
        <li v-if="canCreate">
          <button type="button" class="row create" @click="choose()"><AppIcon name="add" /><span>Create “{{ typed.name }}”</span></button>
        </li>
      </ul>
    </div>
    <template v-else>
      <div class="chosen">
        <IconButton icon="back" label="Choose another ingredient" @click="back" />
        <strong>{{ chosen.name }}</strong>
        <small v-if="!chosen.id">New ingredient</small>
      </div>
      <AmountControl :name="chosen.name" :amount="amount" :usual-unit="unit" :save="async (next) => ((amount = next), true)" />
      <SectionChoice v-if="!chosen.id" v-model="section" />
      <button ref="submit" type="button" class="add" :disabled="busy" @click="add">Add</button>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </AppSheet>
</template>

<style scoped>
/* As tall as a sheet gets, so that the field and what it finds stay above the keyboard of a phone. */
.search { min-height: 75dvh; }
.search ul { margin: 0.5rem 0 0; }
.create { justify-content: flex-start; color: var(--accent); font-weight: 600; }
.row span { overflow-wrap: anywhere; }
.chosen { display: flex; align-items: center; gap: 0.25rem; margin: 0 0 0.5rem -0.625rem; }
.chosen strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.add { width: 100%; margin-top: 1rem; }
</style>
