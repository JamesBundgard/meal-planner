<script setup lang="ts">
import { computed, onUnmounted, shallowRef } from 'vue'
import { setAsk } from '../src/ask'
import AppSheet from '../src/components/AppSheet.vue'

const open = shallowRef<{ question: string; action: string; answer: (yes: boolean) => void }>()
/** The question itself, and what may follow it, such as a list of meals. */
const parts = computed(() => /^(.*?\?)(?: (.+))?$/s.exec(open.value?.question ?? '')?.slice(1) ?? [open.value?.question])

setAsk((question, action) => new Promise((resolve) => {
  open.value?.answer(false)
  open.value = { question, action, answer: resolve }
}))
onUnmounted(() => answer(false))

function answer(yes: boolean) {
  open.value?.answer(yes)
  open.value = undefined
}
</script>

<template>
  <AppSheet v-if="open" :title="parts[0]!" @close="answer(false)">
    <p v-if="parts[1]">{{ parts[1] }}</p>
    <div class="actions">
      <button type="button" @click="answer(true)">{{ open.action }}</button>
      <button type="button" class="secondary" @click="answer(false)">Cancel</button>
    </div>
  </AppSheet>
</template>
