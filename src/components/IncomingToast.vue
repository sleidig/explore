<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDocumentVisibility } from '@/composables/useDocumentVisibility'
import { incomingText } from '@/incoming'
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

const text = computed(() =>
  isFree.value ? incomingText(store.incoming, store.enabledPacks, store.entries) : null,
)

// The page with all changes shows them anyway, and elsewhere no list is visible.
const isListShown = computed(() => 'spaceId' in route.params && route.name !== 'changes')

watch(
  [() => store.incoming, isListShown, isFree, visibility],
  ([incoming, isShown, free, visible], _previous, onCleanup) => {
    if (!incoming.size) return
    if (!isShown) return store.forgetIncoming()
    if (!free || visible !== 'visible') return
    const timer = setTimeout(store.forgetIncoming, SHOW_MS)
    onCleanup(() => clearTimeout(timer))
  },
)

function open() {
  void router.push({ name: 'changes', params: { spaceId: store.openId } })
}
</script>

<template>
  <AppToast :text="text" action="See changes" @action="open" />
</template>
