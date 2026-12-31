<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{ file: [file: File]; text: [text: string] }>()
const text = ref('')

function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Otherwise choosing the same file again would do nothing.
  input.value = ''
  if (file) emit('file', file)
}
</script>

<template>
  <p>Open a list that someone sent you, or a backup of your own.</p>
  <!-- No `accept`: iOS would grey out files whose type it doesn't recognise. -->
  <label class="btn primary">
    Choose file
    <input type="file" @change="chooseFile" />
  </label>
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
