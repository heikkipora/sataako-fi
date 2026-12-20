import type {WindObservation} from './types'

export interface WindArrow {
  lng: number
  lat: number
  // Wind speed in m/s
  speed: number
  // Direction the wind blows to, in degrees clockwise from north
  bearing: number
}

export interface LngLatBounds {
  west: number
  south: number
  east: number
  north: number
}

// Width of the world in pixels at zoom level 0
const WORLD_SIZE_PX = 512
const KM_PER_DEGREE = 111.2
// Wind is not estimated further than this from the closest station, e.g. outside of Finland
const MAX_DISTANCE_TO_STATION_KM = 100
// Stations further than this do not affect the estimate
const MAX_STATION_DISTANCE_KM = 250
const MIN_STATION_DISTANCE_KM = 1

// Estimates the wind at a location from the observations of the surrounding weather stations by
// weighting the stations with the inverse square of their distance
export function interpolateWind(observations: WindObservation[], lng: number, lat: number): {speed: number, bearing: number} | null {
  const kmPerLngDegree = KM_PER_DEGREE * Math.cos(lat * Math.PI / 180)
  let closestKm = Infinity
  let weights = 0
  let east = 0
  let north = 0

  for (const [stationLng, stationLat, speed, direction] of observations) {
    const distanceKm = Math.hypot((stationLng - lng) * kmPerLngDegree, (stationLat - lat) * KM_PER_DEGREE)
    if (distanceKm > MAX_STATION_DISTANCE_KM) {
      continue
    }
    closestKm = Math.min(closestKm, distanceKm)
    const weight = 1 / Math.max(distanceKm, MIN_STATION_DISTANCE_KM) ** 2
    // Wind direction is where the wind blows from; the vector points to where it blows to
    const radians = direction * Math.PI / 180
    east -= weight * speed * Math.sin(radians)
    north -= weight * speed * Math.cos(radians)
    weights += weight
  }

  if (closestKm > MAX_DISTANCE_TO_STATION_KM) {
    return null
  }
  east /= weights
  north /= weights
  return {
    speed: Math.hypot(east, north),
    bearing: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360
  }
}

// Locations of a grid covering the bounds which is regular on a Web Mercator map. The grid is anchored
// to the world and has roughly the given spacing on screen, so it stays put when the map is panned.
export function windGridLocations(bounds: LngLatBounds, zoom: number, spacingPx: number): {lng: number, lat: number}[] {
  const step = spacingPx / (WORLD_SIZE_PX * 2 ** Math.floor(zoom))
  const firstX = Math.ceil(mercatorX(bounds.west) / step)
  const lastX = Math.floor(mercatorX(bounds.east) / step)
  const firstY = Math.ceil(mercatorY(bounds.north) / step)
  const lastY = Math.floor(mercatorY(bounds.south) / step)

  const locations = []
  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      locations.push({lng: x * step * 360 - 180, lat: latitudeOfMercatorY(y * step)})
    }
  }
  return locations
}

export function windArrows(observations: WindObservation[], bounds: LngLatBounds, zoom: number, spacingPx: number): WindArrow[] {
  const arrows = []
  for (const {lng, lat} of windGridLocations(bounds, zoom, spacingPx)) {
    const wind = interpolateWind(observations, lng, lat)
    if (wind) {
      arrows.push({lng, lat, ...wind})
    }
  }
  return arrows
}

// World coordinates from 0 to 1: x grows to the east and y to the south
function mercatorX(lng: number): number {
  return (lng + 180) / 360
}

function mercatorY(lat: number): number {
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)
}

function latitudeOfMercatorY(y: number): number {
  return Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI
}
