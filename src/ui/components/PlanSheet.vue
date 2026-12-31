<script setup lang="ts">
import { ref } from 'vue'
import { deletePlan, renamePlan } from '../../data/plans'
import type { Plan } from '../../domain/plan'
import { ask } from '../ask'
import { useAction } from '../useAction'
import AppSheet from './AppSheet.vue'

const props = defineProps<{ plan: Plan }>()
const emit = defineEmits<{ close: []; deleted: [] }>()

const name = ref(props.plan.name)
const { error, run } = useAction()

async function save() {
  if (await run(() => renamePlan(props.plan.id, name.value))) emit('close')
}

async function remove() {
  if (!(await ask(`Delete the plan “${props.plan.name}”? Its recipes stay, and so do the weeks that you filled from it.`, 'Delete'))) return
  if (await run(() => deletePlan(props.plan.id))) emit('deleted')
}
</script>

<template>
  <AppSheet title="Edit plan" @close="emit('close')">
    <form class="stack" @submit.prevent="save">
      <label>Name <input v-model="name" class="field" required autocomplete="off" @input="error = ''" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button>Save</button>
        <button type="button" class="secondary" @click="remove">Delete</button>
      </div>
    </form>
  </AppSheet>
</template>
