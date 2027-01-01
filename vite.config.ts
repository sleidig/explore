import { execSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

function commit(): string {
  try {
    return (process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString()).trim().slice(0, 7)
  } catch {
    return 'unknown'
  }
}

export default defineConfig({
  // Relative paths: the same build works at github.io/explore/ and at the root of a custom domain.
  base: './',
  define: {
    __APP_COMMIT__: JSON.stringify(commit()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  // The worker of the map is a module.
  worker: { format: 'es' },
  plugins: [
    vue(),
    VitePWA({
      // Never reload mid-use: the app asks first (see UpdateToast.vue).
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Explore',
        short_name: 'Explore',
        description: 'Tick off the places you have explored',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#0d3b70',
        background_color: '#0d3b70',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The browser tests of the map use own, small packs.
      '@packs': fileURLToPath(new URL(process.env.EXPLORE_PACKS ?? './packs', import.meta.url)),
    },
  },
})
