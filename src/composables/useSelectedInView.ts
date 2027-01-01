import { watch, type ShallowRef, type WatchSource } from 'vue'

/** Scrolls a row sideways so that its selected element is in view, whenever `source` changes. */
export function useSelectedInView(
  row: Readonly<ShallowRef<HTMLElement | null>>,
  selector: string,
  source: WatchSource,
) {
  watch(
    [row, source],
    () => {
      const selected = row.value?.querySelector(selector)
      selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    },
    { flush: 'post' },
  )
}
