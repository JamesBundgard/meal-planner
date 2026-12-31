<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, registration) {
    // An installed app often comes back without loading again, and then the browser does not look for a new version.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {})
    })
  },
})
/** An update loads the app again, and that would lose a recipe that is being typed. */
const route = useRoute()
const isTyping = computed(() => /^\/recipes\/(new|.+\/edit)$/.test(route.path))
</script>

<template>
  <div v-if="needRefresh && !isTyping" class="toast" role="status">
    A new version is ready.
    <button @click="updateServiceWorker()">Update</button>
  </div>
</template>
