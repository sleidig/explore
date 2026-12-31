import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

createApp(App).use(createPinia()).use(router).mount('#app')

// Ask the browser not to evict our data when space runs low.
navigator.storage?.persist?.().catch(() => {})
