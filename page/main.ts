import './start'
import { createApp } from 'vue'
import { createAppRouter } from '../src/router'
import '../src/style.css'
import { createPageHistory } from './history'
import PageApp from './PageApp.vue'

createApp(PageApp).use(createAppRouter(createPageHistory())).mount('#app')
