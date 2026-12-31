<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { addHome, getHome } from '../../data/home'
import { listIngredients } from '../../data/ingredients'
import { addItem, readUsualUnit } from '../../data/shopping'
import type { HomeItem } from '../../domain/home'
import { makeIngredient, type Ingredient } from '../../domain/ingredient'
import { IngredientIndex, readWanted, searchIngredients } from '../../domain/ingredientIndex'
import type { Section } from '../../domain/sections'
import type { Amount } from '../../domain/units'
import { homeAmount, homeDate } from '../formatHome'
import { say, sayWithUndo } from '../message'
import { useAction } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import { useToday } from '../useToday'
import AmountControl from './AmountControl.vue'
import AppIcon from './AppIcon.vue'
import AppSheet from './AppSheet.vue'
import IconButton from './IconButton.vue'
import SectionChoice from './SectionChoice.vue'

/** For the shopping list, or with `home` for the food at home. */
const props = defineProps<{ home?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const ingredients = useLiveQuery(listIngredients)
const index = computed(() => new IngredientIndex(ingredients.value ?? []))
const text = ref('')
/** "2 cups rice" looks for rice, and starts with that amount. */
const typed = computed(() => readWanted(text.value, index.value))
const matches = computed(() => searchIngredients(ingredients.value ?? [], typed.value.name))
const canCreate = computed(() => ingredients.value && /\p{L}/u.test(typed.value.name) && !index.value.find(typed.value.name))

/** What people chose. Without an id it is new. */
const chosen = ref<{ id?: string; name: string }>()
const section = ref<Section>('other')
const amount = shallowRef<Amount>()
const unit = ref('')
const expires = ref('')
/** What is there already. It is replaced, because one ingredient is there once. */
const present = shallowRef<HomeItem | null>()
const today = useToday()
/** Such as "2 cups, added December 12, 2026". */
function describe(item: HomeItem): string {
  const { label } = homeDate(item, today.value)
  return [homeAmount(item), label.charAt(0).toLowerCase() + label.slice(1)].filter(Boolean).join(', ')
}
const field = useTemplateRef('field')
const submit = useTemplateRef('submit')
const { error, busy, run } = useAction()

onMounted(() => field.value?.focus())

async function choose(ingredient?: Ingredient) {
  amount.value = typed.value.amount
  expires.value = ''
  const isRead = await run(async () => {
    unit.value = ingredient ? await readUsualUnit(ingredient.id) : ''
    present.value = props.home && ingredient ? await getHome(ingredient.id) : null
  })
  if (!isRead) return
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
  const { id, name } = chosen.value!
  const what = id ? { ingredientId: id } : { name, section: section.value }
  const isDone = await run(async () => {
    if (!props.home) {
      await addItem(what, amount.value)
      return say(`Added ${name}.`)
    }
    const { isReplaced, undo } = await addHome(what, { amount: amount.value, expires: expires.value || undefined })
    sayWithUndo(`${isReplaced ? 'Replaced' : 'Added'} ${name}.`, undo)
  })
  if (isDone) emit('close')
}
</script>

<template>
  <AppSheet :title="home ? 'Add food' : 'Add item'" @close="emit('close')">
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
      <label v-if="home" class="expires"><AppIcon name="expires" /> Expires <input v-model="expires" type="date" /></label>
      <SectionChoice v-if="!chosen.id" v-model="section" />
      <p v-if="present" class="present">
        <AppIcon name="home" /> <span>Already at home: {{ describe(present) }}. This replaces it.</span>
      </p>
      <button ref="submit" type="button" class="add" :disabled="busy" @click="add">{{ present ? 'Replace' : 'Add' }}</button>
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
/* A date field is as wide as its text wants to be. */
.expires { display: flex; align-items: center; gap: 0.5rem; margin-top: 0.75rem; color: var(--muted); font-size: 0.875rem; font-weight: 600; }
.expires input { flex: 1; min-width: 0; max-width: 12rem; height: 2.75rem; margin-left: auto; padding: 0 0.375rem; border: 1px solid var(--field-line); border-radius: 0.625rem; background: var(--surface); color: var(--text); font-size: 1rem; font-weight: 400; }
.expires .icon { width: 1.25rem; }
.present { display: flex; gap: 0.5rem; margin: 1rem 0 0; }
.add { width: 100%; margin-top: 1rem; }
</style>
