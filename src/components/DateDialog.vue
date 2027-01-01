<script setup lang="ts">
import { computed, ref } from 'vue'
import { canBeExplored, FIRST_DAY } from '@/changes'
import { today } from '@/format'
import type { Subject } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import AppDialog from './AppDialog.vue'

/** For places that were explored long ago, or ticked on the wrong day. */
const props = defineProps<{ packId: string; item: Subject }>()
const emit = defineEmits<{ close: [] }>()
const store = useProgressStore()

const entry = computed(() => store.entry(props.packId, props.item.id))
const initial = entry.value && canBeExplored(entry.value.date) ? entry.value.date : ''
const date = ref(initial)
const error = ref('')

function submit() {
  error.value = ''
  if (!date.value) error.value = 'Please enter a date.'
  else if (!canBeExplored(date.value)) error.value = 'Please choose a day between 1900 and today.'
  if (error.value) return
  // Someone else may have changed it meanwhile. That stays, unless another day was chosen here.
  if (date.value !== initial) store.setDate(props.packId, props.item.id, date.value)
  emit('close')
}
</script>

<template>
  <AppDialog :title="`When did you explore ${item.name}?`" @close="emit('close')">
    <!-- The browser would word its own errors, in another language. -->
    <form v-if="entry?.done" novalidate @submit.prevent="submit">
      <label class="field">
        Date
        <input v-model="date" type="date" :min="FIRST_DAY" :max="today()" />
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="buttons">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
      </div>
    </form>
    <template v-else>
      <p role="status">This place was unticked meanwhile, so it has no date any more.</p>
      <div class="buttons">
        <button type="button" class="btn" @click="emit('close')">Close</button>
      </div>
    </template>
  </AppDialog>
</template>
