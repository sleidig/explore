import { watch, type ShallowRef, type WatchSource } from 'vue'

/** Room beside the selected element, which shows a bit of its neighbour. */
const MARGIN = 16

/**
 * Scrolls a row sideways so that its selected element is in view, whenever `source` changes. This must
 * include what the row consists of. The page itself never moves, unlike with `scrollIntoView`.
 */
export function useSelectedInView(
  row: Readonly<ShallowRef<HTMLElement | null>>,
  selector: string,
  source: WatchSource,
) {
  function show() {
    const selected = row.value?.querySelector(selector)
    if (!row.value || !selected) return
    const outer = row.value.getBoundingClientRect()
    const inner = selected.getBoundingClientRect()
    const toLeft = inner.left - outer.left - MARGIN
    const toRight = inner.right - outer.right + MARGIN
    // At once, without an animation.
    if (toLeft < 0) row.value.scrollLeft += toLeft
    else if (toRight > 0) row.value.scrollLeft += Math.min(toLeft, toRight)
  }
  watch([row, source], show, { flush: 'post' })
}
