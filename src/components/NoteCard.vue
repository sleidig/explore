<script setup lang="ts">
import { computed } from 'vue'
import { noteText } from '@/statusText'
import type { Note } from '@/sync/space'
import LinkedText from './LinkedText.vue'

const props = defineProps<{ note: Note; disabled: boolean }>()
const emit = defineEmits<{ edit: []; delete: [] }>()
const about = computed(() => noteText(props.note))
</script>

<template>
  <p class="text" dir="auto"><LinkedText :text="note.text" /></p>
  <div class="bottom">
    <small>{{ about }}</small>
    <button
      type="button"
      :disabled="disabled"
      :aria-label="`Edit note, ${about}`"
      @click="emit('edit')"
    >
      Edit
    </button>
    <button
      type="button"
      :disabled="disabled"
      :aria-label="`Delete note, ${about}`"
      @click="emit('delete')"
    >
      Delete
    </button>
  </div>
</template>

<style scoped>
.text {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.bottom {
  display: flex;
  align-items: center;
  gap: 4px;
}
small {
  flex: 1 1 auto;
  overflow-wrap: anywhere;
}
small,
button {
  color: var(--muted);
  font-size: 13px;
}
button {
  flex: none;
  min-width: 44px;
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  background: none;
  text-decoration: underline;
  cursor: pointer;
}
</style>
