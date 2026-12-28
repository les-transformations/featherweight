import { PixelSize } from '../lib/imageDensity'
import { withTimeout } from '../lib/withTimeout'
import { imageDimensions } from '../lib/imageHeader'

const edgeCache = new Map<string, PixelSize>()
const EDGE_CACHE_KEY = 'imageSizes2'
const LEGACY_EDGE_KEYS = ['imageEdges', 'imageSizes']
const EDGE_CACHE_CAP = 3000
let dirty = false

export async function loadEdgeCache(): Promise<void> {
  try {
    for (const key of LEGACY_EDGE_KEYS)
      void figma.clientStorage.deleteAsync(key).catch(() => undefined)
    const stored = (await figma.clientStorage.getAsync(EDGE_CACHE_KEY)) as
      Record<string, [number, number]> | undefined
    if (stored === undefined) return
    for (const [hash, size] of Object.entries(stored)) {
      if (!Array.isArray(size) || size.length !== 2) continue
      const [width, height] = size
      if (width > 0 && height > 0 && !edgeCache.has(hash)) edgeCache.set(hash, { width, height })
    }
  } catch {
    // No saved sizes, so they are read again
  }
}

export async function persistEdgeCache(): Promise<void> {
  if (!dirty) return
  dirty = false
  const entries = [...edgeCache.entries()]
    .slice(-EDGE_CACHE_CAP)
    .map(([hash, size]) => [hash, [size.width, size.height]] as const)
  try {
    await figma.clientStorage.setAsync(EDGE_CACHE_KEY, Object.fromEntries(entries))
  } catch {
    dirty = true
  }
}

export function knownSize(hash: string): PixelSize | undefined {
  return edgeCache.get(hash)
}

export function knownEdge(hash: string): number | undefined {
  const size = edgeCache.get(hash)
  return size === undefined ? undefined : Math.max(size.width, size.height)
}

export function rememberSize(hash: string, size: PixelSize): void {
  const had = edgeCache.get(hash)
  if (had !== undefined && had.width === size.width && had.height === size.height) return
  edgeCache.set(hash, size)
  dirty = true
}

const READ_TIMEOUT_MS = 20_000

export async function readSize(image: Image, bytes?: Uint8Array): Promise<PixelSize | null> {
  try {
    const size = imageDimensions(
      bytes ?? (await withTimeout(image.getBytesAsync(), READ_TIMEOUT_MS, 'image'))
    )
    if (size !== null) return size
  } catch {
    // Figma can still give the size below
  }
  try {
    return await withTimeout(image.getSizeAsync(), READ_TIMEOUT_MS, 'image')
  } catch {
    return null
  }
}
