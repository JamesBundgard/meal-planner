<script setup lang="ts">
import { ref, useId } from 'vue'

/** `toggle` says whether the change was stored. */
const props = defineProps<{ title: string; amount?: string; checked: boolean; toggle: () => Promise<boolean> }>()

const open = ref(false)
const id = useId()

/** The browser has changed the box already. Without a change in the data, it has to go back. */
async function change(event: Event) {
  if (!(await props.toggle())) (event.target as HTMLInputElement).checked = props.checked
}
</script>

<template>
  <li>
    <div class="item">
      <button
        type="button" class="secondary open" :aria-label="`Details for ${title}`"
        :aria-expanded="open" :aria-controls="open ? id : undefined" @click="open = !open"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
      </button>
      <label :class="{ checked }">
        <span class="name">{{ title }}</span>
        <span v-if="amount" class="amount">{{ amount }}</span>
        <input type="checkbox" :checked="checked" @change="change" />
      </label>
    </div>
    <div v-if="open" :id="id" class="details"><slot /></div>
  </li>
</template>
