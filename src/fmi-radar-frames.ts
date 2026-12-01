import type {WMSRequestConfig} from './types.ts'

const WMS_SERVICE_URL = 'https://openwms.fmi.fi/geoserver/Radar/wms'
const EARTH_RADIUS = 6378137
const RADAR_LAYER = 'Radar:radar_finland_cappi_rate'
const RAIN_RATE_STYLE = 'radar_rainrate_logaritmic'
// Style that paints the areas without radar measurements with solid gray
const COVERAGE_STYLE = 'radar_acrr_1-24h_nodata_fi'

// Geographic extent enclosing the coverage of FMI's radar network. Must stay inside the native
// grid of the radar_finland_cappi_rate layer (EPSG:3067, -208000,6390000,1072000,7926000) as the
// coverage style can not tell apart areas outside of the grid from areas with no rain.
export const GEO_EXTENT = {
  minLng: 16.8,
  minLat: 57.75,
  maxLng: 34.8,
  maxLat: 70.8
}

// Same extent in EPSG:3857 (Web Mercator) for WMS requests
export const EPSG_3857_BOUNDS: [number, number, number, number] = [
  mercatorX(GEO_EXTENT.minLng),
  mercatorY(GEO_EXTENT.minLat),
  mercatorX(GEO_EXTENT.maxLng),
  mercatorY(GEO_EXTENT.maxLat)
]
export const EPSG_3857_SRS = 'EPSG:3857'
export const WMS_IMAGE_WIDTH = 1482
export const WMS_IMAGE_HEIGHT = 2529

const DEFAULT_QUERY_PARAMS = {
  service: 'WMS',
  version: '1.1.1',
  request: 'GetMap',
  format: 'image/png',
  bbox: EPSG_3857_BOUNDS.join(','),
  srs: EPSG_3857_SRS,
  width: WMS_IMAGE_WIDTH,
  height: WMS_IMAGE_HEIGHT,
  layers: RADAR_LAYER
}

export function wmsRequestForRadar(time: string): WMSRequestConfig {
  return wmsRequestConfig(RAIN_RATE_STYLE, true, time)
}

export function wmsRequestForRadarCoverage(time: string): WMSRequestConfig {
  return wmsRequestConfig(COVERAGE_STYLE, false, time)
}

function wmsRequestConfig(styles: string, transparent: boolean, time: string): WMSRequestConfig {
  return {
    url: WMS_SERVICE_URL,
    responseType: 'arraybuffer',
    timeout: 30000,
    params: {
      ...DEFAULT_QUERY_PARAMS,
      styles,
      transparent,
      time
    }
  }
}

function mercatorX(lng: number): number {
  return EARTH_RADIUS * lng * Math.PI / 180
}

function mercatorY(lat: number): number {
  return EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))
}

export function generateRadarFrameTimestamps(framesCount: number, baseDate: number = Date.now()): string[] {
  const numberSeries = new Array(framesCount).keys()
  return Array
    .from(numberSeries, nthFiveMinuteDivisibleTimestamp(baseDate))
    .reverse()
}

function nthFiveMinuteDivisibleTimestamp(baseDate: number): (n: number) => string {
  return n => {
    const FIVE_MINUTES = 5 * 60 * 1000
    const lastFullFiveMinutes = Math.floor(baseDate / FIVE_MINUTES) * FIVE_MINUTES
    return new Date(lastFullFiveMinutes - n * FIVE_MINUTES).toISOString()
  }
}
