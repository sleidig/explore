<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import { NEW_TOPIC, useNoteForms } from '@/composables/useNoteForms'
import { notesByTopic, type NoteEntry } from '@/notes'
import type { Subject } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import NoteCard from './NoteCard.vue'
import NoteConflict from './NoteConflict.vue'
import NoteForm from './NoteForm.vue'

/** Needs a `key` per list, pack and subject. */
const props = defineProps<{
  spaceId: string
  pack: Pack
  subject: Subject
  /** For the topics. */
  heading: 'h2' | 'h3' | 'h4'
}>()
const store = useProgressStore()
const { forms, justOpened, open, update, close, addKey, editKey, topics, edited } = useNoteForms(
  props.spaceId,
  props.pack.id,
  props.subject.id,
)
const canEdit = computed(() => store.status === 'ready')

const sections = computed(() => {
  // A note that someone else deletes keeps its place while it is edited here.
  const gone = edited.value.filter(([id]) => !store.notes.has(id))
  const notes: NoteEntry[] = [...store.notesAbout(props.pack.id, props.subject.id), ...gone]
  return notesByTopic(props.pack.topics ?? [], notes, topics.value)
})

function add(key: string) {
  const { topic, text } = forms.get(key)!
  const id = store.addNote({ pack: props.pack.id, subject: props.subject.id, topic, text })
  if (!id) return false
  close(key)
  void focusOn(`note ${id}`)
  return true
}

function saveEdit(id: string) {
  const key = editKey(id)
  const { text, base } = forms.get(key)!
  const isUnchanged = text.trim() === store.notes.get(id)?.text
  if (!isUnchanged && (!base || !store.editNote(id, base, text))) return false
  close(key)
  void focusOn(`note ${id}`)
  return true
}

function remove(id: string, topic: string) {
  store.deleteNote(id)
  void focusOn(`add ${topic}`)
}

/** What all forms have in common. After cancelling, the focus goes back to what opened them. */
function bindForm(key: string, returnTo: string, save: () => boolean) {
  const { topic, text } = forms.get(key)!
  return {
    topic,
    text,
    takesFocus: justOpened.value === key,
    save,
    'onUpdate:topic': (topic: string) => update(key, { topic }),
    'onUpdate:text': (text: string) => update(key, { text }),
    onCancel: () => {
      close(key)
      void focusOn(returnTo)
    },
  }
}

const root = useTemplateRef('root')

/** What was tapped is gone then. An own topic may be gone as well. */
async function focusOn(name: string) {
  await nextTick()
  const target = findElement(name) ?? elements().at(-1)
  target?.focus()
}

const elements = () => [...(root.value?.querySelectorAll<HTMLElement>('[data-focus]') ?? [])]
const findElement = (name: string) => elements().find(({ dataset }) => dataset.focus === name)

// What others write in view needs no message.
watch(
  () => store.incoming,
  (incoming) => {
    if (document.visibilityState !== 'visible') return
    const inView = [...incoming.keys()].filter((key) => {
      const element = key.startsWith('notes/') && findElement(key.replace('notes/', 'note '))
      if (!element) return false
      const { top, bottom } = element.getBoundingClientRect()
      return top < window.innerHeight && bottom > 0
    })
    if (inView.length) store.forgetIncoming(inView)
  },
  { flush: 'post' },
)
</script>

<template>
  <div ref="root">
    <section v-for="{ key, topic, name, hint, notes } in sections" :key="key" :aria-label="name">
      <div class="top">
        <component :is="heading" class="name">{{ name }}</component>
        <button
          v-if="!forms.has(addKey(key))"
          type="button"
          class="btn"
          :aria-label="`Add note: ${name}`"
          :disabled="!canEdit"
          :data-focus="`add ${key}`"
          @click="open(addKey(key), { topic, text: '' })"
        >
          Add note
        </button>
      </div>
      <p v-if="hint" class="muted">{{ hint }}</p>
      <NoteForm
        v-if="forms.has(addKey(key))"
        v-bind="bindForm(addKey(key), `add ${key}`, () => add(addKey(key)))"
        class="card"
        label="New note"
      />
      <ul v-if="notes.length">
        <li v-for="[id, note] in notes" :key="id" tabindex="-1" :data-focus="`note ${id}`">
          <NoteForm
            v-if="forms.has(editKey(id))"
            v-bind="bindForm(editKey(id), `note ${id}`, () => saveEdit(id))"
            label="Edit note"
          >
            <NoteConflict
              v-if="canEdit"
              :before="forms.get(editKey(id))!.base"
              :now="store.notes.get(id)"
            />
          </NoteForm>
          <NoteCard
            v-else
            :note="note"
            :disabled="!canEdit"
            @edit="open(editKey(id), { topic: note.topic, text: note.text, base: note })"
            @delete="remove(id, key)"
          />
        </li>
      </ul>
    </section>

    <NoteForm
      v-if="forms.has(NEW_TOPIC)"
      v-bind="bindForm(NEW_TOPIC, `add ${NEW_TOPIC}`, () => add(NEW_TOPIC))"
      class="card new-topic"
      label="First note"
      asks-topic
    />
    <button
      v-else
      type="button"
      class="btn new-topic"
      :disabled="!canEdit"
      :data-focus="`add ${NEW_TOPIC}`"
      @click="open(NEW_TOPIC, { topic: '', text: '' })"
    >
      Add topic
    </button>
  </div>
</template>

<style scoped>
section {
  margin-top: 24px;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.name {
  margin: 0;
  overflow-wrap: anywhere;
  font: 700 26px/1.1 var(--condensed);
}
h3.name,
h4.name {
  font-size: 21px;
}
.top .btn {
  flex: none;
}
.muted {
  margin: 0;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li,
.card {
  margin-top: 12px;
  padding: 12px 14px 4px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  scroll-margin-block: 16px 120px;
}
.card,
li:has(form) {
  padding-bottom: 14px;
}
.card :deep(textarea),
.card :deep(input),
li :deep(textarea) {
  background: var(--bg);
}
.new-topic {
  margin-top: 24px;
}
</style>
