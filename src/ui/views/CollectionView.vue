<script lang="ts">
import { reactive } from 'vue'

/** Parts of collections that are folded, for as long as the app is open. */
const folded = reactive(new Set<string>())
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { SAVED } from '../../domain/collection'
import CollectionSheet from '../components/CollectionSheet.vue'
import ExportSheet from '../components/ExportSheet.vue'
import IconButton from '../components/IconButton.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import PlanCard from '../components/PlanCard.vue'
import RecipePicture from '../components/RecipePicture.vue'
import TopBar from '../components/TopBar.vue'
import { deleteCollection, listContents } from '../../data/collections'
import { exportCollection } from '../../data/exportLibrary'
import { returnTo } from '../navigation'
import { act } from '../useAction'
import { useLiveQuery } from '../useLiveQuery'

const props = defineProps<{ id: string }>()
const router = useRouter()

const contents = useLiveQuery(listContents)
const content = computed(() => contents.value?.find(({ collection }) => collection.id === props.id))
/** Of all recipes, because a plan can use those of other collections. */
const names = computed(() => new Map(contents.value?.flatMap(({ recipes }) => recipes.map(({ id, name }) => [id, name]))))
const open = ref<'edit' | 'export'>()

/** Says so when it still holds something. An empty one is easily made again, so there is no question. */
const remove = () => act(async () => {
  await deleteCollection(props.id)
  returnTo(router, '/collections')
})

function fold(part: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) folded.delete(part)
  else folded.add(part)
}
</script>

<template>
  <TopBar :title="content?.collection.name" parent="/collections">
    <template v-if="content" #tools>
      <IconButton v-if="id !== SAVED.id" icon="edit" :label="`Edit ${content.collection.name}`" @click="open = 'edit'" />
      <MoreMenu v-if="id !== SAVED.id || content.plans.length || content.recipes.length" :label="`More for ${content.collection.name}`">
        <MenuItem v-if="content.plans.length || content.recipes.length" icon="export" @click="open = 'export'">Export</MenuItem>
        <MenuItem v-if="id !== SAVED.id" icon="remove" @click="remove">Delete</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <template v-if="content">
    <details :open="!folded.has(`${id} plans`)" @toggle="fold(`${id} plans`, $event)">
      <summary><h2>Plans</h2><small>{{ content.plans.length }}</small></summary>
      <ul v-if="content.plans.length" class="cards">
        <li v-for="plan in content.plans" :key="plan.id">
          <PlanCard :plan="plan" :names="names" :to="`/plans/${plan.id}`" />
        </li>
      </ul>
      <p v-else class="empty">{{ id === SAVED.id ? 'No plans yet. Weeks that you save as a plan come here.' : 'No plans yet. Open a plan to move it here.' }}</p>
    </details>
    <details :open="!folded.has(`${id} recipes`)" @toggle="fold(`${id} recipes`, $event)">
      <summary><h2>Recipes</h2><small>{{ content.recipes.length }}</small></summary>
      <template v-if="content.recipes.length">
        <RouterLink class="back" :to="{ path: '/recipes', query: { collection: id } }">Search these recipes ›</RouterLink>
        <ul>
          <li v-for="recipe in content.recipes" :key="recipe.id">
            <RouterLink class="row" :to="`/recipes/${recipe.id}`">
              <RecipePicture class="thumb" :recipe-id="recipe.id" />
              <span>{{ recipe.name }}</span>
            </RouterLink>
          </li>
        </ul>
      </template>
      <p v-else class="empty">{{ id === SAVED.id ? 'No recipes yet. Recipes that you add come here.' : 'No recipes yet. Edit a recipe to move it here.' }}</p>
    </details>
    <CollectionSheet v-if="open === 'edit'" :collection="content.collection" @close="open = undefined" />
    <ExportSheet v-if="open === 'export'" :title="`Export “${content.collection.name}”`" :make="() => exportCollection(id)" @close="open = undefined" />
  </template>
  <p v-else-if="contents" class="empty">This collection no longer exists.</p>
</template>

<style scoped>
details { border-top: 1px solid var(--line); }
summary { display: flex; align-items: center; gap: 0.75rem; min-height: 3.5rem; padding: 0.5rem 0.25rem; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::before { content: '›'; flex: none; width: 1rem; color: var(--accent); font-size: 1.5rem; line-height: 1; text-align: center; }
details[open] > summary::before { transform: rotate(90deg); }
summary h2 { flex: 1; margin: 0; }
.cards { margin: 0.25rem 0 1.5rem; }
</style>
