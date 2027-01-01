import type { Position } from 'geojson'

/** East is above 180 for boxes that cross the date line. */
export type Box = [west: number, south: number, east: number, north: number]

export function boxAround(points: Position[]): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [lon, lat] of points as [number, number][]) {
    box[0] = Math.min(box[0], lon)
    box[1] = Math.min(box[1], lat)
    box[2] = Math.max(box[2], lon)
    box[3] = Math.max(box[3], lat)
  }
  return box
}

/** The smallest box around all of these, also across the date line (Fiji and Samoa). */
export function joinBoxes(boxes: Box[]): Box | undefined {
  const [first, ...others] = [...boxes].sort((a, b) => a[0] - b[0])
  if (!first) return undefined
  // Going east, look for the widest gap. The box starts after it and ends before it.
  let reached = first[2]
  let widest = { gap: -Infinity, west: first[0], east: first[2] }
  for (const [west, , east] of others) {
    if (west - reached > widest.gap) widest = { gap: west - reached, west, east: reached + 360 }
    reached = Math.max(reached, east)
  }
  const gapAtDateLine = first[0] + 360 - reached
  const [west, east] =
    gapAtDateLine >= widest.gap ? [first[0], reached] : [widest.west, widest.east]
  const south = Math.min(...boxes.map((box) => box[1]))
  const north = Math.max(...boxes.map((box) => box[3]))
  return [west, south, Math.min(east, west + 360), north]
}

const width = ([west, , east]: Box) => east - west

/** From how many places on one of them may be left out. */
const MANY = 10

/**
 * The box to show for a group. With many places, leaves out a single place that is far wider than all the others
 * together: with all of Russia in view, the rest of Europe would be tiny.
 */
export function focusBox(boxes: Box[]): Box | undefined {
  const widest = boxes.reduce<Box | undefined>(
    (best, box) => (best && width(best) >= width(box) ? best : box),
    undefined,
  )
  const others = boxes.filter((box) => box !== widest)
  const rest = joinBoxes(others)
  const isOutlier = boxes.length >= MANY && widest && rest && width(widest) > 2 * width(rest)
  return isOutlier ? rest : joinBoxes(boxes)
}
