<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { hold } from '../cart'
import AppIcon from './AppIcon.vue'

/** `id` tells it apart from the rows of all lists. `toggle` says whether the change was stored. */
const props = defineProps<{ id: string; title: string; amount?: string; atHome?: boolean; byHand?: boolean; checked: boolean; toggle: () => Promise<boolean> }>()
/** Whether its details show. */
const emit = defineEmits<{ open: [isOpen: boolean] }>()

const open = ref(false)
const detailsId = useId()
watch(open, (isOpen) => emit('open', isOpen))
onBeforeUnmount(() => open.value && emit('open', false))

/** The browser has changed the box already. Without a change in the data, it has to go back. */
async function change(event: Event) {
  hold(props.id, props.checked)
  if (!(await props.toggle())) (event.target as HTMLInputElement).checked = props.checked
}
</script>

<template>
  <li>
    <div class="item">
      <button type="button" class="opener" :class="{ checked }" :aria-expanded="open" :aria-controls="open ? detailsId : undefined" @click="open = !open">
        <AppIcon name="next" />
        <span class="name">{{ title }}</span>
        <span v-if="atHome" class="at-home" title="You have this at home"><AppIcon name="home" /><span class="spoken">You have this at home</span></span>
        <span v-if="byHand" class="by-hand" title="Added by hand"><AppIcon name="byHand" /><span class="spoken">added by hand</span></span>
        <span v-if="amount" class="amount">{{ amount }}</span>
      </button>
      <!-- Only this ticks the item. The label makes the place to press larger than the box. -->
      <label><input type="checkbox" :aria-label="title" :checked="checked" @change="change" /></label>
    </div>
    <div v-if="open" :id="detailsId" class="details"><slot /></div>
  </li>
</template>
