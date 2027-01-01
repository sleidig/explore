import { onScopeDispose, readonly, ref } from 'vue'

/** Whether someone can see the page right now, or another app or tab is in front. */
export function useDocumentVisibility() {
  const visibility = ref(document.visibilityState)
  const update = () => (visibility.value = document.visibilityState)
  document.addEventListener('visibilitychange', update)
  onScopeDispose(() => document.removeEventListener('visibilitychange', update))
  return readonly(visibility)
}
