<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import CollectionSheet from '../components/CollectionSheet.vue'
import IconButton from '../components/IconButton.vue'
import LibraryFiles from '../components/LibraryFiles.vue'
import MenuItem from '../components/MenuItem.vue'
import MoreMenu from '../components/MoreMenu.vue'
import TopBar from '../components/TopBar.vue'
import { listContents } from '../../data/collections'
import { useLiveQuery } from '../useLiveQuery'
import { count } from '../words'

const contents = useLiveQuery(listContents)
const adding = ref(false)
const files = useTemplateRef('files')
</script>

<template>
  <TopBar title="Collections" parent="/recipes">
    <template #tools>
      <IconButton icon="add" label="New collection" @click="adding = true" />
      <MoreMenu label="More for collections">
        <MenuItem v-for="{ icon, label, run } in files?.actions" :key="label" :icon="icon" @click="run">{{ label }}</MenuItem>
      </MoreMenu>
    </template>
  </TopBar>
  <LibraryFiles ref="files" />
  <ul>
    <li v-for="{ collection, plans, recipes } in contents" :key="collection.id">
      <RouterLink class="row" :to="`/collections/${collection.id}`">
        <span>{{ collection.name }}<small>{{ count(plans.length, 'plan') }}, {{ count(recipes.length, 'recipe') }}</small></span>
        <AppIcon name="next" />
      </RouterLink>
    </li>
  </ul>
  <CollectionSheet v-if="adding" @close="adding = false" />
</template>
