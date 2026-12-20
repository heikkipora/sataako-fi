export interface GeoExtent {
  minLng: number
  minLat: number
  maxLng: number
  maxLat: number
}

type Rgba = [number, number, number, number] | Uint8ClampedArray

// Color ramp of FMI's radar_rainrate_logaritmic WMS style which the radar frames are rendered with
// (src/fmi-radar-frames.ts): [mm/h, red, green, blue]. Colors between the stops are interpolated
// linearly. Below the first stop the color fades to fully transparent at 0 mm/h.
const COLOR_RAMP: [number, number, number, number][] = [
  [0.05, 0x83, 0xc6, 0xd4],
  [0.1, 0x6a, 0xad, 0xab],
  [0.25, 0x49, 0x87, 0x79],
  [0.5, 0x2c, 0x61, 0x51],
  [1, 0xff, 0xff, 0x87],
  [2.5, 0xff, 0xdb, 0x29],
  [5, 0xff, 0x99, 0x00],
  [7.5, 0xff, 0x00, 0x00],
  [10, 0xd9, 0x00, 0x00],
  [15, 0xb5, 0x00, 0x43],
  [20, 0x96, 0x00, 0x8c],
  [40, 0xff, 0x00, 0xee]
]
export const MIN_RAIN_RATE = COLOR_RAMP[0][0]
export const MAX_RAIN_RATE = COLOR_RAMP[COLOR_RAMP.length - 1][0]

// Pixels further than this from the color ramp (in RGB units) are not rain, e.g. the radar coverage edge line
const MAX_COLOR_DISTANCE = 12

// Rain rate (mm/h) for a pixel of a radar frame, null when the pixel has no rain
export function rainRateFromPixel([r, g, b, a]: Rgba): number | null {
  if (a === 0) {
    return null
  }
  if (a < 255) {
    return MIN_RAIN_RATE * a / 255
  }

  let closestDistance = Infinity
  let rainRate = 0
  for (let i = 0; i < COLOR_RAMP.length - 1; i++) {
    const [rate0, r0, g0, b0] = COLOR_RAMP[i]
    const [rate1, r1, g1, b1] = COLOR_RAMP[i + 1]
    const dr = r1 - r0
    const dg = g1 - g0
    const db = b1 - b0
    const projection = ((r - r0) * dr + (g - g0) * dg + (b - b0) * db) / (dr * dr + dg * dg + db * db)
    const t = Math.max(0, Math.min(1, projection))
    const distance = Math.hypot(r - r0 - t * dr, g - g0 - t * dg, b - b0 - t * db)
    if (distance < closestDistance) {
      closestDistance = distance
      rainRate = rate0 + t * (rate1 - rate0)
    }
  }
  return closestDistance <= MAX_COLOR_DISTANCE ? rainRate : null
}

export function formatRainRate(rainRate: number): string {
  if (rainRate < MIN_RAIN_RATE) {
    return `alle ${formatNumber(MIN_RAIN_RATE, 2)} mm/h`
  }
  if (rainRate >= MAX_RAIN_RATE) {
    return `yli ${MAX_RAIN_RATE} mm/h`
  }
  return `${formatNumber(rainRate, rainRate < 1 ? 2 : rainRate < 10 ? 1 : 0)} mm/h`
}

function formatNumber(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',')
}

// Pixel of a Web Mercator image covering the given extent at a location, null when outside of the image
export function imagePixelForLngLat(lng: number, lat: number, extent: GeoExtent, width: number, height: number): {x: number, y: number} | null {
  const top = mercatorY(extent.maxLat)
  const bottom = mercatorY(extent.minLat)
  const x = Math.floor((lng - extent.minLng) / (extent.maxLng - extent.minLng) * width)
  const y = Math.floor((top - mercatorY(lat)) / (top - bottom) * height)
  return x >= 0 && x < width && y >= 0 && y < height ? {x, y} : null
}

function mercatorY(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))
}
