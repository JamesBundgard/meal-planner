<script setup lang="ts">
import { ref } from 'vue'
import type { Collection } from '../../domain/collection'
import { deleteCollection, saveCollection } from '../../data/collections'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'

/** Without a collection, it makes a new one. */
const props = defineProps<{ collection?: Collection; isEmpty?: boolean }>()
const emit = defineEmits<{ close: []; deleted: [] }>()

const name = ref(props.collection?.name ?? '')
const { error, run } = useAction()

async function attempt(action: () => Promise<void>) {
  if (await run(action)) emit('close')
}

const remove = (id: string) =>
  attempt(async () => {
    await deleteCollection(id)
    emit('deleted')
  })
</script>

<template>
  <AppSheet :title="collection ? 'Edit collection' : 'New collection'" @close="emit('close')">
    <form class="stack" @submit.prevent="attempt(() => saveCollection(name, collection?.id))">
      <label>Name <input v-model="name" class="field" required autocomplete="off" @input="error = ''" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="collection && !isEmpty"><small>To delete this collection, first move its plans and recipes to another one.</small></p>
      <div class="actions">
        <button>Save</button>
        <button v-if="collection && isEmpty" type="button" class="secondary" @click="remove(collection.id)">Delete</button>
      </div>
    </form>
  </AppSheet>
</template>
