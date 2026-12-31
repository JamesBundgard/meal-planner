<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { hasTags, tagsIn } from '../../domain/tags'
import AppIcon from './AppIcon.vue'
import CollectionSelect from './CollectionSelect.vue'

/** `matches` are the recipes that the search and the filters leave. Only tags that some of them have are offered. */
const props = defineProps<{ matches: { tags: string[] }[] }>()
const collectionId = defineModel<string>('collectionId', { required: true })
const chosen = defineModel<string[]>('tags', { required: true })

const others = computed(() => tagsIn(props.matches).filter((tag) => !hasTags({ tags: chosen.value }, [tag])))
const isChosen = (tag: string) => chosen.value.includes(tag)
/** Only recipes that use something at home. */
const atHome = defineModel<boolean>('atHome', { required: true })
const row = useTemplateRef('row')

function toggle(tag: string) {
  chosen.value = isChosen(tag) ? chosen.value.filter((other) => other !== tag) : [...chosen.value, tag]
  // Chosen tags come first, so that is where to look.
  row.value?.scrollTo?.({ left: 0, behavior: 'smooth' })
}
</script>

<template>
  <div ref="row" class="filters">
    <button type="button" class="chip home" aria-label="Use what is at home" title="Use what is at home" :aria-pressed="atHome" @click="atHome = !atHome"><AppIcon name="home" /></button>
    <CollectionSelect v-model="collectionId" all />
    <div v-if="chosen.length || others.length" class="tags" role="group" aria-label="Filter by tags">
      <button v-for="tag in [...chosen, ...others]" :key="tag" type="button" class="chip" :aria-pressed="isChosen(tag)" @click="toggle(tag)">{{ tag }}</button>
    </div>
  </div>
</template>

<style scoped>
/* One row that swipes, up to the edges of the page or the sheet. */
.filters { display: flex; gap: 0.5rem; margin: 0.5rem -1rem 0; padding: 0.25rem 1rem; overflow-x: auto; scrollbar-width: none; }
.tags { flex-wrap: nowrap; }
.chip { flex: none; max-width: 16rem; min-height: 2.75rem; }
.home { display: inline-flex; align-items: center; }
.home .icon { width: 1.25rem; }
.filters :deep(select) { flex: none; width: auto; max-width: 11rem; min-height: 2.75rem; padding: 0 0.5rem; border-radius: 1.375rem; }
/* A mouse can't swipe. */
@media (min-width: 48rem) {
  .filters { flex-wrap: wrap; margin-inline: 0; padding-inline: 0; overflow: visible; }
  .tags { display: contents; }
  .chip { min-height: 2.25rem; }
}
</style>
