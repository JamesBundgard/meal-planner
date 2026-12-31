<script setup lang="ts">
import { ref, watch } from 'vue'
import { SAVED } from '../../domain/collection'
import { saveWeekAsPlan } from '../../data/plans'
import { say } from '../message'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ week: string }>()
const emit = defineEmits<{ close: [] }>()

const name = ref('')
const overview = ref('')
const taken = ref(false)
const { error, run } = useAction()
watch(name, () => (taken.value = false))

async function save() {
  if (!name.value.trim()) return
  const done = await saveWeekAsPlan(props.week, { name: name.value, overview: overview.value, overwrite: taken.value })
  taken.value = !done
  if (!done) return
  say(`Saved this week as the plan “${name.value.trim()}”.`)
  emit('close')
}
</script>

<template>
  <AppSheet title="Save week as plan" @close="emit('close')">
    <form class="stack" @submit.prevent="run(save)">
      <label>Name <input v-model="name" class="field" required autocomplete="off" /></label>
      <label>Overview (optional) <textarea v-model="overview" class="field" rows="3" /></label>
      <p v-if="taken" class="error" role="alert">
        “{{ SAVED.name }}” already has a plan with this name. Overwriting replaces its meals and overview with this week.
      </p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button>{{ taken ? 'Overwrite' : 'Save' }}</button>
      </div>
    </form>
  </AppSheet>
</template>
