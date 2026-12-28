import { PixelSize } from './imageDensity'
import { ImageUsage } from './types'

/**
 * Figma shows the pixels of an enlarged picture as crisp squares, which is what a QR code or pixel art needs.
 * In a PDF they turn soft: Figma stores every picture as a JPEG, which smears neighbouring pixels together, and
 * readers smooth what they enlarge. Drawing each pixel as a square of 8 or 16 first avoids both. A JPEG works in
 * squares of 8, so these stay exact and cost very little.
 */
const SMALL_EDGE = 128

export function enlargeFactor(size: PixelSize): number {
  const edge = Math.max(size.width, size.height)
  if (!(edge > 0) || edge > SMALL_EDGE) return 1
  return edge * 16 <= 1024 ? 16 : 8
}

/** Every pixel of the picture is shown at its own size or larger */
export function showsPixels(
  usage: Pick<ImageUsage, 'width' | 'height' | 'scaleMode' | 'crop' | 'tileScale'>,
  size: PixelSize
): boolean {
  if (usage.scaleMode === 'TILE') return (usage.tileScale ?? 1) >= 1
  const across = usage.width / (size.width * (usage.crop?.x ?? 1))
  const down = usage.height / (size.height * (usage.crop?.y ?? 1))
  return (usage.scaleMode === 'FIT' ? Math.min(across, down) : Math.max(across, down)) >= 1
}
