<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { plural } from '@/format'
import { MAX_NOTE, MAX_TOPIC } from '@/sync/space'

const props = defineProps<{
  label: string
  /** Also asks for the name of an own topic. */
  asksTopic?: boolean
  /** Only right after a tap: otherwise the on-screen keyboard would open by itself. */
  takesFocus: boolean
  /** Returns false if saving failed. */
  save: () => boolean
}>()
const emit = defineEmits<{ cancel: [] }>()
const text = defineModel<string>('text', { required: true })
const topic = defineModel<string>('topic', { default: '' })

const error = ref('')
const excess = computed(() => Array.from(text.value.trim()).length - MAX_NOTE)

const first = useTemplateRef<HTMLElement>(props.asksTopic ? 'topicField' : 'textField')
onMounted(() => {
  if (props.takesFocus) first.value?.focus()
})

function submit() {
  error.value = ''
  if (props.asksTopic && !topic.value.trim()) error.value = 'Please enter a name for the topic.'
  else if (!text.value.trim()) error.value = 'Please write something.'
  else if (excess.value > 0) error.value = 'Please shorten the text, or make two notes of it.'
  else if (!props.save()) {
    error.value = 'This could not be saved. Your text stays here. Please reopen the app.'
  }
}

const valueOf = (event: Event) => (event.target as HTMLInputElement | HTMLTextAreaElement).value
</script>

<template>
  <form @submit.prevent="submit">
    <!-- Not v-model: it waits for the end of a composition, which on Android is every word. -->
    <label v-if="asksTopic" class="field">
      Topic
      <input
        ref="topicField"
        :value="topic"
        :maxlength="MAX_TOPIC"
        autocomplete="off"
        @input="topic = valueOf($event)"
      />
    </label>
    <label class="field">
      {{ label }}
      <textarea ref="textField" rows="5" :value="text" @input="text = valueOf($event)"></textarea>
    </label>
    <slot />
    <p v-if="excess > 0" class="muted">{{ plural(excess, 'character') }} too long</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="buttons">
      <button type="submit" class="btn primary">Save</button>
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>

<style scoped>
.field {
  margin-block: 0 8px;
}
textarea {
  /* Grows with the text, where browsers support it. */
  field-sizing: content;
  min-height: 140px;
  max-height: 60svh;
  resize: vertical;
}
p {
  margin-block: 8px;
}
.buttons {
  margin-block: 8px 0;
}
</style>
