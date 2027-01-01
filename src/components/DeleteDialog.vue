<script setup lang="ts">
import { plural } from '@/format'
import AppDialog from './AppDialog.vue'

defineProps<{ name: string; done: number; notes: number }>()
const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <AppDialog title="Delete this list?" @close="emit('close')">
    <p>
      This deletes “{{ name }}” with {{ plural(done, 'explored place')
      }}{{ notes ? ` and ${plural(notes, 'note')}` : '' }} from this device. You can only get it
      back from someone who has the list, or from a file or link you have shared.
    </p>
    <p class="muted">Others who have the list keep it.</p>
    <div class="buttons">
      <button type="button" class="btn danger" @click="emit('confirm')">
        Delete from this device
      </button>
      <button type="button" class="btn" @click="emit('close')">Cancel</button>
    </div>
  </AppDialog>
</template>
