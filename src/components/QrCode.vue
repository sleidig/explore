<script setup lang="ts">
import { shallowRef, watchEffect } from 'vue'

const props = defineProps<{ text: string; label: string }>()

/** Light border around the code, in modules. Scanners need it, above all in dark mode. */
const BORDER = 4
const code = shallowRef<{ size: number; path: string } | null>(null)

watchEffect(async () => {
  const { text } = props
  const { encodeQR } = await import('qr')
  const rows = encodeQR(text, 'raw', { border: BORDER })
  if (text !== props.text) return
  const path = rows.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
  code.value = { size: rows.length, path: path.join('') }
})
</script>

<template>
  <svg
    role="img"
    :aria-label="label"
    :viewBox="code ? `0 0 ${code.size} ${code.size}` : undefined"
    shape-rendering="crispEdges"
  >
    <path v-if="code" :d="code.path" />
  </svg>
</template>

<style scoped>
svg {
  display: block;
  width: min(280px, 100%);
  aspect-ratio: 1;
  margin: 16px auto;
  border-radius: 8px;
  /* Not in the colours of the theme: many scanners can't read light codes on a dark ground. */
  background: #fff;
  fill: #000;
}
</style>
