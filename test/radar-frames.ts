import {describe, it} from 'node:test'
import assert from 'node:assert/strict'
import {generateRadarFrameTimestamps, wmsRequestForRadar, wmsRequestForRadarCoverage} from '../src/fmi-radar-frames.ts'

describe('FMI rain radar wms request generator', () => {
  it('Should generate a set of frame timestamps in five-minute intervals', () => {
    const timestamps = generateRadarFrameTimestamps(6, new Date('2020-07-17T16:15:00.100Z').getTime())
    assert.deepStrictEqual(timestamps, [
      '2020-07-17T15:50:00.000Z',
      '2020-07-17T15:55:00.000Z',
      '2020-07-17T16:00:00.000Z',
      '2020-07-17T16:05:00.000Z',
      '2020-07-17T16:10:00.000Z',
      '2020-07-17T16:15:00.000Z'
    ])
  })

  it('Should generate axios wms request config for a specified radar frame', () => {
    const config = wmsRequestForRadar('2020-07-17T16:20:00.000Z')
    assert.deepStrictEqual(config, {
      url: 'https://openwms.fmi.fi/geoserver/Radar/wms',
      responseType: 'arraybuffer',
      timeout: 30000,
      params: {
        service: 'WMS',
        version: '1.1.1',
        request: 'GetMap',
        format: 'image/png',
        bbox: '1870167.4453269963,7914982.684813887,3873918.27960592,11334231.572082143',
        srs: 'EPSG:3857',
        width: 1482,
        height: 2529,
        layers: 'Radar:radar_finland_cappi_rate',
        styles: 'radar_rainrate_logaritmic',
        transparent: true,
        time: '2020-07-17T16:20:00.000Z'
      }
    })
  })

  it('Should generate matching wms request config for the radar coverage of a frame', () => {
    const radarConfig = wmsRequestForRadar('2020-07-17T16:20:00.000Z')
    const coverageConfig = wmsRequestForRadarCoverage('2020-07-17T16:20:00.000Z')
    assert.deepStrictEqual(coverageConfig, {
      ...radarConfig,
      params: {
        ...radarConfig.params,
        styles: 'radar_acrr_1-24h_nodata_fi',
        transparent: false
      }
    })
  })
})
