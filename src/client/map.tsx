import {Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl} from 'maplibre-gl'
import type {GeoJSONSource, ImageSource} from 'maplibre-gl'
import {DarkModeControl} from './dark-mode-control'
import {addRainTooltip} from './rain-tooltip'
import type {RainTooltip} from './rain-tooltip'
import {WindControl} from './wind-control'
import {windArrows} from './wind-field'
import type {Frame, MapSettings, WindObservation} from './types'

const STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/positron'
const STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark'

// Radar image extent in [lng, lat] — axis-aligned rectangle matching GEO_EXTENT of the EPSG:3857 WMS request (src/fmi-radar-frames.ts)
const IMAGE_COORDINATES: [[number, number], [number, number], [number, number], [number, number]] = [
  [16.8, 70.8],  // top-left
  [34.8, 70.8],  // top-right
  [34.8, 57.75], // bottom-right
  [16.8, 57.75]  // bottom-left
]
const IMAGE_EXTENT = {
  minLng: IMAGE_COORDINATES[3][0],
  minLat: IMAGE_COORDINATES[3][1],
  maxLng: IMAGE_COORDINATES[1][0],
  maxLat: IMAGE_COORDINATES[1][1]
}

// MapLibre v6 ships its web worker as a separate ES module; it is bundled by webpack as its own entry
setWorkerUrl('/maplibre-gl-worker.js')

const TRANSPARENT_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

let marker: Marker | null = null
let lastFrameUrl: string = TRANSPARENT_PIXEL
let lastLightnings: [number, number][] = []
let lastWind: WindObservation[] | null = null

// Distance between the wind arrows on screen: from this to twice this, depending on the zoom level
const WIND_ARROW_SPACING_PX = 44
const WIND_ARROW_ICON_SIZE_PX = 28
// Arrows grow with the wind speed up to this (m/s)
const WIND_ARROW_MAX_SPEED = 15
// Colors that stand out from the map style, with an outline that keeps the wind visible on top of rain
const WIND_COLOR = '#1a1a2e'
const WIND_OUTLINE_COLOR = 'rgba(255, 255, 255, 0.8)'
const WIND_COLOR_DARK_MODE = '#e0e0e0'
const WIND_OUTLINE_COLOR_DARK_MODE = 'rgba(26, 26, 46, 0.8)'

