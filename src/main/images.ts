import { EMPTY_CLIP, intersect, Rect, visibleFraction } from '../lib/clipRect'
import { chooseCrop, CropPlan, frameImagePlan, pieceKey } from '../lib/imageCrop'
import { probeItemsFrom } from '../lib/imageProbe'
import { cropFractions, PixelSize } from '../lib/imageDensity'
import {
  ImagePlan,
  KEEP_BYTES_FLOOR,
  shouldShrink,
  settleDelayMs,
  Transform,
  transformScale
} from '../lib/imageTarget'
import {
  ImageProbeItem,
  ImageUsage,
  Reason,
  ResizeManyRequestPayload,
  ResizeManyResultPayload,
  ResizeRequestPayload,
  ResizeResultPayload,
  Settings
} from '../lib/types'
import { enlargeFactor, showsPixels } from '../lib/smallImages'
import { withTimeout } from '../lib/withTimeout'
import { knownEdge, knownSize, persistEdgeCache, readSize, rememberSize } from './imageSize'
import { awaitResponse, nextRequestId } from './bridge'

export type ImageStats = {
  processed: string[]
  cropped: string[]
  recovered: string[]
  bytesBefore: number
  bytesAfter: number
  bytesUntouched: number
  warnings: Reason[]
  seen: string[]
}

export type OriginalSink = (imageHash: string, bytes: Uint8Array) => void

const seenImages = new Map<string, { longEdge: number; bytes: number }>()

export function seenImageInfo(): ReadonlyMap<string, { longEdge: number; bytes: number }> {
  return seenImages
}

export function forgetSeenImages(): void {
  seenImages.clear()
}

type Replacement = {
  hash: string | null
  bytes: number
  mime: string
  originalBytes: number
}
const replacements = new Map<string, Replacement>()

type Piece = { hash: string; bytes: number; mime: string }
const pieces = new Map<string, Piece>()

export function forgetReplacements(): void {
  replacements.clear()
  pieces.clear()
}

function replacementKey(plan: ImagePlan, settings: Settings): string {
  return `${plan.imageHash}|${plan.targetLongEdge}|${settings.quality}|${settings.reencodeOpaquePng ? 1 : 0}`
}

export type ImageRequestSender = (payload: ResizeRequestPayload) => void
export type ImageManySender = (payload: ResizeManyRequestPayload) => void

type FillsNode = SceneNode & { fills: readonly Paint[] | typeof figma.mixed }

function hasFills(node: SceneNode): node is FillsNode {
  return 'fills' in node
}

const READY_TIMEOUT_MS = 20_000
const BYTES_TIMEOUT_MS = 20_000

function bytesOf(image: Image, hash: string): Promise<Uint8Array> {
  return withTimeout(image.getBytesAsync(), BYTES_TIMEOUT_MS, hash.slice(0, 8))
}

function knownSizes(usages: readonly ImageUsage[]): Record<string, PixelSize> {
  const out: Record<string, PixelSize> = {}
  for (const usage of usages) {
    if (out[usage.imageHash] !== undefined) continue
    const size = knownSize(usage.imageHash)
    if (size !== undefined) out[usage.imageHash] = size
  }
  return out
}

export function probeItemsOf(
  root: SceneNode,
  profile: { multiplier: number; maxEdge: number; minEdge: number },
  cropToVisible = true
): ImageProbeItem[] {
  const usages = collectImageUsages(root)
  return probeItemsFrom(
    usages,
    {
      multiplier: profile.multiplier as Settings['multiplier'],
      maxEdge: profile.maxEdge as Settings['maxEdge'],
      minEdge: profile.minEdge as Settings['minEdge']
    },
    knownSizes(usages),
    seenImages,
    cropToVisible
  )
}

