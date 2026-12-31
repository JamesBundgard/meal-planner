<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref, shallowRef, toRaw, useTemplateRef } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { ask } from '../ask'
import { SAVED } from '../../domain/collection'
import AppIcon from '../components/AppIcon.vue'
import CollectionSelect from '../components/CollectionSelect.vue'
import IngredientRows from '../components/IngredientRows.vue'
import NutritionFields from '../components/NutritionFields.vue'
import TagInput from '../components/TagInput.vue'
import TopBar from '../components/TopBar.vue'
import { readIndex } from '../../data/ingredients'
import { getRecipe, listRecipes, saveRecipe } from '../../data/recipes'
import { dropDraft, keepDraft, takeDraft } from '../draft'
import type { Ingredient, RecipeIngredient } from '../../domain/ingredient'
import { cleanNutrition, NUTRIENTS, type NutrientId, type Nutrition } from '../../domain/nutrition'
import { normalizeLink, toSteps, type Recipe } from '../../domain/recipe'
import { tagsIn } from '../../domain/tags'
import { returnTo } from '../navigation'
import { useAction } from '../useAction'

const props = defineProps<{ id?: string }>()
const router = useRouter()

const toFields = (nutrition: Nutrition = {}) => Object.fromEntries(NUTRIENTS.map(({ id }) => [id, nutrition[id] ?? ''])) as Record<NutrientId, number | ''>

const form = reactive({
  name: '',
  collectionId: SAVED.id,
  servings: 4 as number | '',
  activeMinutes: '' as number | '',
  rating: '' as number | '',
  ratingNote: '',
  tags: [] as string[],
  ingredients: [] as RecipeIngredient[],
  /** What saving adds to the ingredient list. */
  created: [] as Ingredient[],
  aliases: [] as { id: string; alias: string }[],
  steps: '',
  link: '',
  notes: '',
  nutrition: toFields(),
})
let original: Recipe | undefined
const known = shallowRef<Ingredient[]>([])
const knownTags = shallowRef<string[]>([])
const rows = useTemplateRef('rows')
const tagInput = useTemplateRef('tagInput')
const status = ref<'loading' | 'ready' | 'missing'>('loading')
const { error: loadError, run: read } = useAction('This recipe could not be read. Close the app and open it again.')
const linkError = ref(false)
const { error: saveError, run } = useAction('The recipe could not be saved. Your text is still here, so try again.')
const makes = ref(false)
let saved = JSON.stringify(form)

const draftName = `recipe ${props.id ?? ''}`
keepDraft(draftName, () => (JSON.stringify(form) === saved ? undefined : { ...form }))
onUnmounted(dropDraft)
const restoreDraft = async () => Object.assign(form, await takeDraft<typeof form>(draftName))

onMounted(() => read(load))

async function load() {
  known.value = [...(await readIndex()).byId.values()]
  knownTags.value = tagsIn(await listRecipes())
  if (!props.id) {
    await restoreDraft()
    status.value = 'ready'
    return
  }
  const recipe = await getRecipe(props.id)
  if (!recipe) {
    status.value = 'missing'
    return
  }
  const { name, servings, link, notes } = recipe
  original = recipe
  makes.value = Boolean(recipe.makes)
  Object.assign(form, { name, servings, link, notes, activeMinutes: recipe.activeMinutes ?? '', rating: recipe.rating ?? '', ratingNote: recipe.ratingNote ?? '' })
  form.collectionId = recipe.collectionId
  form.tags = recipe.tags
  form.ingredients = recipe.ingredients
  form.steps = recipe.steps.join('\n')
  form.nutrition = toFields(recipe.nutrition)
  saved = JSON.stringify(form)
  await restoreDraft()
  status.value = 'ready'
}

onBeforeRouteLeave(() => JSON.stringify(form) === saved || ask('Leave without saving this recipe?', 'Leave'))

