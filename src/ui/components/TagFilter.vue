<script setup lang="ts">
import { computed } from 'vue'
import { hasTags, tagsIn } from '../../domain/tags'

/** `matches` are the recipes that the search and the chosen tags leave. Only tags that some of them have are offered. */
const props = defineProps<{ matches: { tags: string[] }[] }>()
const chosen = defineModel<string[]>({ required: true })

const others = computed(() => tagsIn(props.matches).filter((tag) => !hasTags({ tags: chosen.value }, [tag])))
</script>

<template>
  <div v-if="chosen.length || others.length" class="chips tags" role="group" aria-label="Filter by tags">
    <button v-if="chosen.length" type="button" class="chip clear" @click="chosen = []">Clear</button>
    <button v-for="tag in chosen" :key="tag" type="button" class="chip" aria-pressed="true" @click="chosen = chosen.filter((other) => other !== tag)">{{ tag }}</button>
    <button v-for="tag in others" :key="tag" type="button" class="chip" aria-pressed="false" @click="chosen = [...chosen, tag]">{{ tag }}</button>
  </div>
</template>

<style scoped>
.clear { border-color: transparent; background: none; color: var(--accent); font-weight: 600; }
/* Smaller on a phone, so that all tags fit in a few rows and the recipes stay in view. */
@media (max-width: 47.99rem) {
  .tags { gap: 0.375rem; }
  .chip { min-height: 2.25rem; padding-inline: 0.625rem; font-size: 0.875rem; }
}
</style>