export function imageUsagesOf(node: SceneNode, clip: Rect | null = null): ImageUsage[] {
  if (!hasFills(node) || !Array.isArray(node.fills)) return []

  const usages: ImageUsage[] = []
  let scale: { x: number; y: number } | null = null

  for (let index = 0; index < node.fills.length; index += 1) {
    const paint = node.fills[index]
    if (paint.type !== 'IMAGE' || paint.visible === false) continue
    if (paint.imageHash === null) continue
    scale ??= transformScale(node.absoluteTransform)
    const cropped = paint.scaleMode === 'CROP' && paint.imageTransform !== undefined
    usages.push({
      nodeId: node.id,
      imageHash: paint.imageHash,
      name: node.name,
      width: node.width * scale.x,
      height: node.height * scale.y,
      localSize: { width: node.width, height: node.height },
      scaleMode: paint.scaleMode,
      crop: cropped ? cropFractions(paint.imageTransform as Transform) : undefined,
      fillIndex: index,
      cropTransform: cropped ? (paint.imageTransform as Transform) : undefined,
      tileScale:
        paint.scaleMode === 'TILE'
          ? (paint.scalingFactor ?? 1) * Math.min(scale.x, scale.y)
          : undefined,
      paintRotation: paint.scaleMode === 'CROP' ? undefined : paint.rotation,
      visible: visibleIn(node, clip)
    })
  }

  return usages
}

function visibleIn(node: SceneNode, clip: Rect | null): number {
  if (clip === null) return 1
  const box = node.absoluteBoundingBox
  if (box === null) return 1
  return visibleFraction(box, clip)
}

export function clipFor(node: SceneNode, parentClip: Rect | null): Rect | null {
  if (!('clipsContent' in node) || node.clipsContent !== true) return parentClip
  const box = node.absoluteBoundingBox
  if (box === null) return parentClip
  return parentClip === null ? box : (intersect(box, parentClip) ?? EMPTY_CLIP)
}

export function collectImageUsages(root: SceneNode): ImageUsage[] {
  const usages: ImageUsage[] = []

  const visit = (node: SceneNode, clip: Rect | null): void => {
    if (node.visible === false) return
    usages.push(...imageUsagesOf(node, clip))
    if ('children' in node) {
      const inner = clipFor(node, clip)
      for (const child of node.children) visit(child, inner)
    }
  }

  visit(root, clipFor(root, null))
  return usages
}

type FillSwap = { hash: string; transform: Transform }

const fillKey = (nodeId: string, fillIndex: number): string => `${nodeId}|${fillIndex}`

