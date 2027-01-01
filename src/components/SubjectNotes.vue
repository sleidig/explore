<script setup lang="ts">
import { computed, nextTick, reactive, useTemplateRef, watch } from 'vue'
import { NEW_TOPIC, useNoteForms } from '@/composables/useNoteForms'
import { isLongText, notesByTopic, type NoteEntry, type TopicNotes } from '@/notes'
import type { Subject } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import NoteCard from './NoteCard.vue'
import NoteConflict from './NoteConflict.vue'
import NoteForm from './NoteForm.vue'

/** How many notes of a topic are shown at first, if there should be less. */
const MAX_SHORT = 2

/** Needs a `key` per list, pack and subject. */
const props = defineProps<{
  spaceId: string
  pack: Pack
  subject: Subject
  /** For the topics. */
  heading: 'h2' | 'h3' | 'h4'
  /** Shows less, next to other subjects: what is missing can be unfolded, or is on the page. */
  short?: boolean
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

/** Topics that are shown in full. */
const inFull = reactive(new Set<string>())
const isShort = (key: string) => !!props.short && !inFull.has(key)

/** The latest ones, and those that are being edited. */
const shownNotes = ({ key, notes }: TopicNotes) =>
  isShort(key) ? notes.filter(([id], i) => i < MAX_SHORT || forms.has(editKey(id))) : notes

const hasMore = ({ notes }: TopicNotes) =>
  !!props.short && (notes.length > MAX_SHORT || notes.some(([, { text }]) => isLongText(text)))

async function toggleFull(key: string, event: Event) {
  if (!inFull.delete(key)) inFull.add(key)
  await nextTick()
  // After hiding much above it, it may be out of view.
  ;(event.target as HTMLElement).scrollIntoView({ block: 'nearest' })
}

/** For screen readers, where several subjects have the same topics. */
const labelOf = (topic: string) => (props.short ? `${topic}, ${props.subject.name}` : topic)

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
  <div ref="root" :class="{ short }">
    <section v-for="section in sections" :key="section.key" :aria-label="labelOf(section.name)">
      <div class="top">
        <component :is="heading" class="name">{{ section.name }}</component>
        <button
          v-if="!forms.has(addKey(section.key))"
          type="button"
          class="btn"
          :aria-label="`Add note: ${labelOf(section.name)}`"
          :disabled="!canEdit"
          :data-focus="`add ${section.key}`"
          @click="open(addKey(section.key), { topic: section.topic, text: '' })"
        >
          Add note
        </button>
      </div>
      <p v-if="section.hint && !short" class="muted">{{ section.hint }}</p>
      <NoteForm
        v-if="forms.has(addKey(section.key))"
        v-bind="bindForm(addKey(section.key), `add ${section.key}`, () => add(addKey(section.key)))"
        class="card"
        label="New note"
      />
      <ul v-if="section.notes.length">
        <li
          v-for="[id, note] in shownNotes(section)"
          :key="id"
          tabindex="-1"
          :data-focus="`note ${id}`"
        >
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
            :cut="isShort(section.key) && isLongText(note.text)"
            @edit="open(editKey(id), { topic: note.topic, text: note.text, base: note })"
            @delete="remove(id, section.key)"
          />
        </li>
      </ul>
      <button
        v-if="hasMore(section)"
        type="button"
        class="quiet"
        :aria-expanded="inFull.has(section.key)"
        @click="toggleFull(section.key, $event)"
      >
        {{
          inFull.has(section.key)
            ? 'Show less'
            : section.notes.length > MAX_SHORT
              ? `Show all ${section.notes.length} notes`
              : 'Show more'
        }}
      </button>
    </section>

    <NoteForm
      v-if="forms.has(NEW_TOPIC)"
      v-bind="bindForm(NEW_TOPIC, `add ${NEW_TOPIC}`, () => add(NEW_TOPIC))"
      class="card new-topic"
      label="First note"
      asks-topic
    />
    <div class="bottom">
      <button
        v-if="!forms.has(NEW_TOPIC)"
        type="button"
        :class="short ? 'quiet' : 'btn'"
        :aria-label="short ? `Add topic: ${subject.name}` : undefined"
        :disabled="!canEdit"
        :data-focus="`add ${NEW_TOPIC}`"
        @click="open(NEW_TOPIC, { topic: '', text: '' })"
      >
        Add topic
      </button>
      <slot />
    </div>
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
.new-topic,
.bottom {
  margin-top: 24px;
}
.short section {
  margin-top: 4px;
}
.short section:has(ul, form) {
  margin-bottom: 12px;
}
.short .top {
  min-height: 44px;
}
.short .name {
  font-size: 19px;
}
.short li,
.short .card {
  margin-top: 4px;
  padding: 8px 12px 0;
}
.short li + li {
  margin-top: 8px;
}
.short .card,
.short li:has(form) {
  padding-bottom: 12px;
}
.short .bottom {
  display: flex;
  flex-wrap: wrap;
  gap: 0 20px;
  margin-top: 4px;
}
</style>
