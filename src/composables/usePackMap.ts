import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Ref,
  type ShallowRef,
} from 'vue'
import type { Feature, FeatureCollection } from 'geojson'
import {
  Map as MapLibreMap,
  setWorkerUrl,
  type FitBoundsOptions,
  type GeoJSONSource,
  type LngLat,
  type MapGeoJSONFeature,
  type MapMouseEvent,
  type SourceSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { focusBox, joinBoxes } from '@/map/box'
import { colorNames, mapLayers, type MapColors, type MapLook } from '@/map/layers'
import { distanceToPath, pickNearest, TAP_TOLERANCE, type Candidate } from '@/map/pick'
import { findPlaces, type Place } from '@/map/places'
import { loadShapes, type Shapes } from '@/map/shapes'
import type { Pack } from '@/packs/types'

setWorkerUrl(workerUrl)

interface Options {
  pack: Pack
  groupId: Ref<string | null>
  query: Ref<string>
  /** IDs of the items that match the filter. The others are dimmed and can't be tapped. */
  active: Ref<ReadonlySet<string>>
  explored: Ref<ReadonlySet<string>>
}

const TYPING_PAUSE_MS = 300
/** For the undo message, which appears between the panel and the tapped place. */
const ROOM_ABOVE_PANEL = 100
const ZOOM_LEVELS = 9
/** A single place isn't shown closer than this, to keep its surroundings in view. */
const ZOOM_LEVELS_TO_FIT = 4

/**
 * Draws a pack with MapLibre, without any request to a server. The map itself is not reactive: watchers
 * pass changes on to it.
 */
export function usePackMap(
  container: Readonly<ShallowRef<HTMLElement | null>>,
  { pack, groupId, query, active, explored }: Options,
) {
  const status = ref<'loading' | 'ready' | 'failed'>('loading')
  const selectedId = ref<string | null>(null)
  let tapped: LngLat | undefined

  let map: MapLibreMap | undefined
  let isDrawable = false
  let shapes: Shapes
  let places = new Map<string, Place>()
  const baseZoom = ref(0)
  const colors = shallowRef<MapColors>()

  onMounted(async () => {
    try {
      // Names are drawn on a canvas, which doesn't wait for fonts.
      const font = document.fonts.load('700 16px "Barlow Condensed"').catch(() => {})
      shapes = await loadShapes(pack)
      await font
      if (container.value) create(container.value)
    } catch (error) {
      fail(error)
    }
  })
  onBeforeUnmount(() => {
    map?.remove()
    map = undefined
  })

  function fail(error: unknown) {
    console.error('Could not show the map', error)
    status.value = 'failed'
    selectedId.value = null
  }

  function create(element: HTMLElement) {
    places = new Map(findPlaces(pack, shapes.areas).map((place) => [place.id, place]))
    const box = joinBoxes([...places.values()].map((place) => place.box))
    if (!box) throw new Error('This pack has nothing to show on a map')

    // Replaces MapLibre's own limits, which don't allow to zoom out far enough to see the whole
    // world on a narrow screen. Also keeps people from getting lost.
    const zooms = { min: -2, max: 22 }
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
    const spansWorld = box[2] - box[0] > 180
    const created = new MapLibreMap({
      container: element,
      bounds: box,
      fitBoundsOptions: fitOptions(),
      transformConstrain: (center, zoom) => {
        center.lat = clamp(center.lat, box[1], box[3])
        if (!spansWorld) center.lng = clamp(center.lng, box[0], box[2])
        return { center, zoom: clamp(zoom, zooms.min, zooms.max) }
      },
      locale: { 'Map.Title': `Map of ${pack.title}. Arrow keys move it, plus and minus zoom.` },
      attributionControl: false,
      dragRotate: false,
      touchPitch: false,
      maxPitch: 0,
    })
    map = created
    created.touchZoomRotate.disableRotation()
    created.keyboard.disableRotation()
    baseZoom.value = created.getZoom()
    zooms.min = baseZoom.value - 0.5
    zooms.max = baseZoom.value + ZOOM_LEVELS

    colors.value = readColors(element)
    created.setStyle({ version: 8, sources: sources(), layers: mapLayers(look.value!) })
    created.once('style.load', () => {
      if (groupId.value || query.value.trim()) showMatches({ animate: false })
    })
    // Happens again when the browser has taken away the graphics memory, e.g. in the background.
    created.on('style.load', () => {
      isDrawable = true
      applied.clear()
      applyStates()
      applyLook()
      applySelection()
    })
    created.on('webglcontextlost', () => (isDrawable = false))
    created.once('load', () => (status.value = 'ready'))
    created.on('error', ({ error }) => {
      if (status.value === 'loading') fail(error)
      else console.error(error)
    })
    created.on('click', (event) => {
      tapped = event.lngLat
      selectedId.value = placeAt(event)
    })
  }

  function sources(): Record<string, SourceSpecification> {
    const lineColors = new Map(pack.groups?.map((group) => [group.id, group.color]))
    const lines = shapes.lines.map((line) => {
      const color = lineColors.get(line.properties.id) ?? colors.value!['--muted']
      return { ...line, properties: { ...line.properties, color } }
    })
    const points = [...places.values()].map(({ id, name, hasDot, size, point }) =>
      pointFeature(point, { id, name, hasDot, size }),
    )
    return {
      background: geojson(shapes.background),
      areas: { ...geojson(shapes.areas), promoteId: 'id' },
      lines: geojson(lines),
      places: { ...geojson(points), promoteId: 'id' },
      selection: geojson([]),
    }
  }

  // Colours and filters

  const look = computed<MapLook | undefined>(
    () =>
      colors.value && {
        colors: colors.value,
        hasAreas: shapes.areas.length > 0,
        baseZoom: baseZoom.value,
        groupId: groupId.value,
        activeIds: [...active.value],
      },
  )
  function applyLook() {
    if (!map || !isDrawable || !look.value) return
    for (const layer of mapLayers(look.value)) {
      // MapLibre skips what hasn't changed.
      for (const [name, value] of Object.entries(layer.paint ?? {})) {
        map.setPaintProperty(layer.id, name as never, value as never)
      }
      if ('filter' in layer) map.setFilter(layer.id, layer.filter)
      if (layer.minzoom !== undefined) map.setLayerZoomRange(layer.id, layer.minzoom, 24)
    }
  }
  watch(look, applyLook)

  const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
  const updateColors = () => {
    if (map && container.value) colors.value = readColors(container.value)
  }
  darkMode.addEventListener('change', updateColors)
  onBeforeUnmount(() => darkMode.removeEventListener('change', updateColors))

  // Progress. A feature state is redrawn at once, without processing the shapes again.

  const applied = new Map<string, string>()
  function applyStates() {
    if (!map || !isDrawable) return
    for (const id of places.keys()) {
      const state = { explored: explored.value.has(id), active: active.value.has(id) }
      const key = JSON.stringify(state)
      if (applied.get(id) === key) continue
      applied.set(id, key)
      map.setFeatureState({ source: 'areas', id }, state)
      map.setFeatureState({ source: 'places', id }, state)
    }
  }
  watch([explored, active], applyStates)

  // Selection

  function placeAt({ point, lngLat }: MapMouseEvent): string | null {
    if (!map || !isDrawable) return null
    const layers = ['area', 'dot']
    const idOf = (feature: MapGeoJSONFeature) => String(feature.properties.id)
    const isHit = new Set(map.queryRenderedFeatures(point, { layers }).map(idOf))
    const near = map.queryRenderedFeatures(
      [
        [point.x - TAP_TOLERANCE, point.y - TAP_TOLERANCE],
        [point.x + TAP_TOLERANCE, point.y + TAP_TOLERANCE],
      ],
      { layers },
    )
    // The world repeats sideways: measure to the copy that was tapped.
    const toPixels = ([lon = 0, lat = 0]: number[]) =>
      map!.project([lon + 360 * Math.round((lngLat.lng - lon) / 360), lat])
    const candidates = near.flatMap((feature): Candidate[] => {
      const id = idOf(feature)
      const place = places.get(id)
      if (!place || !active.value.has(id)) return []
      const { geometry } = feature
      if (geometry.type === 'Point') {
        return [{ id, hasDot: true, distance: point.dist(toPixels(place.point)) }]
      }
      if (isHit.has(id)) return [{ id, hasDot: false, distance: 0 }]
      const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : []
      if (geometry.type === 'MultiPolygon') parts.push(...geometry.coordinates)
      const distances = parts.flat().map((ring) => distanceToPath(point, ring.map(toPixels)))
      return [{ id, hasDot: false, distance: Math.min(...distances) }]
    })
    return pickNearest(candidates)
  }

  function applySelection() {
    if (!map || !isDrawable) return
    const place = selectedId.value && places.get(selectedId.value)
    const features: Feature[] = []
    if (place) {
      features.push(...shapes.areas.filter((area) => area.properties.id === place.id))
      if (place.hasDot) features.push(pointFeature(place.point, {}))
    }
    void map.getSource<GeoJSONSource>('selection')?.setData(collection(features))
  }
  watch(selectedId, applySelection)
  watch(active, (ids) => {
    if (selectedId.value && !ids.has(selectedId.value)) selectedId.value = null
  })

  // Camera

  function showMatches(options?: FitBoundsOptions) {
    const matching = [...places.values()].filter(({ id }) => active.value.has(id))
    // The whole pack is shown in full.
    const join = matching.length < places.size ? focusBox : joinBoxes
    const box = join(matching.map((place) => place.box))
    if (box) map?.fitBounds(box, { ...fitOptions(), ...options })
  }

  function fitOptions(): FitBoundsOptions {
    const options = { padding: 28, duration: 600, linear: true }
    return map ? { ...options, maxZoom: baseZoom.value + ZOOM_LEVELS_TO_FIT } : options
  }

  watch([groupId, query], ([group], [previousGroup], onCleanup) => {
    const pause = group === previousGroup ? TYPING_PAUSE_MS : 0
    const timer = setTimeout(showMatches, pause)
    onCleanup(() => clearTimeout(timer))
  })

  /** Moves the map up if something covers the tapped place from `top` on (in the window). */
  function keepAbove(top: number) {
    if (!map || !tapped) return
    const y = map.getContainer().getBoundingClientRect().top + map.project(tapped).y
    const hiddenBy = y - (top - ROOM_ABOVE_PANEL)
    if (hiddenBy > 0) map.panBy([0, hiddenBy], { duration: 300 })
  }

  return {
    status,
    selectedId,
    showMatches: () => showMatches(),
    zoomIn: () => map?.zoomIn(),
    zoomOut: () => map?.zoomOut(),
    keepAbove,
  }
}

function readColors(element: HTMLElement): MapColors {
  // MapLibre doesn't know CSS variables and light-dark(), so let the browser resolve them.
  const probe = element.appendChild(document.createElement('span'))
  const entries = colorNames.map((name) => {
    probe.style.color = `var(${name})`
    return [name, getComputedStyle(probe).color]
  })
  probe.remove()
  return Object.fromEntries(entries)
}

function pointFeature(coordinates: number[], properties: Feature['properties']): Feature {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates } }
}

function collection(features: Feature[]): FeatureCollection {
  return { type: 'FeatureCollection', features }
}

function geojson(features: Feature[]) {
  return { type: 'geojson' as const, data: collection(features) }
}