export async function shrinkImages(
  root: SceneNode,
  settings: Settings,
  send: ImageRequestSender,
  onProgress: (current: number, total: number) => void,
  isCancelled: () => boolean,
  keepOriginal?: OriginalSink,
  sendMany?: ImageManySender
): Promise<ImageStats> {
  const usages = collectImageUsages(root)
  const stats: ImageStats = {
    processed: [],
    cropped: [],
    recovered: [],
    bytesBefore: 0,
    bytesAfter: 0,
    bytesUntouched: 0,
    warnings: [],
    seen: [...new Set(usages.map((usage) => usage.imageHash))]
  }
  const small = await enlargeSmall(usages, settings, send, isCancelled)
  const { plans, crops } = frameImagePlan(usages, settings, knownSizes(usages))
  if (plans.length === 0 && small.size === 0) return stats

  const byHash = new Map<string, string>()
  const byFill = new Map<string, FillSwap>()
  let freshApplied = [...small.values()].filter((swap) => swap.fresh).length

  for (let index = 0; index < plans.length; index += 1) {
    if (isCancelled()) break
    onProgress(index + 1, plans.length)

    const plan = plans[index]
    try {
      const whole = await shrinkOne(plan, settings, send, stats, keepOriginal)
      if (whole === null) continue

      const crop = crops.get(plan.imageHash)
      let chosen: ReadyPiece[] | null = null
      if (crop !== undefined && sendMany !== undefined && settings.cropToVisible) {
        try {
          const attempt = await cropOne(crop, whole, settings, sendMany)
          if (attempt.kind === 'pieces') chosen = attempt.pieces
          else if (attempt.kind === 'failed') stats.recovered.push(plan.imageHash)
        } catch {
          if (isCancelled()) break
          stats.recovered.push(plan.imageHash)
        }
      }

      stats.processed.push(plan.imageHash)
      if (chosen === null || crop === undefined) {
        byHash.set(plan.imageHash, whole.hash)
        if (whole.fresh) freshApplied += 1
        stats.bytesAfter += whole.bytes
        continue
      }

      stats.cropped.push(plan.imageHash)
      for (let at = 0; at < crop.pieces.length; at += 1) {
        const piece = chosen[at]
        if (piece.fresh) freshApplied += 1
        stats.bytesAfter += piece.bytes
        for (const fill of crop.pieces[at].fills) {
          byFill.set(fillKey(fill.nodeId, fill.fillIndex), {
            hash: piece.hash,
            transform: fill.imageTransform
          })
        }
      }
    } catch (error) {
      stats.warnings.push({
        code: 'image.warn',
        params: {
          hash: plan.imageHash.slice(0, 8),
          detail: error instanceof Error ? error.message : String(error)
        }
      })
    }
  }

  if (byHash.size > 0 || byFill.size > 0 || small.size > 0) {
    applyReplacements(root, byHash, byFill, small)
    const delay = settleDelayMs(freshApplied)
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
  }
  void persistEdgeCache()
  return stats
}

type Enlarged = { hash: string; factor: number; fresh: boolean }

/** Small pictures shown larger than they are, redrawn so that their pixels stay crisp (lib/smallImages) */
async function enlargeSmall(
  usages: readonly ImageUsage[],
  settings: Settings,
  send: ImageRequestSender,
  isCancelled: () => boolean
): Promise<Map<string, Enlarged>> {
  const out = new Map<string, Enlarged>()
  for (const usage of usages) {
    if (isCancelled()) break
    if (out.has(usage.imageHash)) continue
    try {
      const image = figma.getImageByHash(usage.imageHash)
      if (image === null) continue
      const size = knownSize(usage.imageHash) ?? (await image.getSizeAsync())
      rememberSize(usage.imageHash, size)
      const factor = enlargeFactor(size)
      if (factor === 1 || !showsPixels(usage, size)) continue

      const key = `${usage.imageHash}|x${factor}`
      const known = replacements.get(key)
      if (known?.hash) {
        out.set(usage.imageHash, { hash: known.hash, factor, fresh: false })
        continue
      }
      const original = await bytesOf(image, usage.imageHash)
      const reqId = nextRequestId('img')
      const promise = awaitResponse<ResizeResultPayload>(reqId)
      send({
        reqId,
        bytes: original,
        targetLongEdge: Math.max(size.width, size.height),
        quality: settings.quality,
        reencodeOpaquePng: false,
        enlarge: factor
      })
      const result = await promise
      if (!result.ok) continue
      const created = figma.createImage(result.bytes)
      await withTimeout(created.getBytesAsync(), READY_TIMEOUT_MS, usage.imageHash.slice(0, 8))
      replacements.set(key, {
        hash: created.hash,
        bytes: result.bytes.length,
        mime: result.mime,
        originalBytes: original.length
      })
      out.set(usage.imageHash, { hash: created.hash, factor, fresh: true })
    } catch {
      // The picture goes into the file as it is, only softer
    }
  }
  return out
}

type Whole = {
  hash: string
  bytes: number
  mime: string
  original: Uint8Array | null
  image: Image
  fresh: boolean
}

