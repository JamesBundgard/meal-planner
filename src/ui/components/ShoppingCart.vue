<script setup lang="ts">
import { ref } from 'vue'
import { moveToHome } from '../../data/home'
import { type ListedItem, type ListedTyped } from '../../data/shopping'
import { sayWithUndo } from '../message'
import { act } from '../useAction'
import { count } from '../words'
import FoldButton from './FoldButton.vue'
import IconButton from './IconButton.vue'
import ShoppingItems from './ShoppingItems.vue'

/** The ticked items of one list, folded away. `week` is missing for a list of typed items only. */
const props = defineProps<{ items: (ListedItem | ListedTyped)[]; week?: string }>()
const open = ref(false)

const move = () => act(async () => {
  const moved = await moveToHome({ week: props.week, typedIds: props.items.flatMap((item) => ('text' in item ? item.id : [])) })
  sayWithUndo(`Moved ${count(moved.count, 'item')} to Home`, moved.undo)
})
</script>

<template>
  <div class="cart">
    <FoldButton v-model="open" :count="items.length">In the cart</FoldButton>
    <IconButton v-if="open" icon="home" label="Move everything in the cart to Home" @click="move" />
  </div>
  <ShoppingItems v-if="open" :items="items" />
</template>

<style scoped>
.cart { display: flex; align-items: center; margin-top: 1rem; color: var(--muted); }
</style>
