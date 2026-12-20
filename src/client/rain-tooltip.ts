import type {Map as MapLibreMap} from 'maplibre-gl'
import {formatRainRate, imagePixelForLngLat, rainRateFromPixel} from './rain-rate'
import type {GeoExtent} from './rain-rate'

const OFFSET_PX = 14
// Flip the tooltip to the other side of the pointer this close to the right / bottom edge of the map
const FLIP_MARGIN_X_PX = 140
const FLIP_MARGIN_Y_PX = 60
const MAX_LOADED_IMAGES = 3

export interface RainTooltip {
  setFrameUrl: (url: string) => void
}

// Shows the rain rate under the mouse pointer, read from the pixels of the radar frame being displayed
export function addRainTooltip(map: MapLibreMap, extent: GeoExtent): RainTooltip {
  const element = document.createElement('div')
  element.className = 'rain-tooltip'
  element.hidden = true
  map.getCanvasContainer().appendChild(element)

  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d', {willReadFrequently: true})
  const images = new Map<string, HTMLImageElement>()
  let frameUrl: string | null = null
  let pointer: {x: number, y: number} | null = null

  // Touch screens have no pointer to show the tooltip next to
  if (context && window.matchMedia('(hover: hover)').matches) {
    map.on('mousemove', event => {
      pointer = event.point
      update()
    })
    map.on('mouseout', () => {
      pointer = null
      update()
    })
    map.on('move', update)
  }

  return {
    setFrameUrl(url: string) {
      frameUrl = url
      update()
    }
  }

  function update() {
    if (!pointer || !frameUrl) {
      element.hidden = true
      return
    }
    const image = loadedImage(frameUrl)
    if (!image) {
      // Keep the previous value until the image has loaded
      return
    }

    const {lng, lat} = map.unproject([pointer.x, pointer.y])
    const pixel = imagePixelForLngLat(lng, lat, extent, image.naturalWidth, image.naturalHeight)
    const rainRate = pixel && rainRateFromPixel(readPixel(image, pixel.x, pixel.y))
    if (rainRate === null) {
      element.hidden = true
      return
    }

    const container = map.getContainer()
    const offsetX = pointer.x > container.clientWidth - FLIP_MARGIN_X_PX ? `calc(-100% - ${OFFSET_PX}px)` : `${OFFSET_PX}px`
    const offsetY = pointer.y > container.clientHeight - FLIP_MARGIN_Y_PX ? `calc(-100% - ${OFFSET_PX}px)` : `${OFFSET_PX}px`
    element.textContent = formatRainRate(rainRate)
    element.style.transform = `translate(${pointer.x}px, ${pointer.y}px) translate(${offsetX}, ${offsetY})`
    element.hidden = false
  }

  function loadedImage(url: string): HTMLImageElement | null {
    let image = images.get(url)
    if (!image) {
      image = new Image()
      image.crossOrigin = 'anonymous'
      image.onload = update
      image.src = url
      images.set(url, image)
      if (images.size > MAX_LOADED_IMAGES) {
        images.delete(images.keys().next().value!)
      }
    }
    return image.complete && image.naturalWidth > 0 ? image : null
  }

  function readPixel(image: HTMLImageElement, x: number, y: number): Uint8ClampedArray {
    context!.clearRect(0, 0, 1, 1)
    context!.drawImage(image, x, y, 1, 1, 0, 0, 1, 1)
    return context!.getImageData(0, 0, 1, 1).data
  }
}
