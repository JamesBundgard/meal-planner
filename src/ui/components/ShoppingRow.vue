<script setup lang="ts">
import { ref, useId } from 'vue'
import { hold } from '../cart'
import AppIcon from './AppIcon.vue'

/** `id` tells it apart from the rows of all lists. `toggle` says whether the change was stored. */
const props = defineProps<{ id: string; title: string; amount?: string; checked: boolean; toggle: () => Promise<boolean> }>()

const open = ref(false)
const detailsId = useId()

/** The browser has changed the box already. Without a change in the data, it has to go back. */
async function change(event: Event) {
  hold(props.id, props.checked)
  if (!(await props.toggle())) (event.target as HTMLInputElement).checked = props.checked
}
</script>

<template>
  <li>
    <div class="item">
      <button
        type="button" class="icon-button open" :aria-label="`Details for ${title}`"
        :aria-expanded="open" :aria-controls="open ? detailsId : undefined" @click="open = !open"
      >
        <AppIcon name="next" />
      </button>
      <label :class="{ checked }">
        <span class="name">{{ title }}</span>
        <span v-if="amount" class="amount">{{ amount }}</span>
        <input type="checkbox" :checked="checked" @change="change" />
      </label>
    </div>
    <div v-if="open" :id="detailsId" class="details"><slot /></div>
  </li>
</template>
