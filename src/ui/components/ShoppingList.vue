<script setup lang="ts">
import { computed, reactive } from 'vue'
import type { ListedItem, ListedTyped } from '../../data/shopping'
import { SECTIONS } from '../../domain/sections'
import { isInCart } from '../cart'
import { idOf, isTicked } from '../shoppingItems'
import ShoppingCart from './ShoppingCart.vue'
import ShoppingItems from './ShoppingItems.vue'

/** One list by store section, with how far it is, and then what is in the cart. The slot `tools` is beside the progress. */
const props = defineProps<{ title?: string; items: (ListedItem | ListedTyped)[]; week?: string }>()

const STAPLES = 'Staples to check at home'
const TITLES = new Map(SECTIONS.map(({ id, title }) => [id, title]))
/** Items with their details open, and where they were then. They only move once those close, not under people's hands. */
const opened = reactive(new Map<string, string>())
/** Someone who adds a staple by hand wants to buy it, so it stays in its section. */
const placeOf = (item: ListedItem | ListedTyped) => opened.get(idOf(item)) ?? ('week' in item && item.isStaple ? STAPLES : TITLES.get(item.section)!)

const inCart = computed(() => props.items.filter((item) => isInCart(idOf(item), isTicked(item))))
const open = computed(() => props.items.filter((item) => !inCart.value.includes(item)))
const groups = computed(() =>
  [...TITLES.values(), STAPLES]
    .map((title) => ({ title, items: open.value.filter((item) => placeOf(item) === title) }))
    .filter(({ items }) => items.length),
)
const done = computed(() => props.items.filter(isTicked).length)

function setOpen(id: string, isOpen: boolean, title: string) {
  if (isOpen) opened.set(id, title)
  else opened.delete(id)
}
</script>

<template>
  <section>
    <h2 v-if="title">{{ title }}</h2>
    <div class="progress">
      <template v-if="items.length">
        <progress :value="done" :max="items.length" aria-hidden="true" />
        <small><span class="spoken">In the cart: </span>{{ done }} / {{ items.length }}</small>
      </template>
      <slot name="tools" />
    </div>
    <template v-for="group in groups" :key="group.title">
      <h3 class="group">{{ group.title }}</h3>
      <ShoppingItems :items="group.items" @open="(id, isOpen) => setOpen(id, isOpen, group.title)" />
    </template>
    <ShoppingCart v-if="inCart.length" :items="inCart" :week="week" />
    <slot />
  </section>
</template>

<style scoped>
section { margin-bottom: 1.5rem; }
h2 { margin: 0; }
.progress + .group { margin-top: 0.75rem; }
section + section h2 { margin-top: 2rem; }
.progress { display: flex; align-items: center; justify-content: flex-end; gap: 0.75rem; min-height: 2.75rem; }
.progress small { font-variant-numeric: tabular-nums; }
.progress > :deep(.icon-button) { margin: 0 -0.125rem 0 -0.5rem; }
progress { flex: 1; min-width: 0; height: 0.25rem; border: 0; border-radius: 0.125rem; overflow: hidden; background: var(--line); appearance: none; }
progress::-webkit-progress-bar { background: var(--line); }
progress::-webkit-progress-value { background: var(--accent); }
progress::-moz-progress-bar { background: var(--accent); }
</style>
