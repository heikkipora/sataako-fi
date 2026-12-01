import axios from 'axios'
import sharp from 'sharp'
import type {WMSRequestConfig} from './types.ts'

sharp.cache(false)
sharp.concurrency(1)

// Color of the areas without radar measurements in the coverage image
const COVERAGE_OUTSIDE_COLOR = 0xdddddd
const MIN_OUTSIDE_AREA_PIXELS = 500

export async function fetchPostProcessedRadarFrame(requestConfig: WMSRequestConfig, coverageRequestConfig: WMSRequestConfig, targetFilename: string): Promise<boolean> {
  const radarImage = await fetchPng(requestConfig)
  const coverageImage = radarImage && await fetchPng(coverageRequestConfig)
  if (!radarImage || !coverageImage) {
    // Typically an XML error message ("Could not find a match for "time" value: "<timestamp>") for
    // a time value that does not yet have radar data available.
    return true
  }
  await processImage(radarImage, coverageImage, targetFilename)
  return false
}

async function fetchPng(requestConfig: WMSRequestConfig): Promise<Buffer | null> {
  const {data, headers} = await axios(requestConfig)
  return headers['content-type'] === 'image/png' ? data : null
}

async function processImage(radarImage: Buffer, coverageImage: Buffer, targetFilename: string): Promise<void> {
  const {data, info} = await sharp(coverageImage)
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true})

  const edgeImage = await generateEdgeImage(data, info.width, info.height)

  await sharp(radarImage)
    .ensureAlpha()
    .composite([{input: edgeImage}])
    .webp({nearLossless: true})
    .toFile(`${targetFilename}.webp`)
}

// Marks the pixels without radar measurements. Small specks of missing data inside the radar
// coverage (filtered out measurements) are ignored so that they do not get an edge line around them.
function detectOutsideArea(data: Buffer, width: number, height: number): Uint8Array {
  const isOutside = new Uint8Array(width * height)
  for (let idx = 0; idx < isOutside.length; idx++) {
    const i = idx * 4
    if ((data[i] << 16 | data[i + 1] << 8 | data[i + 2]) === COVERAGE_OUTSIDE_COLOR) {
      isOutside[idx] = 1
    }
  }

  const visited = new Uint8Array(width * height)
  for (let start = 0; start < isOutside.length; start++) {
    if (!isOutside[start] || visited[start]) continue

    const area = [start]
    visited[start] = 1
    for (let n = 0; n < area.length; n++) {
      const idx = area[n]
      const x = idx % width
      if (x > 0) visit(idx - 1)
      if (x < width - 1) visit(idx + 1)
      if (idx >= width) visit(idx - width)
      if (idx < isOutside.length - width) visit(idx + width)
    }

    if (area.length < MIN_OUTSIDE_AREA_PIXELS) {
      for (const idx of area) isOutside[idx] = 0
    }

    function visit(idx: number) {
      if (isOutside[idx] && !visited[idx]) {
        visited[idx] = 1
        area.push(idx)
      }
    }
  }
  return isOutside
}

async function generateEdgeImage(data: Buffer, width: number, height: number, edgeThickness: number = 2): Promise<Buffer> {
  const edgeData = Buffer.alloc(width * height * 4, 0)
  const isOutside = detectOutsideArea(data, width, height)

  // First pass: detect edge pixels
  const isEdgePixel = new Array(width * height).fill(false)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isOutside[y * width + x]) {
        // Check 8-connected neighbors
        let hasInsideNeighbor = false
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              if (!isOutside[ny * width + nx]) {
                hasInsideNeighbor = true
                break
              }
            }
          }
          if (hasInsideNeighbor) break
        }

        if (hasInsideNeighbor) {
          isEdgePixel[y * width + x] = true
        }
      }
    }
  }

  // Second pass: draw thick edges
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isEdgePixel[y * width + x]) {
        // Draw edge pixel and surrounding pixels within thickness radius
        for (let dy = -(edgeThickness - 1); dy <= (edgeThickness - 1); dy++) {
          for (let dx = -(edgeThickness - 1); dx <= (edgeThickness - 1); dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const i = (ny * width + nx) * 4
              edgeData[i] = 0       // R
              edgeData[i + 1] = 127 // G
              edgeData[i + 2] = 255 // B
              edgeData[i + 3] = 255 // A
            }
          }
        }
      }
    }
  }

  return sharp(edgeData, {raw: {width, height, channels: 4}})
    .png({compressionLevel: 0})
    .toBuffer()
}
