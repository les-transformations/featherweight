import { mergeFontUsage } from './fontInventory'
import { PixelSize } from './imageDensity'
import { FontUsage, FrameItem, PageScan, Preflight } from './types'

export type Scans = ReadonlyMap<string, PageScan>

/** Only what is on these pages. Null while one of them is still being read */
export function preflightOf(
  pages: readonly FrameItem[],
  scans: Scans,
  imageSizes: Record<string, PixelSize>
): Preflight | null {
  const found: PageScan[] = []
  for (const page of pages) {
    const scan = scans.get(page.id)
    if (scan === undefined) return null
    found.push(scan)
  }

  const imageEdges: Record<string, number> = {}
  for (const [hash, size] of Object.entries(imageSizes)) {
    imageEdges[hash] = Math.max(size.width, size.height)
  }
  return {
    frames: found.map(({ id, longEdge, images }) => ({ id, longEdge, images })),
    imageEdges,
    imageSizes,
    textRejects: found.flatMap((scan) => scan.textRejects)
  }
}

export function fontsOf(pages: readonly FrameItem[], scans: Scans): FontUsage[] {
  return mergeFontUsage(pages.map((page) => scans.get(page.id)?.fonts ?? []))
}

export function imageCount(scan: PageScan): number {
  return new Set(scan.images.map((usage) => usage.imageHash)).size
}
