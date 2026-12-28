import { fontKey } from '../lib/fontInventory'
import { isBlank } from '../lib/ignorable'
import {
  PageTarget,
  PdfPart,
  Reason,
  Settings,
  TextRunSource,
  TMP_MARK_KEY,
  TMP_NODE_NAME
} from '../lib/types'
import { withTimeout } from '../lib/withTimeout'
import { ImageManySender, ImageRequestSender, OriginalSink, shrinkImages } from './images'
import { ExportableNode, isExportable } from './selection'
import { isTemporary, markTemporary } from './temporary'
import {
  addSamples,
  collectTextNodes,
  detachInstances,
  restoreDetachedText,
  extractText,
  forgetSamples,
  hideTextGlyphs,
  isOffPage,
  pageLinksOf,
  textInReadingOrder,
  screenTextNode,
  TextCandidate
} from './text'
import { TextPlanCache } from './textPlan'

const EXPORT_TIMEOUT_MS = 30_000

const OFFSCREEN_X = 100_000
const OFFSCREEN_STEP = 10_000

export type FrameResult =
  { ok: true; part: PdfPart } | { ok: false; id: string; name: string; reason: Reason }

export type FrameContext = {
  settings: Settings
  sendResizeRequest: ImageRequestSender
  sendResizeManyRequest?: ImageManySender
  keepOriginal?: OriginalSink
  onImageProgress: (current: number, total: number) => void
  validateText: (sources: TextRunSource[]) => Promise<{
    eligible: string[]
    rejected: Array<{ nodeId: string; reason: Reason }>
  }>
  isCancelled: () => boolean
  /** The pages of this export */
  order?: readonly string[]
  /** Fonts the user chose to export as outlines, as fontKey */
  outlineFonts?: ReadonlySet<string>
}

export async function exportFrame(
  id: string,
  index: number,
  context: FrameContext
): Promise<FrameResult> {
  const node = await figma.getNodeByIdAsync(id)

  if (node === null) {
    return { ok: false, id, name: id, reason: { code: 'exporter.nodeGone' } }
  }
  if (!isExportable(node)) {
    return {
      ok: false,
      id,
      name: node.name,
      reason: { code: 'exporter.badType', params: { type: node.type } }
    }
  }

  let clone: ExportableNode | null = null
  try {
    let current = node.clone() as ExportableNode
    clone = current
    markTemporary(current)
    parkOffscreen(current, index)
    current = detachInstances(current) as ExportableNode
    clone = current
    markTemporary(current)
    await restoreDetachedText(current, node)

    const images = await shrinkImages(
      current,
      context.settings,
      context.sendResizeRequest,
      context.onImageProgress,
      context.isCancelled,
      context.keepOriginal,
      context.settings.cropToVisible ? context.sendResizeManyRequest : undefined
    )
    if (context.isCancelled()) return cancelledFrame(id, node.name)

    const text = context.settings.embedText
      ? await prepareText(
          current,
          node,
          context,
          // A plain export has no second pass, so retaining its SVG strings only wastes memory.
          context.settings.fitToSize ? id : undefined
        )
      : {
          sources: [] as TextRunSource[],
          leftover: undefined,
          pageLinks: undefined,
          fallbacks: [] as Array<{ nodeId: string; reason: Reason }>
        }
    if (context.isCancelled()) return cancelledFrame(id, node.name)

    const bytes = await withTimeout(
      current.exportAsync({ format: 'PDF', contentsOnly: true }),
      EXPORT_TIMEOUT_MS,
      node.name
    )

    return {
      ok: true,
      part: {
        index,
        name: node.name,
        bytes,
        text: text.sources,
        ...(text.leftover === undefined ? {} : { leftover: text.leftover }),
        ...(text.pageLinks === undefined ? {} : { pageLinks: text.pageLinks }),
        stats: {
          imagesProcessed: images.processed,
          imagesCropped: images.cropped,
          imagesRecovered: images.recovered,
          imageHashes: images.seen,
          bytesBefore: images.bytesBefore,
          bytesAfter: images.bytesAfter,
          bytesUntouched: images.bytesUntouched,
          fallbacks: text.fallbacks,
          imageWarnings: images.warnings.map((reason) => ({ nodeId: id, reason }))
        }
      }
    }
  } catch (error) {
    return {
      ok: false,
      id,
      name: node.name,
      reason: {
        code: 'reason.raw',
        params: { message: error instanceof Error ? error.message : String(error) }
      }
    }
  } finally {
    if (clone !== null) {
      try {
        if (!clone.removed) clone.remove()
      } catch {
        // Already gone. The next start removes any copy left behind
      }
    }
  }
}

function cancelledFrame(id: string, name: string): FrameResult {
  return { ok: false, id, name, reason: { code: 'main.cancelled' } }
}

function parkOffscreen(clone: ExportableNode, index: number): void {
  try {
    figma.currentPage.appendChild(clone)
    clone.x = OFFSCREEN_X + index * OFFSCREEN_STEP
  } catch {
    // The copy can stay where Figma put it
  }
}

