<script setup lang="ts">
import { computed } from 'vue'
import type { ListedItem, ListedTyped } from '../../data/shopping'
import { keyText } from '../../domain/itemKey'
import { SECTIONS } from '../../domain/sections'
import { isInCart } from '../cart'
import ShoppingCart from './ShoppingCart.vue'
import ShoppingItems from './ShoppingItems.vue'

/** One list by store section, with how far it is, and then what is in the cart. */
const props = defineProps<{ title?: string; items: (ListedItem | ListedTyped)[]; week?: string }>()

const isStaple = (item: ListedItem | ListedTyped) => 'isStaple' in item && item.isStaple
const isTicked = (item: ListedItem | ListedTyped) => ('text' in item ? item.checked : item.isChecked)
const idOf = (item: ListedItem | ListedTyped) => ('text' in item ? item.id : `${item.week} ${keyText(item.key)}`)

const inCart = computed(() => props.items.filter((item) => isInCart(idOf(item), isTicked(item))))
const open = computed(() => props.items.filter((item) => !inCart.value.includes(item)))
const groups = computed(() =>
  [
    ...SECTIONS.map(({ id, title }) => ({ title, items: open.value.filter((item) => !isStaple(item) && item.section === id) })),
    { title: 'Staples to check at home', items: open.value.filter(isStaple) },
  ].filter(({ items }) => items.length),
)
const done = computed(() => props.items.filter(isTicked).length)
</script>

<template>
  <section>
    <header>
      <h2 v-if="title">{{ title }}</h2>
      <small v-if="items.length"><span class="spoken">In the cart: </span>{{ done }} / {{ items.length }}</small>
    </header>
    <progress v-if="items.length" :value="done" :max="items.length" aria-hidden="true" />
    <template v-for="group in groups" :key="group.title">
      <h3 class="group">{{ group.title }}</h3>
      <ShoppingItems :items="group.items" />
    </template>
    <ShoppingCart v-if="inCart.length" :items="inCart" :week="week" />
    <slot />
  </section>
</template>

<style scoped>
section { margin-bottom: 1.5rem; }
header { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-top: 1rem; }
h2 { margin: 0; }
header small { margin-left: auto; font-variant-numeric: tabular-nums; }
progress { display: block; width: 100%; height: 0.25rem; margin-top: 0.375rem; border: 0; border-radius: 0.125rem; overflow: hidden; background: var(--line); appearance: none; }
progress::-webkit-progress-bar { background: var(--line); }
progress::-webkit-progress-value { background: var(--accent); }
progress::-moz-progress-bar { background: var(--accent); }
</style>
