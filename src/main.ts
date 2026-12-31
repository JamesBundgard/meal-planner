import { createApp } from 'vue'
import { createWebHashHistory } from 'vue-router'
import App from './ui/App.vue'
import UpdatePrompt from './ui/components/UpdatePrompt.vue'
import { createAppRouter } from './ui/router'
import './ui/style.css'

// Hash URLs, because GitHub Pages cannot rewrite deep links to index.html.
createApp(App, { status: UpdatePrompt }).use(createAppRouter(createWebHashHistory())).mount('#app')

// Ask the browser not to evict the local database. Safari weighs whether the app was opened from the home screen.
navigator.storage?.persist?.().catch(() => {})
