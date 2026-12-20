import type {AxiosRequestConfig} from 'axios'

export interface WMSRequestParams {
  service: string
  version: string
  request: string
  format: string
  bbox: string
  srs: string
  width: number
  height: number
  layers: string
  styles: string
  transparent: boolean
  time: string
}

export interface WMSRequestConfig extends AxiosRequestConfig<unknown, WMSRequestParams> {
  url: string
  responseType: 'arraybuffer'
  timeout: number
  params: WMSRequestParams
}

export interface ImageCacheItem {
  timestamp: string
}

export interface LightningCacheItem {
  timestamp: string
  locations: Array<[number, number]>
}

export interface FrameResponse {
  image: string
  lightnings: Array<[number, number]>
  timestamp: string
}

export interface Lightning {
  location: [number, number]
  time: Date
}

export interface RadarFrameRequest {
  requestConfig: WMSRequestConfig
  coverageRequestConfig: WMSRequestConfig
  timestamp: string
}

// [longitude, latitude, wind speed (m/s), direction the wind blows from (degrees clockwise from north)]
export type WindObservation = [number, number, number, number]

export interface WindCacheItem {
  time: number
  observations: WindObservation[]
}

export interface WindFrameResponse {
  timestamp: string
  wind: WindObservation[]
}
