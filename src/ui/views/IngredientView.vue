<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ask } from '../ask'
import IngredientSheet from '../components/IngredientSheet.vue'
import IconButton from '../components/IconButton.vue'
import MenuItem from '../components/MenuItem.vue'
import MergeSheet from '../components/MergeSheet.vue'
import MoreMenu from '../components/MoreMenu.vue'
import TopBar from '../components/TopBar.vue'
import { deleteIngredient, getIngredient } from '../../data/ingredients'
import { SECTIONS } from '../../domain/sections'
import { returnTo } from '../navigation'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'

const props = defineProps<{ id: string }>()
const router = useRouter()

const found = useLiveQuery(() => getIngredient(props.id), () => props.id)
const titles = new Map(SECTIONS.map(({ id, title }) => [id, title]))
const open = ref<'edit' | 'merge'>()

function goTo(id: string) {
  open.value = undefined
  router.replace(`/recipes/ingredients/${id}`)
}

const remove = () => act(async () => {
  // One that recipes use can't be deleted, so then there is nothing to ask.
  if (!found.value?.recipes.length && !(await ask(`Delete “${found.value!.ingredient.name}”?${found.value!.isAtHome ? ' It is also removed from Home.' : ''}`, 'Delete'))) return
  await deleteIngredient(props.id)
  returnTo(router, '/recipes/ingredients')
})
</script>

<template>
  <TopBar :title="found?.ingredient.name" parent="/recipes/ingredients">
    <template v-if="found" #tools>
      <IconButton icon="edit" :label="`Edit ${found.ingredient.name}`" @click="open = 'edit'" />
      <MoreMenu :label="`More for ${found.ingredient.name}`">
        <MenuItem icon="merge" @click="open = 'merge'">Merge into another</MenuItem>
        <MenuItem icon="remove" @click="remove">Delete</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <template v-if="found">
    <p class="facts">
      <span>{{ titles.get(found.ingredient.section) }}</span>
      <span v-if="found.ingredient.isStaple">Staple</span>
      <span v-if="found.ingredient.aliases.length">Also called {{ found.ingredient.aliases.join(', ') }}</span>
    </p>
    <h2>Used in {{ count(found.recipes.length, 'recipe') }}</h2>
    <ul v-if="found.recipes.length">
      <li v-for="recipe in found.recipes" :key="recipe.id"><RouterLink class="row" :to="`/recipes/${recipe.id}`">{{ recipe.name }}</RouterLink></li>
    </ul>
    <IngredientSheet v-if="open === 'edit'" :ingredient="found.ingredient" @close="open = undefined" />
    <MergeSheet v-if="open === 'merge'" :ingredient="found.ingredient" @merged="goTo" @close="open = undefined" />
  </template>
  <p v-else-if="found === null" class="empty">This ingredient no longer exists.</p>
</template>
