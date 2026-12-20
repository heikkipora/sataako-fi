import {describe, it} from 'node:test'
import assert from 'node:assert/strict'
import {fetchWindObservations, parseWindObservations, windObservationsForFrame} from '../src/fmi-wind.ts'
import {interpolateWind, windGridLocations} from '../src/client/wind-field.ts'
import type {WindObservation} from '../src/types.ts'

const WFS_RESPONSE = `<?xml version="1.0" encoding="UTF-8"?>
<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:om="http://www.opengis.net/om/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:gmlcov="http://www.opengis.net/gmlcov/1.0" xmlns:omso="http://inspire.ec.europa.eu/schemas/omso/3.0">
  <wfs:member>
    <omso:GridSeriesObservation>
      <om:result>
        <gmlcov:MultiPointCoverage>
          <gml:domainSet>
            <gmlcov:SimpleMultiPoint>
              <gmlcov:positions>
                60.30373 25.54916  1797780000
                60.30373 25.54916  1797780600
                60.12735 19.90038  1797780000
                60.12735 19.90038  1797780600
                </gmlcov:positions>
            </gmlcov:SimpleMultiPoint>
          </gml:domainSet>
          <gml:rangeSet>
            <gml:DataBlock>
              <gml:rangeParameters/>
              <gml:doubleOrNilReasonTupleList>
                3.0 166.0
                3.2 168.0
                2.6 212.0
                NaN NaN
                </gml:doubleOrNilReasonTupleList>
            </gml:DataBlock>
          </gml:rangeSet>
        </gmlcov:MultiPointCoverage>
      </om:result>
    </omso:GridSeriesObservation>
  </wfs:member>
</wfs:FeatureCollection>`

describe('FMI wind observations', () => {
  it('Should group observations by time and leave out stations without a measurement', () => {
    assert.deepStrictEqual(parseWindObservations(WFS_RESPONSE), [
      {time: 1797780000000, observations: [[25.54916, 60.30373, 3, 166], [19.90038, 60.12735, 2.6, 212]]},
      {time: 1797780600000, observations: [[25.54916, 60.30373, 3.2, 168]]}
    ])
  })

  it('Should not fail on a response without observations', () => {
    assert.deepStrictEqual(parseWindObservations('<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0"/>'), [])
  })

  it('Should pick the latest observations made by the time of a radar frame', () => {
    const cache = parseWindObservations(WFS_RESPONSE)
    assert.equal(windObservationsForFrame(cache, new Date(1797780000000)).length, 2)
    assert.equal(windObservationsForFrame(cache, new Date(1797780300000)).length, 2)
    assert.equal(windObservationsForFrame(cache, new Date(1797780600000)).length, 1)
    assert.equal(windObservationsForFrame(cache, new Date(1797779700000)).length, 0)
    assert.equal(windObservationsForFrame(cache, new Date(1797784200000)).length, 0)
  })

  it('Should find wind observations from FMI API', async () => {
    const endtime = new Date(Date.now() - 30 * 60 * 1000)
    const starttime = new Date(endtime.getTime() - 20 * 60 * 1000)
    const items = await fetchWindObservations(starttime, endtime)
    assert.ok(items.length >= 2)
    for (const {time, observations} of items) {
      assert.equal(time % (10 * 60 * 1000), 0)
      assert.ok(observations.length > 50)
      for (const [lng, lat, speed, direction] of observations) {
        assert.ok(lng > 16.8 && lng < 34.8 && lat > 57.75 && lat < 70.8)
        assert.ok(speed >= 0 && speed < 100)
        assert.ok(direction >= 0 && direction <= 360)
      }
    }
  })
})

describe('Wind field', () => {
  it('Should point to where the wind blows to at a station', () => {
    const wind = interpolateWind([[25, 60, 5, 270]], 25, 60)
    assert.equal(wind?.speed.toFixed(3), '5.000')
    assert.equal(wind?.bearing.toFixed(3), '90.000')
  })

  it('Should average the wind vectors of equally distant stations', () => {
    const observations: WindObservation[] = [[24, 60, 4, 180], [26, 60, 4, 270]]
    const wind = interpolateWind(observations, 25, 60)
    assert.equal(wind?.speed.toFixed(3), (4 / Math.SQRT2).toFixed(3))
    assert.equal(wind?.bearing.toFixed(3), '45.000')
  })

  it('Should weight closer stations more', () => {
    const observations: WindObservation[] = [[24.9, 60, 10, 180], [26, 60, 2, 180]]
    const speed = interpolateWind(observations, 25, 60)?.speed
    assert.ok(speed && speed > 9.5 && speed < 10)
  })

  it('Should not estimate wind far away from the stations', () => {
    assert.equal(interpolateWind([[25, 60, 5, 270]], 25, 62), null)
    assert.equal(interpolateWind([], 25, 60), null)
  })

  it('Should place the grid in the same locations regardless of the bounds', () => {
    const helsinki = windGridLocations({west: 24, south: 60, east: 26, north: 61}, 7.4, 44)
    const wider = windGridLocations({west: 23, south: 59.5, east: 27, north: 61.5}, 7.9, 44)
    assert.ok(helsinki.length > 20)
    for (const location of helsinki) {
      assert.ok(location.lng >= 24 && location.lng <= 26 && location.lat >= 60 && location.lat <= 61)
      assert.ok(wider.some(({lng, lat}) => Math.abs(lng - location.lng) < 1e-9 && Math.abs(lat - location.lat) < 1e-9))
    }
    const spacingLng = helsinki[1].lng - helsinki[0].lng
    assert.equal(spacingLng.toFixed(6), (44 / (512 * 2 ** 7) * 360).toFixed(6))
  })
})