async function save() {
  const link = normalizeLink(form.link)
  linkError.value = link === null
  if (link === null) return
  tagInput.value?.finish()
  if (rows.value && !rows.value.finish()) return
  await run(async () => {
    const { tags, ingredients, created, aliases } = JSON.parse(JSON.stringify(toRaw(form))) as typeof form
    const id = await saveRecipe(
      {
        ...original,
        name: form.name,
        collectionId: form.collectionId,
        servings: Number(form.servings),
        servingsMax: form.servings === original?.servings ? original.servingsMax : undefined,
        activeMinutes: form.activeMinutes === '' ? undefined : form.activeMinutes,
        rating: form.rating === '' ? undefined : form.rating,
        ratingNote: form.ratingNote.trim() || undefined,
        tags,
        ingredients: ingredients.filter(({ text }) => text.trim()),
        steps: toSteps(form.steps),
        link,
        notes: form.notes.trim(),
        nutrition: cleanNutrition(form.nutrition),
      },
      props.id,
      { created, aliases },
    )
    saved = JSON.stringify(form)
    returnTo(router, `/recipes/${id}`)
  })
}
</script>

<template>
  <TopBar :title="id ? 'Edit recipe' : 'New recipe'" :parent="id ? `/recipes/${id}` : '/recipes'" />
  <form v-if="status === 'ready'" class="stack" @submit.prevent="save">
    <label>
      Name
      <input v-model="form.name" class="field" required pattern=".*\S.*" autocomplete="off" />
    </label>
    <label>
      Collection
      <CollectionSelect v-model="form.collectionId" />
    </label>
    <div class="fields">
      <label :title="makes ? 'Batches' : 'Servings'">
        <AppIcon name="people" /><span class="spoken">{{ makes ? 'Batches' : 'Servings' }}</span>
        <input v-model.number="form.servings" class="field" type="number" inputmode="numeric" min="1" max="99" step="1" required />
      </label>
      <label title="Active minutes">
        <AppIcon name="time" /><span class="spoken">Active minutes</span>
        <input v-model.number="form.activeMinutes" class="field" type="number" inputmode="numeric" min="1" max="999" step="1" />
      </label>
      <label title="Rating of 10">
        <AppIcon name="rating" /><span class="spoken">Rating of 10</span>
        <input v-model.number="form.rating" class="field" type="number" inputmode="decimal" min="0" max="10" step="0.5" />
      </label>
    </div>
    <label>
      Rating note
      <textarea v-model="form.ratingNote" class="field" rows="1" />
    </label>
    <TagInput ref="tagInput" v-model="form.tags" :known="knownTags" />
    <IngredientRows ref="rows" v-model="form.ingredients" v-model:created="form.created" v-model:aliases="form.aliases" :known="known" />
    <label>
      Instructions
      <small>One step per line.</small>
      <textarea v-model="form.steps" class="field" rows="6" />
    </label>
    <label>
      Link
      <input v-model="form.link" class="field" inputmode="url" autocapitalize="off" autocomplete="off" :aria-invalid="linkError" @input="linkError = false" />
      <small v-if="linkError" class="error" role="alert">Enter a web address, such as example.com/recipe, or leave this empty.</small>
    </label>
    <label>
      Notes
      <textarea v-model="form.notes" class="field" rows="3" />
    </label>
    <NutritionFields v-model="form.nutrition" />
    <p v-if="saveError" class="error" role="alert">{{ saveError }}</p>
    <button>Save recipe</button>
  </form>
  <p v-else-if="loadError" class="error" role="alert">{{ loadError }}</p>
  <p v-else-if="status === 'missing'" class="empty">This recipe no longer exists.</p>
</template>

<style scoped>
.fields label { position: relative; flex-direction: row; align-items: center; min-width: 0; color: var(--muted); }
.fields .field { flex: 1; width: 0; padding: 0 0.25rem 0 0.625rem; }
</style>
