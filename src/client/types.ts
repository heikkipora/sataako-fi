export interface Frame {
  image: string
  lightnings: Array<[number, number]>
  timestamp: string
}

export interface MapSettings {
  lng: number
  lat: number
  zoom: number
}

// [longitude, latitude, wind speed (m/s), direction the wind blows from (degrees clockwise from north)]
export type WindObservation = [number, number, number, number]

export interface WindFrame {
  timestamp: string
  wind: WindObservation[]
}