async function cropOne(
  crop: CropPlan,
  whole: Whole,
  settings: Settings,
  sendMany: ImageManySender
): Promise<CropAttempt> {
  const keys = crop.pieces.map((piece) => pieceKey(crop.imageHash, piece, settings))
  const encoded: Array<ReadyPiece | { bytes: Uint8Array; mime: string } | null> = keys.map(
    (key) => {
      const cached = pieces.get(key)
      return cached === undefined ? null : { ...cached, fresh: false }
    }
  )

  const missing = crop.pieces
    .map((piece, at) => ({ piece, at }))
    .filter(({ at }) => encoded[at] === null)
  if (missing.length > 0) {
    const original = whole.original ?? (await bytesOf(whole.image, crop.imageHash))
    const reqId = nextRequestId('imgs')
    const promise = awaitResponse<ResizeManyResultPayload>(reqId)
    sendMany({
      reqId,
      bytes: original,
      imageHash: crop.imageHash,
      quality: settings.quality,
      reencodeOpaquePng: settings.reencodeOpaquePng,
      jobs: missing.map(({ piece }) => ({ targetLongEdge: piece.targetLongEdge, crop: piece.rect }))
    })
    const result = await promise
    if (!result.ok || result.results.length !== missing.length) return { kind: 'failed' }
    missing.forEach(({ at }, order) => {
      encoded[at] = { bytes: result.results[order].bytes, mime: result.results[order].mime }
    })
  }

  let total = 0
  for (const item of encoded) {
    if (item === null) return { kind: 'failed' }
    total += item.bytes instanceof Uint8Array ? item.bytes.length : item.bytes
  }
  if (!chooseCrop(whole.bytes, total, crop.densityGain).crop) return { kind: 'declined' }

  const out: ReadyPiece[] = []
  for (let at = 0; at < encoded.length; at += 1) {
    const item = encoded[at] as ReadyPiece | { bytes: Uint8Array; mime: string }
    if (!(item.bytes instanceof Uint8Array)) {
      out.push(item as ReadyPiece)
      continue
    }
    const created = figma.createImage(item.bytes)
    await withTimeout(created.getBytesAsync(), READY_TIMEOUT_MS, crop.imageHash.slice(0, 8))
    const piece: Piece = { hash: created.hash, bytes: item.bytes.length, mime: item.mime }
    pieces.set(keys[at], piece)
    out.push({ ...piece, fresh: true })
  }
  return { kind: 'pieces', pieces: out }
}

type ReadyPiece = Piece & { fresh: boolean }
type CropAttempt =
  { kind: 'pieces'; pieces: ReadyPiece[] } | { kind: 'declined' } | { kind: 'failed' }

