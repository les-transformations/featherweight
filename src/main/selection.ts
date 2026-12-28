import { aggregateFontUsage, sampleCodePoints } from '../lib/fontInventory'
import { Rect } from '../lib/clipRect'
import { isBlank } from '../lib/ignorable'
import { PixelSize } from '../lib/imageDensity'
import { transformScale } from '../lib/imageTarget'
import { PageScan, RawFontSegment } from '../lib/types'
import { clipFor, imageUsagesOf } from './images'
import { knownSize, persistEdgeCache, readSize, rememberSize } from './imageSize'
import { isTemporary } from './temporary'
import { isOffPage, screenTextNode } from './text'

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

/** Sharp enough for the page shown while exporting, on a screen with double pixels */
const THUMB_LONG_EDGE = 320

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

/** The selected frames, and the ones in a selected section or row of slides */
export function selectedPages(): ExportableNode[] {
  return expandContainers(figma.currentPage.selection)
}

/**
 * Every frame that lies on the Figma page itself or in a section of it. Hidden ones stay out, and so do loose
 * components and groups, which are rarely meant as pages. Those can still be added by selecting them.
 */
export function framesOnCanvas(): ExportableNode[] {
  if (figma.editorType === 'slides') {
    return figma.currentPage
      .findAllWithCriteria({ types: ['SLIDE'] })
      .filter((node) => !isTemporary(node)) as ExportableNode[]
  }

  const out: ExportableNode[] = []
  const look = (nodes: readonly SceneNode[]): void => {
    for (const node of nodes) {
      if (!node.visible || isTemporary(node)) continue
      if (node.type === 'FRAME') out.push(node)
      else if (node.type === 'SECTION') look(node.children)
    }
  }
  look(figma.currentPage.children)
  return out
}

const SLICE_MS = 8

function yieldToEditor(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export type ScannedPage = {
  scan: PageScan
  /** Every layer that was looked at, to tell later whether a deleted layer was on this page */
  inside: ReadonlySet<string>
}

/** Null when `isStale` turned true on the way */
export async function scanPage(
  node: ExportableNode,
  isStale: () => boolean
): Promise<ScannedPage | null> {
  const found = await scanNode(node, isStale)
  if (found === null) return null
  const scale = transformScale(node.absoluteTransform)
  return {
    scan: {
      id: node.id,
      longEdge: Math.max(node.width * scale.x, node.height * scale.y),
      images: found.images,
      textCount: found.textCount,
      fonts: aggregateFontUsage(found.fontSegments),
      textRejects: found.textRejects
    },
    inside: found.inside
  }
}

type Scan = Pick<PageScan, 'images' | 'textCount' | 'textRejects'> & {
  fontSegments: RawFontSegment[]
  inside: Set<string>
}

async function scanNode(root: ExportableNode, isStale: () => boolean): Promise<Scan | null> {
  const scan: Scan = {
    images: [],
    textCount: 0,
    fontSegments: [],
    textRejects: [],
    inside: new Set()
  }
  let since = Date.now()
  const stack: Array<{ node: SceneNode; clip: Rect | null }> = [
    { node: root, clip: clipFor(root, null) }
  ]

  while (stack.length > 0) {
    if (Date.now() - since >= SLICE_MS) {
      await yieldToEditor()
      if (isStale()) return null
      since = Date.now()
    }

    const { node: current, clip } = stack.pop() as { node: SceneNode; clip: Rect | null }
    if (current.visible === false) continue
    scan.inside.add(current.id)

    if (current.type === 'TEXT' && !isBlank(current.characters) && !isOffPage(current, root)) {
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
      if (isBlank(segment.characters)) continue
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
  nodes: readonly ExportableNode[]
): Promise<Array<{ id: string; thumb: Uint8Array }>> {
  const thumbs = await Promise.all(nodes.map(renderThumb))
  return nodes.flatMap((node, index) => {
    const thumb = thumbs[index]
    return thumb === null ? [] : [{ id: node.id, thumb }]
  })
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
