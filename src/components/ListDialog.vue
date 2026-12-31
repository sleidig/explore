<script setup lang="ts">
import { ref } from 'vue'
import { packs } from '@/packs'
import type { ListSettings } from '@/stores/spaces'
import { MAX_LIST_NAME } from '@/sync/space'
import AppDialog from './AppDialog.vue'

const props = defineProps<{
  title: string
  initial: ListSettings
  /** Returns a rejected promise if saving failed. */
  save: (settings: ListSettings) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()

const name = ref(props.initial.name)
const packIds = ref([...props.initial.packIds])
const error = ref('')

async function submit() {
  error.value = ''
  if (!name.value.trim()) error.value = 'Please enter a name.'
  else if (!packIds.value.length) error.value = 'Please choose at least one part.'
  if (error.value) return
  try {
    await props.save({ name: name.value, packIds: packIds.value })
  } catch (cause) {
    console.error('Could not save the list', cause)
    error.value = 'This could not be saved. Please reopen the app and try again.'
  }
}
</script>

<template>
  <AppDialog :title="title" @close="emit('close')">
    <form @submit.prevent="submit">
      <label class="field">
        Name
        <input v-model="name" :maxlength="MAX_LIST_NAME" autocomplete="off" />
      </label>
      <fieldset>
        <legend>What to explore</legend>
        <label v-for="pack in packs" :key="pack.id">
          <input v-model="packIds" type="checkbox" :value="pack.id" />
          {{ pack.title }}
        </label>
      </fieldset>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="buttons">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
      </div>
    </form>
    <slot />
  </AppDialog>
</template>

<style scoped>
fieldset {
  margin: 0;
  padding: 0;
  border: 0;
}
fieldset label {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
}
fieldset input {
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  accent-color: #2a8a3e;
}
</style>
