<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ask } from '../ask'
import { deleteIngredient, getIngredient, listIngredients, mergeIngredient, saveIngredient } from '../../data/ingredients'
import { ingredientKey } from '../../domain/ingredient'
import { SECTIONS, type Section } from '../../domain/sections'
import { UserError } from '../../domain/userError'
import { useAction } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'

const props = defineProps<{ id: string }>()
const router = useRouter()

const found = useLiveQuery(() => getIngredient(props.id), () => props.id)
const all = useLiveQuery(listIngredients)
const others = computed(() => all.value?.filter(({ id }) => id !== props.id) ?? [])
const form = reactive({ name: '', aliases: '', section: 'other' as Section, isStaple: false })
const mergeInto = ref('')
const { error, run } = useAction()
const saved = ref(false)

watch(() => found.value?.ingredient, (ingredient) => {
  if (ingredient) Object.assign(form, { name: ingredient.name, aliases: ingredient.aliases.join('\n'), section: ingredient.section, isStaple: ingredient.isStaple })
}, { immediate: true })

function attempt(action: () => Promise<void>) {
  saved.value = false
  return run(action)
}

const save = () => attempt(async () => {
  const { name, aliases, section, isStaple } = form
  await saveIngredient({ id: props.id, name, aliases: aliases.split('\n'), section, isStaple })
  saved.value = true
})

const merge = () => attempt(async () => {
  const target = others.value.find(({ name }) => ingredientKey(name) === ingredientKey(mergeInto.value))
  if (!target) throw new UserError('Choose an ingredient from the list.')
  if (!(await ask(`Merge “${found.value!.ingredient.name}” into “${target.name}”? All recipes will use “${target.name}”.`, 'Merge'))) return
  await mergeIngredient(props.id, target.id)
  mergeInto.value = ''
  router.replace(`/recipes/ingredients/${target.id}`)
})

const remove = () => attempt(async () => {
  if (!(await ask(`Delete “${found.value!.ingredient.name}”?`, 'Delete'))) return
  await deleteIngredient(props.id)
  router.replace('/recipes/ingredients')
})
</script>

<template>
  <RouterLink class="back" to="/recipes/ingredients">‹ Ingredients</RouterLink>
  <template v-if="found">
    <h1>{{ found.ingredient.name }}</h1>
    <form class="stack" @submit.prevent="save" @input="saved = false">
      <label>Name<input v-model="form.name" class="field" required autocomplete="off" /></label>
      <label>
        Other names
        <small>One per line. A typed line with one of these finds this ingredient.</small>
        <textarea v-model="form.aliases" class="field" rows="2" />
      </label>
      <label>
        Store section
        <select v-model="form.section" class="field"><option v-for="{ id: section, title } in SECTIONS" :key="section" :value="section">{{ title }}</option></select>
      </label>
      <label class="check"><input v-model="form.isStaple" type="checkbox" /> Staple, which I usually have at home</label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="saved" role="status">Saved.</p>
      <button>Save</button>
    </form>

    <h2>Used in {{ count(found.recipes.length, 'recipe') }}</h2>
    <ul v-if="found.recipes.length">
      <li v-for="recipe in found.recipes" :key="recipe.id"><RouterLink class="row" :to="`/recipes/${recipe.id}`">{{ recipe.name }}</RouterLink></li>
    </ul>

    <h2>Merge into another ingredient</h2>
    <form @submit.prevent="merge">
      <input v-model="mergeInto" list="other-ingredients" required aria-label="Ingredient to merge into" placeholder="Ingredient to keep" autocomplete="off" />
      <datalist id="other-ingredients"><option v-for="{ id: other, name } in others" :key="other" :value="name" /></datalist>
      <button class="secondary">Merge</button>
    </form>
    <div class="actions">
      <button type="button" class="secondary" :disabled="found.recipes.length > 0" @click="remove">Delete</button>
    </div>
    <p v-if="found.recipes.length" class="empty">An ingredient that recipes use can’t be deleted.</p>
  </template>
  <p v-else-if="found === null" class="empty">This ingredient no longer exists.</p>
</template>

<style scoped>
.stack .check { flex-direction: row; align-items: center; gap: 0.75rem; min-height: 2.75rem; font-weight: 400; }
.check input { width: 1.5rem; height: 1.5rem; accent-color: var(--accent); }
.stack p { margin: 0; }
</style>
