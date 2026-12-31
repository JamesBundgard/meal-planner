<script setup lang="ts">
import { ref } from 'vue'
import { clearChecked, type ListedItem, type ListedTyped } from '../../data/shopping'
import { act } from '../useAction'
import AppIcon from './AppIcon.vue'
import IconButton from './IconButton.vue'
import ShoppingItems from './ShoppingItems.vue'

/** The ticked items of one list, folded away. `week` is missing for a list of typed items only. */
const props = defineProps<{ items: (ListedItem | ListedTyped)[]; week?: string }>()
const open = ref(false)

const clear = () => act(() => clearChecked({ week: props.week, typedIds: props.items.flatMap((item) => ('text' in item ? item.id : [])) }))
</script>

<template>
  <div class="cart">
    <button type="button" class="fold" :aria-expanded="open" @click="open = !open"><AppIcon name="next" />In the cart <small>{{ items.length }}</small></button>
    <IconButton v-if="open" icon="remove" label="Take everything in the cart off the list" @click="clear" />
  </div>
  <ShoppingItems v-if="open" :items="items" />
</template>

<style scoped>
.cart { display: flex; align-items: center; margin-top: 1rem; }
.fold { flex: 1; display: flex; align-items: center; gap: 0.5rem; min-height: 2.75rem; padding: 0 0.75rem; border: 0; background: none; color: var(--muted); }
.fold .icon { width: 1.25rem; color: var(--accent); }
[aria-expanded='true'] .icon { transform: rotate(90deg); }
</style>
