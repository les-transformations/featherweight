import { mergeFontUsage } from './fontInventory'
import { neededFonts } from './fontStops'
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

/** The pages each font goes into the PDF on, by their place in it */
export function pagesOfFamilies(
  pages: readonly FrameItem[],
  scans: Scans
): ReadonlyMap<string, number[]> {
  const found = new Map<string, number[]>()
  pages.forEach((page, index) => {
    const scan = scans.get(page.id)
    if (scan === undefined) return
    const families = neededFonts(scan.fonts, scan.textRejects).map((font) => font.family)
    for (const family of new Set(families)) {
      found.set(family, [...(found.get(family) ?? []), index + 1])
    }
  })
  return found
}

export function imageCount(scan: PageScan): number {
  return new Set(scan.images.map((usage) => usage.imageHash)).size
}