async function prepareText(
  clone: ExportableNode,
  original: ExportableNode,
  context: FrameContext,
  planKey?: string
): Promise<{
  sources: TextRunSource[]
  leftover: number[]
  pageLinks: Record<string, PageTarget>
  fallbacks: Array<{ nodeId: string; reason: Reason }>
}> {
  const cloneTexts = collectTextNodes(clone)
  const pageLinks = await pageLinksOf(cloneTexts, context.order ?? [])
  const originalTexts = collectTextNodes(original)
  const originalIds = originalTexts.map((node) => node.id)

  if (planKey !== undefined) {
    const known = textPlans.get(planKey, originalIds, cloneTexts.length)
    if (known !== undefined) {
      for (const index of known.hidden) hideTextGlyphs(cloneTexts[index])
      return {
        sources: [...known.sources],
        leftover: [...known.leftover],
        pageLinks,
        fallbacks: [...known.fallbacks]
      }
    }
  }

  const places = new Map(textInReadingOrder(clone).map((node, place) => [node, place]))
  const placeOf = (index: number): number => places.get(cloneTexts[index]) ?? cloneTexts.length
  /** Figma labels every text layer that has something to read */
  const leftoverWithout = (hidden: readonly number[]): number[] =>
    cloneTexts
      .map((_, index) => index)
      .filter((index) => !hidden.includes(index) && cloneTexts[index].characters.trim() !== '')
      .map(placeOf)
      .sort((a, b) => a - b)

  const fallbacks: Array<{ nodeId: string; reason: Reason }> = []
  const candidates: Array<{ index: number; candidate: TextCandidate }> = []
  const hidden: number[] = []

  for (let index = 0; index < cloneTexts.length; index += 1) {
    const node = cloneTexts[index]
    const reportId = originalTexts[index]?.id ?? node.id

    if (isOffPage(node, clone)) {
      hideTextGlyphs(node)
      hidden.push(index)
      continue
    }

    if (isBlank(node.characters)) continue

    const screened = screenTextNode(node, clone)
    if (!screened.ok) {
      fallbacks.push({ nodeId: reportId, reason: screened.reason })
      continue
    }

    const outlined = chosenOutline(node, context.outlineFonts)
    if (outlined !== null) {
      fallbacks.push({ nodeId: reportId, reason: outlined })
      continue
    }

    const extracted = await extractText(node, clone)
    if ('failed' in extracted) {
      fallbacks.push({ nodeId: reportId, reason: extracted.failed })
      continue
    }
    extracted.source.nodeId = reportId
    extracted.source.order = placeOf(index)
    candidates.push({ index, candidate: extracted })
  }

  if (candidates.length === 0) {
    const leftover = leftoverWithout(hidden)
    if (planKey !== undefined)
      textPlans.set(planKey, {
        originalIds,
        cloneCount: cloneTexts.length,
        hidden,
        sources: [],
        leftover,
        fallbacks
      })
    return { sources: [], leftover, pageLinks, fallbacks }
  }

  await addSamples(candidates.map(({ candidate }) => candidate))
  const verdict = await context.validateText(candidates.map(({ candidate }) => candidate.source))
  fallbacks.push(...verdict.rejected)

  const approved = new Set(verdict.eligible)
  const sources: TextRunSource[] = []
  for (const { index, candidate } of candidates) {
    if (!approved.has(candidate.source.nodeId)) continue
    hideTextGlyphs(candidate.node)
    delete candidate.source.sample
    sources.push(candidate.source)
    hidden.push(index)
  }
  const leftover = leftoverWithout(hidden)

  if (planKey !== undefined)
    textPlans.set(planKey, {
      originalIds,
      cloneCount: cloneTexts.length,
      hidden,
      sources,
      leftover,
      fallbacks
    })
  return { sources, leftover, pageLinks, fallbacks }
}

function chosenOutline(node: TextNode, fonts: ReadonlySet<string> | undefined): Reason | null {
  if (fonts === undefined || fonts.size === 0) return null
  for (const { fontName, characters } of node.getStyledTextSegments(['fontName'])) {
    if (!isBlank(characters) && fonts.has(fontKey(fontName))) {
      const { family, style } = fontName
      return { code: 'reject.outlineChosen', params: { family, style } }
    }
  }
  return null
}

const textPlans = new TextPlanCache()

/** Text decisions are valid only while repeated passes of one export are in progress. */
export function forgetTextPlans(): void {
  textPlans.clear()
  forgetSamples()
}

export function removeLeftoverClones(): number {
  let removed = 0
  try {
    const marked = figma.currentPage.findAllWithCriteria({ pluginData: { keys: [TMP_MARK_KEY] } })
    const legacy = figma.currentPage.children.filter(
      (node) => node.name === TMP_NODE_NAME && !isTemporary(node) && node.x >= OFFSCREEN_X
    )
    for (const node of [...marked, ...legacy]) {
      try {
        if (node.removed) continue
        node.remove()
        removed += 1
      } catch {
        // This one is already gone, so go on to the next
      }
    }
  } catch {
    // Clean-up only, so the next start tries again
  }
  return removed
}
