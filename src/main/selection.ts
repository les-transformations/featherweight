import { aggregateFontUsage, sampleCodePoints } from '../lib/fontInventory'
import { Rect } from '../lib/clipRect'
import { PixelSize } from '../lib/imageDensity'
import { transformScale } from '../lib/imageTarget'
import { FontUsage, FrameItem, PreflightFrame, RawFontSegment, TextReject } from '../lib/types'
import { clipFor, imageUsagesOf } from './images'
import { knownSize, persistEdgeCache, readSize, rememberSize } from './imageSize'
import { isTemporary } from './temporary'
import { screenTextNode } from './text'

const EXPORTABLE_TYPES = [
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET',
  'INSTANCE',
  'SECTION',
  'GROUP',
  'SLIDE'
] as const

type ExportableType = (typeof EXPORTABLE_TYPES)[number]

export type ExportableNode = SceneNode & { type: ExportableType }

const THUMB_LONG_EDGE = 160
const THUMB_CONCURRENCY = 6

export function isExportable(node: BaseNode): node is ExportableNode {
  return (EXPORTABLE_TYPES as readonly string[]).includes(node.type)
}

const CONTAINER_TYPES: readonly string[] = ['SECTION', 'SLIDE_ROW']

export function expandContainers(nodes: readonly SceneNode[]): ExportableNode[] {
  const out: ExportableNode[] = []
  const seen = new Set<string>()

  const push = (node: SceneNode): void => {
    if (isTemporary(node) || seen.has(node.id)) return
    if (CONTAINER_TYPES.includes(node.type) && 'children' in node) {
      const before = out.length
      for (const child of node.children) push(child)
      if (out.length > before) return
    }
    if (isExportable(node)) {
      seen.add(node.id)
      out.push(node)
    }
  }

  for (const node of nodes) push(node)
  return out
}

export function exportableSelection(): ExportableNode[] {
  const picked = expandContainers(figma.currentPage.selection)
  if (picked.length > 0) return picked

  if (figma.editorType === 'slides') {
    return figma.currentPage
      .findAllWithCriteria({ types: ['SLIDE'] })
      .filter((node) => !isTemporary(node)) as ExportableNode[]
  }
  return []
}

export type SelectionScan = {
  items: FrameItem[]
  fonts: FontUsage[]
  frames: PreflightFrame[]
  textRejects: TextReject[]
}

export function listItems(nodes: readonly ExportableNode[]): FrameItem[] {
  return nodes.map((node) => ({
    id: node.id,
    name: node.name,
    width: Math.round(node.width),
    height: Math.round(node.height),
    x: node.x,
    y: node.y,
    imageCount: 0,
    textCount: 0,
    layerIndex: layerIndexOf(node)
  }))
}

function layerIndexOf(node: SceneNode): number {
  const siblings = node.parent?.children
  if (siblings === undefined) return 0
  const index = siblings.indexOf(node)
  return index < 0 ? 0 : siblings.length - 1 - index
}

const SLICE_MS = 8

