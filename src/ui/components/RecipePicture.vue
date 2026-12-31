<script setup lang="ts">
import { getPicture } from '../../data/recipes'
import { useLiveQuery } from '../useLiveQuery'

const props = defineProps<{ recipeId?: string }>()
const image = useLiveQuery(
  async () => (props.recipeId ? getPicture(props.recipeId) : undefined),
  () => props.recipeId,
)
</script>

<template>
  <img v-if="image" :src="image" alt="" decoding="async" draggable="false" />
  <span v-else class="no-picture" aria-hidden="true" />
</template>
