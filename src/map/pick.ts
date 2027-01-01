export interface Point {
  x: number
  y: number
}

export interface Candidate {
  id: string
  hasDot: boolean
  /** In pixels. 0 if the tap hit the area. */
  distance: number
}

/** How far from a place a tap may be, in pixels. Half of a 44px button. */
export const TAP_TOLERANCE = 22
/** A tap this close to a dot means the dot, not the area below it (Vatican City inside Italy). */
const DOT_TAP_RADIUS = 10

/** The place that a tap most likely meant. */
export function pickNearest(candidates: Candidate[]): string | null {
  const missedBy = ({ hasDot, distance }: Candidate) =>
    hasDot ? Math.max(0, distance - DOT_TAP_RADIUS) : distance
  const [best] = candidates
    .filter(({ distance }) => distance <= TAP_TOLERANCE)
    .sort(
      (a, b) =>
        missedBy(a) - missedBy(b) || Number(b.hasDot) - Number(a.hasDot) || a.distance - b.distance,
    )
  return best?.id ?? null
}

export function distanceToPath(point: Point, path: Point[]): number {
  let best = Infinity
  for (let i = 1; i < path.length; i++) {
    best = Math.min(best, distanceToSegment(point, path[i - 1]!, path[i]!))
  }
  return best
}

function distanceToSegment(point: Point, from: Point, to: Point): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)
  const t = Math.min(1, Math.max(0, along))
  return Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy)
}
