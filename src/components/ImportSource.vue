<script setup lang="ts">
import { ref } from 'vue'
import QrScanner from './QrScanner.vue'

const emit = defineEmits<{ file: [file: File]; text: [text: string] }>()
const text = ref('')
const isScanning = ref(false)

function useCode(link: string) {
  isScanning.value = false
  emit('text', link)
}

function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Otherwise choosing the same file again would do nothing.
  input.value = ''
  if (file) emit('file', file)
}
</script>

<template>
  <p>Join someone’s list, or open one that you got or saved as a file.</p>
  <QrScanner v-if="isScanning" @scan="useCode" @close="isScanning = false" />
  <div class="buttons">
    <button v-if="!isScanning" type="button" class="btn primary" @click="isScanning = true">
      Scan code
    </button>
    <!-- No `accept`: iOS would grey out files whose type it doesn't recognise. -->
    <label class="btn">
      Choose file
      <input type="file" @change="chooseFile" />
    </label>
  </div>
  <form @submit.prevent="emit('text', text)">
    <label class="field">
      Or paste a link
      <textarea
        v-model="text"
        rows="3"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
    </label>
    <button type="submit" class="btn">Open link</button>
  </form>
</template>

<style scoped>
label.btn {
  position: relative;
}
label.btn:focus-within {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}
/* Hidden, but still reachable by keyboard and screen readers. */
input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
</style>
