import { Transform } from './imageTarget'

export type PixelSize = { width: number; height: number }

export function cropFractions(transform: Transform): { x: number; y: number } {
  const [[a, b], [c, d]] = transform
  return { x: clampFraction(Math.hypot(a, c)), y: clampFraction(Math.hypot(b, d)) }
}

function clampFraction(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  return Math.min(1, value)
}

export type Placement = {
  width: number
  height: number
  scaleMode: 'FILL' | 'FIT' | 'CROP' | 'TILE'
  crop?: { x: number; y: number }
}

export function neededLongEdge(place: Placement, source: PixelSize | null): number | null {
  if (place.scaleMode === 'TILE') return null
  if (source === null || source.width <= 0 || source.height <= 0) return null
  if (place.width <= 0 || place.height <= 0) return null

  const long = Math.max(source.width, source.height)

  if (place.scaleMode === 'CROP') {
    const crop = place.crop ?? { x: 1, y: 1 }
    const shownX = source.width * clampFraction(crop.x)
    const shownY = source.height * clampFraction(crop.y)
    if (shownX <= 0 || shownY <= 0) return null
    const k = Math.max(place.width / shownX, place.height / shownY)
    return Math.round(long * k)
  }

  const sx = place.width / source.width
  const sy = place.height / source.height
  const s = place.scaleMode === 'FILL' ? Math.max(sx, sy) : Math.min(sx, sy)
  return Math.round(long * s)
}