function yieldToEditor(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export async function scanSelection(
  nodes: readonly ExportableNode[],
  isStale: () => boolean
): Promise<SelectionScan | null> {
  const items: FrameItem[] = []
  const frames: PreflightFrame[] = []
  const segments: RawFontSegment[] = []
  const textRejects: TextReject[] = []
  const slice = { since: Date.now() }

  for (const node of nodes) {
    const scan = await scanNode(node, slice, isStale)
    if (scan === null) return null
    segments.push(...scan.fontSegments)
    textRejects.push(...scan.textRejects)

    items.push({
      id: node.id,
      name: node.name,
      width: Math.round(node.width),
      height: Math.round(node.height),
      x: node.x,
      y: node.y,
      layerIndex: layerIndexOf(node),
      imageCount: new Set(scan.images.map((usage) => usage.imageHash)).size,
      textCount: scan.textCount
    })

    const scale = transformScale(node.absoluteTransform)
    frames.push({
      id: node.id,
      longEdge: Math.max(node.width * scale.x, node.height * scale.y),
      images: scan.images
    })
  }

  return { items, fonts: aggregateFontUsage(segments), frames, textRejects }
}

type Scan = {
  images: PreflightFrame['images']
  textCount: number
  fontSegments: RawFontSegment[]
  textRejects: TextReject[]
}

async function scanNode(
  root: ExportableNode,
  slice: { since: number },
  isStale: () => boolean
): Promise<Scan | null> {
  const scan: Scan = { images: [], textCount: 0, fontSegments: [], textRejects: [] }
  const stack: Array<{ node: SceneNode; clip: Rect | null }> = [
    { node: root, clip: clipFor(root, null) }
  ]

  while (stack.length > 0) {
    if (Date.now() - slice.since >= SLICE_MS) {
      await yieldToEditor()
      if (isStale()) return null
      slice.since = Date.now()
    }

    const { node: current, clip } = stack.pop() as { node: SceneNode; clip: Rect | null }
    if (current.visible === false) continue

    if (current.type === 'TEXT' && current.characters !== '') {
      scan.textCount += 1
      collectFonts(current, scan.fontSegments)
      const screened = screenTextNode(current, root)
      if (!screened.ok) {
        scan.textRejects.push({ nodeId: current.id, name: current.name, reason: screened.reason })
      }
    }

    scan.images.push(...imageUsagesOf(current, clip))

    if ('children' in current) {
      const inner = clipFor(current, clip)
      for (let index = current.children.length - 1; index >= 0; index -= 1) {
        stack.push({ node: current.children[index], clip: inner })
      }
    }
  }

  return scan
}

const SEGMENT_CODE_POINT_CAP = 512

function collectFonts(node: TextNode, out: RawFontSegment[]): void {
  try {
    for (const segment of node.getStyledTextSegments(['fontName', 'fontSize'])) {
      out.push({
        family: segment.fontName.family,
        style: segment.fontName.style,
        nodeId: node.id,
        charCount: segment.characters.length,
        codePoints: sampleCodePoints(segment.characters, SEGMENT_CODE_POINT_CAP),
        fontSize: segment.fontSize
      })
    }
  } catch {
    // Text that cannot be read is left out of the font check
  }
}

const EDGE_PROGRESS_EVERY = 6

export async function imageEdges(
  hashes: Iterable<string>,
  isStale: () => boolean,
  onProgress?: (sizes: Record<string, PixelSize>) => void
): Promise<Record<string, PixelSize>> {
  const out: Record<string, PixelSize> = {}
  const missing: string[] = []

  for (const hash of new Set(hashes)) {
    const cached = knownSize(hash)
    if (cached !== undefined) out[hash] = cached
    else missing.push(hash)
  }

  if (missing.length === 0) return out
  onProgress?.({ ...out })

  let sinceProgress = 0
  for (const hash of missing) {
    if (isStale()) break
    const image = figma.getImageByHash(hash)
    if (image !== null) {
      const size = await readSize(image)
      if (size !== null) {
        rememberSize(hash, size)
        out[hash] = size
        sinceProgress += 1
        if (sinceProgress >= EDGE_PROGRESS_EVERY) {
          sinceProgress = 0
          onProgress?.({ ...out })
        }
      }
    }
    await yieldToEditor()
  }

  void persistEdgeCache()
  return out
}

export async function renderThumbs(
  nodes: readonly ExportableNode[],
  isStale: () => boolean,
  onBatch?: (batch: Array<{ id: string; thumb: Uint8Array }>) => void
): Promise<Array<{ id: string; thumb: Uint8Array }>> {
  const out: Array<{ id: string; thumb: Uint8Array }> = []

  for (let start = 0; start < nodes.length; start += THUMB_CONCURRENCY) {
    if (isStale()) break
    const chunk = nodes.slice(start, start + THUMB_CONCURRENCY)
    const thumbs = await Promise.all(chunk.map(renderThumb))
    if (isStale()) break
    const batch: Array<{ id: string; thumb: Uint8Array }> = []
    chunk.forEach((node, index) => {
      const thumb = thumbs[index]
      if (thumb !== null) batch.push({ id: node.id, thumb })
    })
    out.push(...batch)
    if (batch.length > 0 && onBatch !== undefined) onBatch(batch)
  }

  return out
}

async function renderThumb(node: ExportableNode): Promise<Uint8Array | null> {
  const longEdge = Math.max(node.width, node.height)
  if (longEdge <= 0) return null
  const scale = Math.min(1, THUMB_LONG_EDGE / longEdge)

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } })
    } catch (error) {
      if (attempt === 1) {
        console.warn(
          `[Featherweight] thumbnail failed: ${node.name} (${node.type}, ${Math.round(node.width)}×${Math.round(node.height)})`,
          error
        )
      }
    }
  }
  return null
}
