<script setup lang="ts">
import { computed, ref } from 'vue'
import { listIngredients, mergeIngredient } from '../../data/ingredients'
import { ingredientKey, type Ingredient } from '../../domain/ingredient'
import { UserError } from '../../domain/userError'
import { ask } from '../ask'
import { useAction } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ ingredient: Ingredient }>()
/** `merged` has the ingredient that is left. */
const emit = defineEmits<{ close: []; merged: [id: string] }>()

const all = useLiveQuery(listIngredients)
const others = computed(() => all.value?.filter(({ id }) => id !== props.ingredient.id) ?? [])
const into = ref('')
const { error, run } = useAction()

const merge = () => run(async () => {
  const target = others.value.find(({ name }) => ingredientKey(name) === ingredientKey(into.value))
  if (!target) throw new UserError('Choose an ingredient from the list.')
  if (!(await ask(`Merge “${props.ingredient.name}” into “${target.name}”? All recipes will use “${target.name}”.`, 'Merge'))) return
  await mergeIngredient(props.ingredient.id, target.id)
  emit('merged', target.id)
})
</script>

<template>
  <AppSheet :title="`Merge ${ingredient.name}`" @close="emit('close')">
    <form class="stack" @submit.prevent="merge" @input="error = ''">
      <label>
        Ingredient to keep
        <input v-model="into" class="field" list="other-ingredients" required autocomplete="off" />
      </label>
      <datalist id="other-ingredients"><option v-for="{ id, name } in others" :key="id" :value="name" /></datalist>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button>Merge</button>
    </form>
  </AppSheet>
</template>