async function shrinkOne(
  plan: ImagePlan,
  settings: Settings,
  send: ImageRequestSender,
  stats: ImageStats,
  keepOriginal?: OriginalSink
): Promise<Whole | null> {
  const image = figma.getImageByHash(plan.imageHash)
  if (image === null) {
    stats.warnings.push({ code: 'image.missing', params: { hash: plan.imageHash.slice(0, 8) } })
    return null
  }

  let original: Uint8Array | null = null
  let longEdge = knownEdge(plan.imageHash)
  if (longEdge === undefined) {
    original = await bytesOf(image, plan.imageHash)
    const read = await readSize(image, original)
    if (read === null) throw new Error('cannot read image size')
    rememberSize(plan.imageHash, read)
    longEdge = Math.max(read.width, read.height)
  }
  const belowFloor = !shouldShrink(longEdge, plan.targetLongEdge)
  if (belowFloor && keepOriginal === undefined) return null

  const key = replacementKey(plan, settings)
  const known = replacements.get(key)
  if (known !== undefined && !belowFloor) {
    seenImages.set(plan.imageHash, { longEdge, bytes: known.originalBytes })
    stats.bytesBefore += known.originalBytes
    if (known.hash === null) {
      stats.bytesAfter += known.bytes
      return null
    }
    return {
      hash: known.hash,
      bytes: known.bytes,
      mime: known.mime,
      original: null,
      image,
      fresh: false
    }
  }

  original ??= await bytesOf(image, plan.imageHash)
  seenImages.set(plan.imageHash, { longEdge, bytes: original.length })

  if (belowFloor || original.length <= KEEP_BYTES_FLOOR) {
    stats.bytesUntouched += original.length
    keepOriginal?.(plan.imageHash, original)
    return null
  }

  stats.bytesBefore += original.length

  const reqId = nextRequestId('img')
  const promise = awaitResponse<ResizeResultPayload>(reqId)
  send({
    reqId,
    bytes: original,
    targetLongEdge: plan.targetLongEdge,
    quality: settings.quality,
    reencodeOpaquePng: settings.reencodeOpaquePng,
    imageHash: plan.imageHash,
    keepOriginal: keepOriginal !== undefined
  })
  const result = await promise

  if (!result.ok) {
    stats.bytesAfter += original.length
    stats.warnings.push({
      code: 'image.warn',
      params: { hash: plan.imageHash.slice(0, 8), detail: result.reason }
    })
    return null
  }

  if (!result.changed) {
    stats.bytesAfter += original.length
    replacements.set(key, {
      hash: null,
      bytes: original.length,
      mime: result.mime,
      originalBytes: original.length
    })
    return null
  }

  try {
    const created = figma.createImage(result.bytes)

    await withTimeout(created.getBytesAsync(), READY_TIMEOUT_MS, plan.imageHash.slice(0, 8))

    replacements.set(key, {
      hash: created.hash,
      bytes: result.bytes.length,
      mime: result.mime,
      originalBytes: original.length
    })
    return {
      hash: created.hash,
      bytes: result.bytes.length,
      mime: result.mime,
      original,
      image,
      fresh: true
    }
  } catch (error) {
    stats.bytesAfter += original.length
    stats.warnings.push({
      code: 'image.replaceFailed',
      params: {
        hash: plan.imageHash.slice(0, 8),
        error: error instanceof Error ? error.message : String(error)
      }
    })
    return null
  }
}

function toFigmaTransform(
  transform: Transform
): [[number, number, number], [number, number, number]] {
  return [
    [transform[0][0], transform[0][1], transform[0][2]],
    [transform[1][0], transform[1][1], transform[1][2]]
  ]
}

function applyReplacements(
  root: SceneNode,
  byHash: Map<string, string>,
  byFill: Map<string, FillSwap>,
  small: ReadonlyMap<string, Enlarged> = new Map()
): void {
  const visit = (node: SceneNode): void => {
    if (hasFills(node) && Array.isArray(node.fills)) {
      let touched = false
      const next = node.fills.map((paint, index): Paint => {
        if (paint.type !== 'IMAGE' || paint.imageHash === null) return paint
        const piece = byFill.get(fillKey(node.id, index))
        if (piece !== undefined) {
          touched = true
          const swapped: ImagePaint = {
            type: 'IMAGE',
            scaleMode: 'CROP',
            imageHash: piece.hash,
            imageTransform: toFigmaTransform(piece.transform),
            visible: paint.visible,
            opacity: paint.opacity,
            blendMode: paint.blendMode
          }
          return paint.filters === undefined ? swapped : { ...swapped, filters: paint.filters }
        }
        const enlarged = small.get(paint.imageHash)
        if (enlarged !== undefined) {
          touched = true
          const { hash, factor } = enlarged
          return paint.scaleMode === 'TILE'
            ? { ...paint, imageHash: hash, scalingFactor: (paint.scalingFactor ?? 1) / factor }
            : { ...paint, imageHash: hash }
        }
        const swap = byHash.get(paint.imageHash)
        if (swap === undefined) return paint
        touched = true
        return { ...paint, imageHash: swap }
      })
      if (touched) node.fills = next
    }

    if ('children' in node) {
      for (const child of node.children) visit(child)
    }
  }

  visit(root)
}