function addOverlayLayers(map: MapLibreMap, darkMode: boolean) {
  map.addSource('radar', {
    type: 'image',
    url: lastFrameUrl,
    coordinates: IMAGE_COORDINATES
  })

  map.addLayer({
    id: 'radar-layer',
    type: 'raster',
    source: 'radar',
    paint: {'raster-opacity': 0.8, 'raster-resampling': 'nearest'}
  })

  // Images survive a change of the map style
  if (map.hasImage('wind-arrow')) {
    map.removeImage('wind-arrow')
  }
  map.addImage('wind-arrow', windArrowImage(darkMode), {pixelRatio: 2})
  map.addSource('wind', {
    type: 'geojson',
    data: {type: 'FeatureCollection', features: []}
  })
  map.addLayer({
    id: 'wind-layer',
    type: 'symbol',
    source: 'wind',
    layout: {
      'icon-image': 'wind-arrow',
      'icon-size': ['get', 'size'],
      'icon-rotate': ['get', 'bearing'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    }
  })

  if (map.hasImage('wind-station')) {
    map.removeImage('wind-station')
  }
  map.addImage('wind-station', windStationImage(darkMode), {pixelRatio: 2})
  map.addSource('wind-stations', {
    type: 'geojson',
    data: {type: 'FeatureCollection', features: []}
  })
  // Wind speed readouts at the weather stations. Where they would overlap, the strongest wind is shown.
  map.addLayer({
    id: 'wind-station-layer',
    type: 'symbol',
    source: 'wind-stations',
    layout: {
      'icon-image': 'wind-station',
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-anchor': 'left',
      'text-offset': [0.6, 0],
      'symbol-sort-key': ['get', 'sortKey']
    },
    paint: {
      'text-color': darkMode ? WIND_COLOR_DARK_MODE : WIND_COLOR,
      'text-halo-color': darkMode ? WIND_OUTLINE_COLOR_DARK_MODE : WIND_OUTLINE_COLOR,
      'text-halo-width': 1.5
    }
  })
  updateWindArrows(map)
  updateWindStations(map)

  map.loadImage('/img/lightning.png').then(({data}) => {
    if (!map.hasImage('lightning-icon')) {
      map.addImage('lightning-icon', data)
    }

    map.addSource('lightnings', {
      type: 'geojson',
      data: {type: 'FeatureCollection', features: []}
    })

    map.addLayer({
      id: 'lightning-layer',
      type: 'symbol',
      source: 'lightnings',
      layout: {
        'icon-image': 'lightning-icon',
        'icon-anchor': 'bottom-left',
        'icon-allow-overlap': true
      }
    })

    if (lastLightnings.length > 0) {
      const source = map.getSource('lightnings') as GeoJSONSource
      source.setData({
        type: 'FeatureCollection',
        features: lastLightnings.map(coord => ({
          type: 'Feature' as const,
          geometry: {type: 'Point' as const, coordinates: coord},
          properties: {}
        }))
      })
    }
  })
}

// Arrow pointing up
function windArrowImage(darkMode: boolean): ImageData {
  const size = WIND_ARROW_ICON_SIZE_PX * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const center = size / 2
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(center, size - 8)
  context.lineTo(center, 8)
  context.moveTo(center - 11, 22)
  context.lineTo(center, 8)
  context.lineTo(center + 11, 22)
  context.strokeStyle = darkMode ? WIND_OUTLINE_COLOR_DARK_MODE : WIND_OUTLINE_COLOR
  context.lineWidth = 9
  context.stroke()
  context.strokeStyle = darkMode ? WIND_COLOR_DARK_MODE : WIND_COLOR
  context.lineWidth = 4
  context.stroke()
  return context.getImageData(0, 0, size, size)
}

// Dot marking the location of a weather station
function windStationImage(darkMode: boolean): ImageData {
  const size = 20
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  context.beginPath()
  context.arc(size / 2, size / 2, 5, 0, 2 * Math.PI)
  context.fillStyle = darkMode ? WIND_COLOR_DARK_MODE : WIND_COLOR
  context.fill()
  context.strokeStyle = darkMode ? WIND_OUTLINE_COLOR_DARK_MODE : WIND_OUTLINE_COLOR
  context.lineWidth = 3
  context.stroke()
  return context.getImageData(0, 0, size, size)
}

function updateWindStations(map: MapLibreMap) {
  const source = map.getSource('wind-stations') as GeoJSONSource | undefined
  source?.setData({
    type: 'FeatureCollection',
    features: (lastWind || []).map(([lng, lat, speed]) => ({
      type: 'Feature' as const,
      geometry: {type: 'Point' as const, coordinates: [lng, lat]},
      properties: {label: `${Math.round(speed)} m/s`, sortKey: -speed}
    }))
  })
}

function updateWindArrows(map: MapLibreMap) {
  const source = map.getSource('wind') as GeoJSONSource | undefined
  if (!source) {
    return
  }
  const bounds = map.getBounds()
  // Covers some area around the visible map, so that arrows are in place already when the map is panned
  const paddingLng = (bounds.getEast() - bounds.getWest()) / 2
  const paddingLat = (bounds.getNorth() - bounds.getSouth()) / 2
  const arrows = lastWind ? windArrows(lastWind, {
    west: bounds.getWest() - paddingLng,
    south: Math.max(bounds.getSouth() - paddingLat, -85),
    east: bounds.getEast() + paddingLng,
    north: Math.min(bounds.getNorth() + paddingLat, 85)
  }, map.getZoom(), WIND_ARROW_SPACING_PX) : []

  source.setData({
    type: 'FeatureCollection',
    features: arrows.map(({lng, lat, speed, bearing}) => ({
      type: 'Feature' as const,
      geometry: {type: 'Point' as const, coordinates: [lng, lat]},
      properties: {bearing, size: 0.55 + Math.min(speed, WIND_ARROW_MAX_SPEED) / WIND_ARROW_MAX_SPEED}
    }))
  })
}

// Shows the wind as a field of arrows, estimated from the observations of weather stations, and the
// observed wind speeds at the stations. Null hides the wind.
export function showWind(map: MapLibreMap, wind: WindObservation[] | null) {
  if (wind !== lastWind) {
    lastWind = wind
    updateWindArrows(map)
    updateWindStations(map)
  }
}

export function setWindEnabled(enabled: boolean) {
  windControl?.update(enabled)
}

let darkModeControl: DarkModeControl | null = null
let windControl: WindControl | null = null
let rainTooltip: RainTooltip | null = null

export function createMap(container: string, settings: MapSettings, darkMode: boolean, onDarkModeToggle: () => void, windEnabled: boolean, onWindToggle: () => void) {
  const map = new MapLibreMap({
    container,
    style: darkMode ? STYLE_DARK : STYLE_LIGHT,
    center: [settings.lng, settings.lat],
    zoom: settings.zoom,
    minZoom: 3,
    maxZoom: 16,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false
  })

  map.addControl(new NavigationControl({showCompass: false}), 'top-left')
  darkModeControl = new DarkModeControl(darkMode, onDarkModeToggle)
  map.addControl(darkModeControl, 'top-left')
  windControl = new WindControl(windEnabled, onWindToggle)
  map.addControl(windControl, 'top-left')
  map.touchZoomRotate.disableRotation()
  rainTooltip = addRainTooltip(map, IMAGE_EXTENT)

  map.on('load', () => addOverlayLayers(map, darkMode))
  map.on('moveend', () => updateWindArrows(map))

  return map
}

export function setMapStyle(map: MapLibreMap, darkMode: boolean) {
  const style = darkMode ? STYLE_DARK : STYLE_LIGHT
  darkModeControl?.update(darkMode)
  map.once('styledata', () => addOverlayLayers(map, darkMode))
  map.setStyle(style)
}

export function showRadarFrame(map: MapLibreMap, {image, lightnings}: Frame) {
  lastFrameUrl = image
  lastLightnings = lightnings
  rainTooltip?.setFrameUrl(image)

  const radarSource = map.getSource('radar') as ImageSource | undefined
  if (radarSource) {
    radarSource.updateImage({url: image, coordinates: IMAGE_COORDINATES})
  }

  const lightningSource = map.getSource('lightnings') as GeoJSONSource | undefined
  if (lightningSource) {
    if (lightnings.length > 0) {
      lightningSource.setData({
        type: 'FeatureCollection',
        features: lightnings.map(coord => ({
          type: 'Feature' as const,
          geometry: {type: 'Point' as const, coordinates: coord},
          properties: {}
        }))
      })
      map.setLayoutProperty('lightning-layer', 'visibility', 'visible')
    } else {
      lightningSource.setData({type: 'FeatureCollection', features: []})
      map.setLayoutProperty('lightning-layer', 'visibility', 'none')
    }
  }
}

function createPinElement(): HTMLElement {
  const el = document.createElement('div')
  el.innerHTML = '<svg viewBox="0 0 24 36" width="24" height="36" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z" fill="#4a90d9"/>' +
    '<circle cx="12" cy="12" r="5" fill="white"/></svg>'
  return el
}

export function panTo(map: MapLibreMap, lonLat: [number, number]) {
  if (marker) {
    marker.setLngLat(lonLat)
  } else {
    marker = new Marker({element: createPinElement(), anchor: 'bottom'})
      .setLngLat(lonLat)
      .addTo(map)
  }
  map.flyTo({center: lonLat, duration: 1000})
}
