<script setup lang="ts">
import { ref } from 'vue'
import { changePlan } from '../../data/plans'
import type { Plan } from '../../domain/plan'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'
import CollectionSelect from './CollectionSelect.vue'

const props = defineProps<{ plan: Plan }>()
const emit = defineEmits<{ close: [] }>()

const name = ref(props.plan.name)
const collectionId = ref(props.plan.collectionId)
const { error, run } = useAction()

async function save() {
  if (await run(() => changePlan(props.plan.id, { name: name.value, collectionId: collectionId.value }))) emit('close')
}
</script>

<template>
  <AppSheet title="Edit plan" @close="emit('close')">
    <form class="stack" @submit.prevent="save" @input="error = ''">
      <label>Name <input v-model="name" class="field" required autocomplete="off" /></label>
      <label>Collection <CollectionSelect v-model="collectionId" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button>Save</button>
    </form>
  </AppSheet>
</template>
