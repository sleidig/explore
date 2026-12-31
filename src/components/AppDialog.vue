<script setup lang="ts">
import { onBeforeUnmount, onMounted, useId, useTemplateRef } from 'vue'

// Show with v-if: it opens when it is created. Listen to `close` to remove it.
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()

const id = useId()
const dialog = useTemplateRef('dialog')
onMounted(() => dialog.value?.showModal())
// Closing, not just removing it, gives the focus back to the button that opened it.
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="id" @close="emit('close')">
    <!-- Focused first, so that the on-screen keyboard only opens on demand. -->
    <h2 :id="id" tabindex="-1" autofocus>{{ title }}</h2>
    <slot />
  </dialog>
</template>

<style scoped>
dialog {
  width: min(480px, 100% - 24px);
  /* Shrinks with the on-screen keyboard. */
  max-height: calc(100dvh - 24px);
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg);
  color: var(--ink);
  overflow-wrap: anywhere;
}
dialog::backdrop {
  background: rgb(0 0 0 / 55%);
}
h2 {
  margin: 0 0 12px;
  outline: none;
  font: 700 26px/1.1 var(--condensed);
}
</style>
