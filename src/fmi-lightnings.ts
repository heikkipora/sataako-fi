import axios from 'axios'
import fs from 'fs'
import {XMLParser} from 'fast-xml-parser'
import type {Lightning, LightningCacheItem} from './types.ts'

const xmlParser = new XMLParser({
  parseTagValue: false,
  removeNSPrefix: true
})

// Lightnings are shown also outside of the radar coverage
const LIGHTNING_BBOX = [10.215546158022443, 56.751319918431086, 37.371658784549375, 71.24172567165043]

const FEATURE_URL = new URL('https://opendata.fmi.fi/wfs')
FEATURE_URL.searchParams.set('request', 'getFeature')
FEATURE_URL.searchParams.set('storedquery_id', 'fmi::observations::lightning::multipointcoverage')
FEATURE_URL.searchParams.set('bbox', LIGHTNING_BBOX.join(','))
console.log(`Configured lightning URL stem: ${FEATURE_URL.toString()}`)

export async function fetchLightnings(frameDates: Date[], useLocalData: boolean = false): Promise<LightningCacheItem[]> {
  if (frameDates.length < 2) {
    return []
  }

  const data = await loadData(frameDates, useLocalData)
  const wfsResponse = xmlParser.parse(data)
  let lightnings = extractLocationsAndTimes(wfsResponse)
  if (useLocalData && lightnings.length > 0 && !lightningsOverlapFrames(lightnings, frameDates)) {
    lightnings = shiftLightningsToFrames(lightnings, frameDates)
  }
  return snapLightningsToFrames(lightnings, frameDates)
}

async function loadData(frameDates: Date[], useLocalData: boolean): Promise<string | Buffer> {
  if (useLocalData) {
    const lightningPath = 'resources/multipointcoverage.xml'
    console.log(`Loading lightnings locally from: ${lightningPath}`)
    return fs.promises.readFile(lightningPath)
  }
  const lightningsUrl = constructLightningsUrl(frameDates)
  return (await axios.get(lightningsUrl, {timeout: 30000})).data
}

function constructLightningsUrl(frameDates: Date[]): string {
  const [firstDate, secondData] = frameDates
  const frameInterval = secondData.getTime() - firstDate.getTime()
  const starttime = new Date(firstDate.getTime() - frameInterval)
  const endtime = frameDates[frameDates.length - 1]
  const lightningsUrl = new URL(FEATURE_URL.toString())
  lightningsUrl.searchParams.set('starttime', starttime.toISOString())
  lightningsUrl.searchParams.set('endtime', endtime.toISOString())
  return lightningsUrl.toString()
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
          }
        }
      }
    }
  }
}

function extractLocationsAndTimes(wfsResponse: WFSResponse): Lightning[] {
  if (!wfsResponse.FeatureCollection?.member) {
    // No lightnings observed in this collection period
    return []
  }

  const {positions} = wfsResponse.FeatureCollection.member.GridSeriesObservation.result.MultiPointCoverage.domainSet.SimpleMultiPoint
  return positions
    .split('\n')
    .map(pos => {
      const [lat, lon, seconds] = pos.trim().split(' ')
      return {
        location: [parseFloat(lon), parseFloat(lat)] as [number, number],
        time: new Date(parseInt(seconds, 10) * 1000)
      }
    })
}

function lightningsOverlapFrames(lightnings: Lightning[], frameDates: Date[]): boolean {
  const firstFrame = frameDates[0].getTime()
  const lastFrame = frameDates[frameDates.length - 1].getTime()
  return lightnings.some(l => l.time.getTime() >= firstFrame && l.time.getTime() <= lastFrame)
}

function shiftLightningsToFrames(lightnings: Lightning[], frameDates: Date[]): Lightning[] {
  const firstFrame = frameDates[0].getTime()
  const lastFrame = frameDates[frameDates.length - 1].getTime()
  const frameSpan = lastFrame - firstFrame
  const minTime = lightnings.reduce((min, l) => Math.min(min, l.time.getTime()), Infinity)
  const maxTime = lightnings.reduce((max, l) => Math.max(max, l.time.getTime()), 0)
  const dataSpan = maxTime - minTime || 1
  return lightnings.map(l => ({
    location: l.location,
    time: new Date(firstFrame + (l.time.getTime() - minTime) / dataSpan * frameSpan)
  }))
}

function snapLightningsToFrames(lightnings: Lightning[], frameDates: Date[]): LightningCacheItem[] {
  return frameDates.map((frameDate, index) => ({
      timestamp: frameDate.toISOString(),
      locations: locationsAfterPreviousFrame(lightnings, frameDate, frameDates[index - 1])
    })
  )
}

function locationsAfterPreviousFrame(lightnings: Lightning[], currentTime: Date, previousTime: Date = new Date(0)): Array<[number, number]> {
  return lightnings
    .filter(l => l.time > previousTime && l.time <= currentTime)
    .map(f => f.location)
}
