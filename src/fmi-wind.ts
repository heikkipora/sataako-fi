import axios from 'axios'
import {XMLParser} from 'fast-xml-parser'
import {GEO_EXTENT} from './fmi-radar-frames.ts'
import type {WindCacheItem, WindObservation} from './types.ts'

const xmlParser = new XMLParser({
  parseTagValue: false,
  removeNSPrefix: true
})

// FMI's weather stations report wind as averages of ten minute periods
export const WIND_OBSERVATION_INTERVAL_MS = 10 * 60 * 1000

const FEATURE_URL = new URL('https://opendata.fmi.fi/wfs')
FEATURE_URL.searchParams.set('request', 'getFeature')
FEATURE_URL.searchParams.set('storedquery_id', 'fmi::observations::weather::multipointcoverage')
FEATURE_URL.searchParams.set('bbox', [GEO_EXTENT.minLng, GEO_EXTENT.minLat, GEO_EXTENT.maxLng, GEO_EXTENT.maxLat].join(','))
FEATURE_URL.searchParams.set('parameters', 'ws_10min,wd_10min')
FEATURE_URL.searchParams.set('timestep', '10')

export async function fetchWindObservations(starttime: Date, endtime: Date): Promise<WindCacheItem[]> {
  const url = new URL(FEATURE_URL.toString())
  url.searchParams.set('starttime', floorToObservationInterval(starttime).toISOString())
  url.searchParams.set('endtime', endtime.toISOString())
  const {data} = await axios.get(url.toString(), {timeout: 30000})
  return parseWindObservations(data)
}

export function floorToObservationInterval(date: Date): Date {
  return new Date(Math.floor(date.getTime() / WIND_OBSERVATION_INTERVAL_MS) * WIND_OBSERVATION_INTERVAL_MS)
}

interface WFSResponse {
  FeatureCollection?: {
    member?: {
      GridSeriesObservation: {
        result: {
          MultiPointCoverage: {
            domainSet: {
              SimpleMultiPoint: {
                positions: string
              }
            }
            rangeSet: {
              DataBlock: {
                doubleOrNilReasonTupleList: string
              }
            }
          }
        }
      }
    }
  }
}

// Groups the observations by their time, in chronological order. Stations without a wind
// measurement for a time (NaN in the data) are left out.
export function parseWindObservations(xml: string | Buffer): WindCacheItem[] {
  const wfsResponse: WFSResponse = xmlParser.parse(xml)
  if (!wfsResponse.FeatureCollection?.member) {
    return []
  }

  const {domainSet, rangeSet} = wfsResponse.FeatureCollection.member.GridSeriesObservation.result.MultiPointCoverage
  const positions = splitToRows(domainSet.SimpleMultiPoint.positions)
  const values = splitToRows(rangeSet.DataBlock.doubleOrNilReasonTupleList)
  const observationsByTime = new Map<number, WindObservation[]>()

  positions.forEach((position, index) => {
    const [lat, lng, seconds] = position.map(parseFloat)
    const [speed, direction] = (values[index] || []).map(parseFloat)
    if ([lat, lng, seconds, speed, direction].every(Number.isFinite)) {
      const time = seconds * 1000
      const observations = observationsByTime.get(time) || []
      observations.push([lng, lat, speed, direction])
      observationsByTime.set(time, observations)
    }
  })

  return Array.from(observationsByTime, ([time, observations]) => ({time, observations}))
    .sort((a, b) => a.time - b.time)
}

function splitToRows(text: string): string[][] {
  return text
    .trim()
    .split('\n')
    .map(row => row.trim().split(/\s+/))
}

// The latest observations made by the time of a radar frame, if recent enough
export function windObservationsForFrame(cache: WindCacheItem[], frameTime: Date, maxAgeMs: number = 2 * WIND_OBSERVATION_INTERVAL_MS): WindObservation[] {
  const time = frameTime.getTime()
  const latest = cache
    .filter(item => item.time <= time && item.time > time - maxAgeMs && item.observations.length > 0)
    .reduce<WindCacheItem | null>((newest, item) => newest && newest.time > item.time ? newest : item, null)
  return latest ? latest.observations : []
}
