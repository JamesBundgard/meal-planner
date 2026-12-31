<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { toBlob, type LibraryFile } from '../../data/exportLibrary'
import { UserError } from '../../domain/userError'
import { useAction } from '../useAction'
import { count, formatSize } from '../words'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ title: string; make: () => Promise<LibraryFile | null> }>()
const emit = defineEmits<{ close: [] }>()

const file = shallowRef<LibraryFile & { data: Blob }>()
const { error, run } = useAction('The file could not be prepared. Close this and try again.')
const saved = ref(false)

const contents = computed(() => {
  if (!file.value) return ''
  const { recipes, images, plans, weeks, typedItems, home } = file.value.library
  const parts = [
    plans.length && count(plans.length, 'plan'), count(recipes.length, 'recipe'), count(Object.keys(images).length, 'picture'),
    weeks?.length && count(weeks.length, 'week'), typedItems?.length && count(typedItems.length, 'typed shopping item'), home?.length && `${count(home.length, 'item')} at home`,
  ].filter(Boolean)
  return `${parts.join(', ')} (${formatSize(file.value.data.size)})`
})

onMounted(() => run(async () => {
  const made = await props.make()
  if (!made) throw new UserError('This no longer exists, so there is nothing to export.')
  file.value = { ...made, data: toBlob(made.library) }
}))

function save() {
  if (!file.value) return
  const url = URL.createObjectURL(file.value.data)
  const link = document.createElement('a')
  link.href = url
  link.download = file.value.filename
  link.click()
  // Some browsers read the file only after a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  saved.value = true
}
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <div class="stack">
      <template v-if="file">
        <p class="line">{{ file.filename }}<br /><small>{{ contents }}</small></p>
        <p v-if="!file.library.weeks">Your weeks, shopping lists and the food at home are not in this file. They are in an export of everything.</p>
        <button type="button" @click="save">Save file</button>
        <p v-if="saved" role="status">Your browser is downloading the file.</p>
      </template>
      <p v-else-if="!error" role="status">Preparing the file…</p>
      <p v-else class="error" role="alert">{{ error }}</p>
    </div>
  </AppSheet>
</template>
