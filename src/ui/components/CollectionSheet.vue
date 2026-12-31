<script setup lang="ts">
import { ref } from 'vue'
import type { Collection } from '../../domain/collection'
import { saveCollection } from '../../data/collections'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'

/** Without a collection, it makes a new one. */
const props = defineProps<{ collection?: Collection }>()
const emit = defineEmits<{ close: [] }>()

const name = ref(props.collection?.name ?? '')
const { error, run } = useAction()

async function save() {
  if (await run(() => saveCollection(name.value, props.collection?.id))) emit('close')
}
</script>

<template>
  <AppSheet :title="collection ? 'Edit collection' : 'New collection'" @close="emit('close')">
    <form class="stack" @submit.prevent="save">
      <label>Name <input v-model="name" class="field" required autocomplete="off" @input="error = ''" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button>Save</button>
    </form>
  </AppSheet>
</template>
