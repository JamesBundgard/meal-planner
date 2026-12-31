<script setup lang="ts">
import { ref } from 'vue'
import { clearChecked, type ListedItem, type ListedTyped } from '../../data/shopping'
import { act } from '../useAction'
import FoldButton from './FoldButton.vue'
import IconButton from './IconButton.vue'
import ShoppingItems from './ShoppingItems.vue'

/** The ticked items of one list, folded away. `week` is missing for a list of typed items only. */
const props = defineProps<{ items: (ListedItem | ListedTyped)[]; week?: string }>()
const open = ref(false)

const clear = () => act(() => clearChecked({ week: props.week, typedIds: props.items.flatMap((item) => ('text' in item ? item.id : [])) }))
</script>

<template>
  <div class="cart">
    <FoldButton v-model="open" :count="items.length">In the cart</FoldButton>
    <IconButton v-if="open" icon="remove" label="Take everything in the cart off the list" @click="clear" />
  </div>
  <ShoppingItems v-if="open" :items="items" />
</template>

<style scoped>
.cart { display: flex; align-items: center; margin-top: 1rem; color: var(--muted); }
</style>
