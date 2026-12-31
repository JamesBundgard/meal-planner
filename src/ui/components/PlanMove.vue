<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Collection } from '../../domain/collection'
import { movePlan } from '../../data/plans'
import { useAction } from '../useAction'
import CollectionSelect from './CollectionSelect.vue'

/** `current` is the collection that the plan is in. */
const props = defineProps<{ planId: string; current: Collection }>()

const chosen = ref(props.current.id)
const { error, run } = useAction()
watch(() => props.current.id, (id) => (chosen.value = id))
watch(chosen, () => (error.value = ''))
</script>

<template>
  <!-- A button moves it, because arrow keys in a closed list change it at every press. -->
  <form class="move" @submit.prevent="run(() => movePlan(planId, chosen))">
    <label>
      Collection
      <CollectionSelect v-model="chosen" />
    </label>
    <button v-if="chosen !== current.id">Move</button>
  </form>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
</template>

<style scoped>
.move { align-items: end; margin-top: 1rem; }
</style>
