import type {
  ExpressionSpecification,
  LayerSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl'

/** CSS variables that the map uses, see main.css. */
export const colorNames = [
  '--ink',
  '--muted',
  '--map-ground',
  '--map-land',
  '--map-other',
  '--map-border',
  '--explored',
] as const

export type MapColors = Record<(typeof colorNames)[number], string>

export interface MapLook {
  colors: MapColors
  /** Otherwise the pack has stations. */
  hasAreas: boolean
  /** Zoom level that shows the whole pack. */
  baseZoom: number
  /** Lines of other groups are dimmed. */
  groupId: string | null
  /** Only these places have names. */
  activeIds: string[]
}

const DIMMED = 0.25
/** With more places than this, names appear only after zooming in, or they would hide the map. */
const MANY_NAMES = 40

const isExplored: ExpressionSpecification = ['boolean', ['feature-state', 'explored'], false]
const isActive: ExpressionSpecification = ['boolean', ['feature-state', 'active'], false]

/** What is drawn, from bottom to top. Places differ by being filled or not, not only by hue. */
export function mapLayers(look: MapLook): LayerSpecification[] {
  const { colors, hasAreas, baseZoom, groupId } = look
  const fillColor: ExpressionSpecification = [
    'case',
    isExplored,
    colors['--explored'],
    colors['--map-land'],
  ]
  const opacity: ExpressionSpecification = ['case', isActive, 1, DIMMED]
  const growing = (
    from: number | ExpressionSpecification,
    to: number | ExpressionSpecification,
  ): ExpressionSpecification => [
    'interpolate',
    ['linear'],
    ['zoom'],
    baseZoom,
    from,
    baseZoom + 4,
    to,
  ]
  const lineColor: ExpressionSpecification = ['get', 'color']
  const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const

  return [
    { id: 'ground', type: 'background', paint: { 'background-color': colors['--map-ground'] } },
    {
      id: 'background',
      type: 'fill',
      source: 'background',
      paint: {
        // Below stations it's the city. Beside areas it's land that isn't on the list.
        'fill-color': colors[hasAreas ? '--map-other' : '--map-land'],
        'fill-outline-color': colors['--map-border'],
      },
    },
    {
      id: 'area',
      type: 'fill',
      source: 'areas',
      paint: { 'fill-color': fillColor, 'fill-opacity': opacity },
    },
    {
      id: 'area-border',
      type: 'line',
      source: 'areas',
      paint: { 'line-color': colors['--map-border'], 'line-width': growing(0.7, 1.5) },
    },
    // Keeps yellow on white and dark blue on black visible.
    {
      id: 'line-edge',
      type: 'line',
      source: 'lines',
      layout: lineLayout,
      paint: {
        'line-color': colors['--map-border'],
        'line-width': growing(4, 6.5),
        'line-opacity': groupId ? 0 : 1,
      },
    },
    {
      id: 'line',
      type: 'line',
      source: 'lines',
      layout: lineLayout,
      paint: {
        'line-color': lineColor,
        'line-width': growing(3, 5),
        'line-opacity': groupId ? DIMMED : 1,
      },
    },
    // Separate, so that it isn't hidden where several lines share a track.
    {
      id: 'line-selected',
      type: 'line',
      source: 'lines',
      filter: ['==', ['get', 'id'], groupId ?? ''],
      layout: lineLayout,
      paint: { 'line-color': lineColor, 'line-width': growing(4, 7) },
    },
    {
      id: 'area-selected',
      type: 'line',
      source: 'selection',
      paint: { 'line-color': colors['--ink'], 'line-width': 3 },
    },
    {
      id: 'dot',
      type: 'circle',
      source: 'places',
      filter: ['get', 'hasDot'],
      paint: {
        'circle-color': fillColor,
        'circle-opacity': opacity,
        'circle-radius': growing(['case', isExplored, 3.5, 2.2], ['case', isExplored, 8, 7]),
        'circle-stroke-color': colors['--ink'],
        'circle-stroke-opacity': opacity,
        'circle-stroke-width': growing(1, 2.5),
      },
    },
    {
      id: 'dot-selected',
      type: 'circle',
      source: 'selection',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-opacity': 0,
        'circle-radius': growing(8, 14),
        'circle-stroke-color': colors['--ink'],
        'circle-stroke-width': 3,
      },
    },
    // Where there is not enough room for all names, the upper layer comes first.
    nameLayer('dot-name', true, look),
    nameLayer('area-name', false, look),
  ]
}

function nameLayer(
  id: string,
  hasDot: boolean,
  { colors, baseZoom, activeIds }: MapLook,
): LayerSpecification {
  const besideDot: SymbolLayerSpecification['layout'] = {
    'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
    'text-radial-offset': 0.7,
    'text-justify': 'auto',
  }
  return {
    id,
    type: 'symbol',
    source: 'places',
    minzoom: activeIds.length > MANY_NAMES ? baseZoom + 0.7 : 0,
    filter: [
      'all',
      ['==', ['get', 'hasDot'], hasDot],
      ['in', ['get', 'id'], ['literal', activeIds]],
    ],
    layout: {
      'text-field': ['get', 'name'],
      // Drawn by the browser with the fonts of the page: the style has no address for glyphs.
      'text-font': ['Barlow Condensed'],
      'text-size': 15,
      'text-max-width': 7,
      // Large places first.
      'symbol-sort-key': ['-', ['get', 'size']],
      ...(hasDot && besideDot),
    },
    paint: {
      'text-color': colors['--ink'],
      'text-halo-color': colors['--map-land'],
      'text-halo-width': 1.6,
    },
  }
}
