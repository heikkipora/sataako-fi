import {describe, it} from 'node:test'
import assert from 'node:assert/strict'
import {formatRainRate, imagePixelForLngLat, rainRateFromPixel} from '../src/client/rain-rate.ts'
import {GEO_EXTENT, WMS_IMAGE_HEIGHT, WMS_IMAGE_WIDTH} from '../src/fmi-radar-frames.ts'

describe('Rain rate under the pointer', () => {
  it('Should have no rain rate for transparent pixels and the radar coverage edge line', () => {
    assert.equal(rainRateFromPixel([0, 0, 0, 0]), null)
    assert.equal(rainRateFromPixel([0, 127, 255, 255]), null)
  })

  it('Should map the colors of the WMS style to rain rates', () => {
    assert.equal(rainRateFromPixel([0x83, 0xc6, 0xd4, 255]), 0.05)
    assert.equal(rainRateFromPixel([0xff, 0xff, 0x87, 255]), 1)
    assert.equal(rainRateFromPixel([0xff, 0x00, 0xee, 255]), 40)
  })

  it('Should interpolate rain rates between the colors of the WMS style', () => {
    assert.equal(rainRateFromPixel([0xec, 0x00, 0x00, 255]), 8.75)
    assert.equal(rainRateFromPixel([0xec, 0x03, 0x02, 255]), 8.75)
  })

  it('Should map semi-transparent pixels to rain rates below the scale', () => {
    const rainRate = rainRateFromPixel([0xf7, 0xfb, 0xfc, 51])
    assert.equal(rainRate, 0.01)
  })

  it('Should format rain rates', () => {
    assert.equal(formatRainRate(0.01), 'alle 0,05 mm/h')
    assert.equal(formatRainRate(0.123), '0,12 mm/h')
    assert.equal(formatRainRate(3.75), '3,8 mm/h')
    assert.equal(formatRainRate(17.4), '17 mm/h')
    assert.equal(formatRainRate(40), 'yli 40 mm/h')
  })

  it('Should locate the pixel of a radar frame at a location', () => {
    const pixelAt = (lng: number, lat: number) => imagePixelForLngLat(lng, lat, GEO_EXTENT, WMS_IMAGE_WIDTH, WMS_IMAGE_HEIGHT)
    assert.deepEqual(pixelAt(GEO_EXTENT.minLng, GEO_EXTENT.maxLat), {x: 0, y: 0})
    assert.deepEqual(pixelAt(25.8, 70.8), {x: 741, y: 0})
    assert.deepEqual(pixelAt(34.79, 57.76), {x: 1481, y: 2527})
    assert.equal(pixelAt(16.7, 60), null)
    assert.equal(pixelAt(25, 57.7), null)
  })
})
