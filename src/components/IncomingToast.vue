<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDocumentVisibility } from '@/composables/useDocumentVisibility'
import { incomingChanges, incomingText } from '@/incoming'
import { hasPages, placeOf } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import AppToast from './AppToast.vue'

const SHOW_MS = 8000
/** So that a late tap on "Undo" doesn't hit this message instead. */
const AFTER_UNDO_MS = 1000

const store = useProgressStore()
const route = useRoute()
const router = useRouter()
const visibility = useDocumentVisibility()

// While undo is offered, messages wait and add up: they would take its place or move it.
const isFree = ref(true)
watch(
  () => store.lastChange,
  (change, _previous, onCleanup) => {
    if (change) {
      isFree.value = false
      return
    }
    const timer = setTimeout(() => (isFree.value = true), AFTER_UNDO_MS)
    onCleanup(() => clearTimeout(timer))
  },
)

const changes = computed(() =>
  isFree.value ? incomingChanges(store.incoming, store.enabledPacks, store.shared) : [],
)
const text = computed(() => incomingText(changes.value))

/** Where to go if all changes are about the same item or region. */
const page = computed(() => {
  const [first, ...others] = changes.value
  if (!first || !hasPages(first.pack)) return null
  const place = placeOf(first.pack.id, first.subject)
  const isSame = others.every(
    ({ pack, subject }) => pack === first.pack && subject === first.subject,
  )
  const isOpen = first.pack.id === route.params.packId && first.subject.id === route.params.subject
  return isSame && !isOpen ? { ...place, params: { ...place.params, spaceId: store.openId } } : null
})

// The timeline and the page with all changes show them anyway, and elsewhere no list is visible.
const isListShown = computed(
  () => 'spaceId' in route.params && !['timeline', 'changes'].includes(String(route.name)),
)

watch(
  [() => store.incoming, isListShown, isFree, visibility],
  ([incoming, isShown, free, visible], _previous, onCleanup) => {
    if (!incoming.size) return
    if (!isShown) return store.forgetIncoming()
    if (!free || visible !== 'visible') return
    const timer = setTimeout(() => store.forgetIncoming(), SHOW_MS)
    onCleanup(() => clearTimeout(timer))
  },
)

function open() {
  void router.push(page.value ?? { name: 'changes', params: { spaceId: store.openId } })
  store.forgetIncoming()
}
</script>

<template>
  <AppToast :text="text" :action="page ? 'Open' : 'See changes'" @action="open" />
</template>
