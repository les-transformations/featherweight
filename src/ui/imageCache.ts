import { Encoded, ProbeTally, tallyProbe } from '../lib/imageProbe'
import { imageDimensions } from '../lib/imageHeader'
import { ByteCache, ImageWorkQueue } from '../lib/imageWork'
import { chooseCrop } from '../lib/imageCrop'
import { KEEP_BYTES_FLOOR, keepsOriginal } from '../lib/imageTarget'
import { CropRect, ImageProbeItem } from '../lib/types'
import {
  cloneBitmap,
  decodeImage,
  encodePiece,
  figmaSizeOf,
  isPng,
  resizeDecoded,
  resizeImage,
  resizeMany,
  ResizeRequest,
  ResizeResult,
  ResizeManyRequest,
  ResizeManyResult
} from './resize'

const MAX_CACHE_BYTES = 200 * 1024 * 1024

type CachedImage = Extract<ResizeResult, { ok: true }>
const encodedImages = new ByteCache<CachedImage>(64 * 1024 * 1024)
const workQueue = new ImageWorkQueue(192 * 1024 * 1024, 4)
let generation = 0
let reuseHits = 0
export function imageCacheStats(): {
  originalBytes: number
  encodedBytes: number
  reuseHits: number
} {
  return { originalBytes: cachedBytes, encodedBytes: encodedImages.bytes, reuseHits }
}
function checkGeneration(expected: number): void {
  if (expected !== generation) throw new Error('Image work cancelled')
}
function workCost(bytes: Uint8Array): number {
  const size = imageDimensions(bytes)
  // Source + clone/crop + intermediate + canvas, at four bytes per pixel each.
  return size === null ? Infinity : size.width * size.height * 16 + bytes.byteLength
}
function encodedKey(
  hash: string,
  target: number,
  quality: number,
  png: boolean,
  crop?: CropRect
): string {
  return JSON.stringify([
    hash,
    target,
    quality,
    png,
    crop === undefined ? null : [crop.x0, crop.y0, crop.w, crop.h]
  ])
}
function retain(key: string, result: CachedImage, expected: number): void {
  checkGeneration(expected)
  if (result.changed) encodedImages.set(key, result)
}

/** Only probe output is retained. Ordinary exports do not acquire an original-image cache. */
export async function resizeImageCached(
  request: ResizeRequest & { imageHash?: string }
): Promise<ResizeResult> {
  const expected = generation
  try {
    const hit =
      request.imageHash === undefined
        ? undefined
        : encodedImages.get(
            encodedKey(
              request.imageHash,
              request.targetLongEdge,
              request.quality,
              request.reencodeOpaquePng
            )
          )
    if (hit !== undefined) {
      reuseHits += 1
      return hit
    }
    return await workQueue.run(workCost(request.bytes), async () => {
      checkGeneration(expected)
      const result = await resizeImage(request)
      checkGeneration(expected)
      if (result.ok && request.imageHash !== undefined) {
        retain(
          encodedKey(
            request.imageHash,
            request.targetLongEdge,
            request.quality,
            request.reencodeOpaquePng
          ),
          result,
          expected
        )
      }
      return result
    })
  } catch (error) {
    return { ok: false, reason: String(error) }
  }
}

export async function resizeManyCached(
  request: ResizeManyRequest & { imageHash?: string }
): Promise<ResizeManyResult> {
  const expected = generation
  try {
    const results = request.jobs.map((job) =>
      request.imageHash === undefined
        ? undefined
        : encodedImages.get(
            encodedKey(
              request.imageHash,
              job.targetLongEdge,
              request.quality,
              request.reencodeOpaquePng,
              job.crop
            )
          )
    )
    const missing = request.jobs
      .map((job, at) => ({ job, at }))
      .filter(({ at }) => results[at] === undefined)
    reuseHits += results.length - missing.length
    if (missing.length > 0) {
      const fresh = await workQueue.run(workCost(request.bytes), async () => {
        checkGeneration(expected)
        const result = await resizeMany({ ...request, jobs: missing.map(({ job }) => job) })
        checkGeneration(expected)
        return result
      })
      if (!fresh.ok) return fresh
      missing.forEach(({ at }, index) => {
        const result: CachedImage = { ...fresh.results[index], ok: true, changed: true }
        results[at] = result
        if (request.imageHash !== undefined) {
          const job = missing[index].job
          retain(
            encodedKey(
              request.imageHash,
              job.targetLongEdge,
              request.quality,
              request.reencodeOpaquePng,
              job.crop
            ),
            result,
            expected
          )
        }
      })
    }
    checkGeneration(expected)
    return {
      ok: true,
      results: results.map((result) => {
        if (result === undefined) throw new Error('Missing image result')
        return result
      })
    }
  } catch (error) {
    return { ok: false, reason: String(error) }
  }
}

const originals = new Map<string, Uint8Array>()
const sizedOriginals = new Map<string, number>()
let cachedBytes = 0
const ownSizes = new Set<string>()

export function imageCacheGeneration(): number {
  return generation
}

export function rememberOwnSize(width: number, height: number, expected = generation): void {
  if (expected !== generation) return
  ownSizes.add(`${width}x${height}`)
}

export function ownImageSizes(): ReadonlySet<string> {
  return ownSizes
}

export function rememberOriginal(imageHash: string, bytes: Uint8Array): void {
  if (originals.has(imageHash)) return
  const size = imageDimensions(bytes)
  if (size !== null) rememberOwnSize(size.width, size.height)
  if (bytes.length > MAX_CACHE_BYTES) return

  originals.set(imageHash, bytes.buffer.byteLength === bytes.byteLength ? bytes : bytes.slice())
  cachedBytes += bytes.length

  while (cachedBytes > MAX_CACHE_BYTES && originals.size > 1) {
    const oldest = originals.keys().next()
    if (oldest.done === true) break
    const dropped = originals.get(oldest.value)
    originals.delete(oldest.value)
    sizedOriginals.delete(oldest.value)
    cachedBytes -= dropped === undefined ? 0 : dropped.length
  }
  // Originals take priority: cache reuse must not change which candidates can be measured.
  encodedImages.resize(Math.min(64 * 1024 * 1024, MAX_CACHE_BYTES - cachedBytes))
}

export function forgetOriginals(): void {
  generation += 1
  workQueue.cancelPending()
  encodedImages.clear()
  encodedImages.resize(64 * 1024 * 1024)
  reuseHits = 0
  originals.clear()
  sizedOriginals.clear()
  ownSizes.clear()
  cachedBytes = 0
}

export type ProbeItem = ImageProbeItem

export type DirectImageSource = {
  key: string
  bytes: Uint8Array
  mime: 'image/jpeg' | 'image/png'
  width: number
  height: number
}

export type DirectImageSelection = {
  imageHash: string
  images: Array<{ slot: string; source: DirectImageSource }>
}

const pieceKeyOf = (crop: CropRect, targetLongEdge: number): string =>
  `${crop.x0},${crop.y0},${crop.w},${crop.h}|${targetLongEdge}`

function originalSource(imageHash: string): DirectImageSource {
  const bytes = originals.get(imageHash)
  if (bytes === undefined) throw new Error(`direct: missing original ${imageHash.slice(0, 8)}`)
  const size = imageDimensions(bytes)
  if (size === null) throw new Error(`direct: unknown image size ${imageHash.slice(0, 8)}`)
  return {
    key: `original:${imageHash}`,
    bytes,
    mime: isPng(bytes) ? 'image/png' : 'image/jpeg',
    width: size.width,
    height: size.height
  }
}

export function directImageSelections(
  items: readonly ImageProbeItem[],
  quality: number,
  reencodeOpaquePng: boolean
): DirectImageSelection[] {
  const out: DirectImageSelection[] = []

  for (const item of items) {
    const original = (): DirectImageSelection => ({
      imageHash: item.imageHash,
      images: [{ slot: 'whole', source: originalSource(item.imageHash) }]
    })
    if (item.originalBytes <= KEEP_BYTES_FLOOR || item.skip) {
      out.push(original())
      continue
    }

    const wholeKey = encodedKey(item.imageHash, item.targetLongEdge, quality, reencodeOpaquePng)
    const whole = encodedImages.get(wholeKey)
    if (whole === undefined) {
      throw new Error(`direct: missing baseline/candidate ${item.imageHash.slice(0, 8)}`)
    }
    if (!whole.changed || keepsOriginal(item.originalBytes, whole.bytes.length)) {
      out.push(original())
      continue
    }

    let selected: DirectImageSelection['images'] = [
      {
        slot: 'whole',
        source: {
          key: wholeKey,
          bytes: whole.bytes,
          mime: whole.mime,
          width: whole.width,
          height: whole.height
        }
      }
    ]
    if (item.pieces !== undefined && item.pieces.length > 0) {
      const candidates = item.pieces.map((piece) => {
        const key = encodedKey(
          item.imageHash,
          piece.targetLongEdge,
          quality,
          reencodeOpaquePng,
          piece.crop
        )
        const found = encodedImages.get(key)
        if (found === undefined) return null
        return {
          slot: `${piece.crop.x0},${piece.crop.y0},${piece.crop.w},${piece.crop.h}`,
          source: {
            key,
            bytes: found.bytes,
            mime: found.mime,
            width: found.width,
            height: found.height
          }
        }
      })
      if (candidates.some((candidate) => candidate === null)) {
        throw new Error(`direct: missing crop candidate ${item.imageHash.slice(0, 8)}`)
      }
      const pieces = candidates as DirectImageSelection['images']
      const pieceBytes = pieces.reduce((sum, piece) => sum + piece.source.bytes.length, 0)
      if (chooseCrop(whole.bytes.length, pieceBytes, item.densityGain ?? 1).crop) selected = pieces
    }
    out.push({ imageHash: item.imageHash, images: selected })
  }

  return out
}

export async function probeImageBytes(
  items: readonly ProbeItem[],
  quality: number,
  reencodeOpaquePng: boolean
): Promise<ProbeTally> {
  const expected = generation
  type Want = { targets: Set<number>; pieces: Map<string, { crop: CropRect; target: number }> }
  const wants = new Map<string, Want>()
  const kept = new Set<string>()
  for (const item of items) {
    if (item.originalBytes <= KEEP_BYTES_FLOOR) continue
    if (item.skip) {
      kept.add(item.imageHash)
      continue
    }
    const want = wants.get(item.imageHash) ?? { targets: new Set(), pieces: new Map() }
    want.targets.add(item.targetLongEdge)
    for (const piece of item.pieces ?? []) {
      want.pieces.set(pieceKeyOf(piece.crop, piece.targetLongEdge), {
        crop: piece.crop,
        target: piece.targetLongEdge
      })
    }
    wants.set(item.imageHash, want)
  }

  for (const imageHash of kept) {
    if (sizedOriginals.has(imageHash)) continue
    const original = originals.get(imageHash)
    if (original === undefined) continue
    const size = await workQueue.run(workCost(original), async () => {
      checkGeneration(expected)
      return await figmaSizeOf(original)
    })
    checkGeneration(expected)
    sizedOriginals.set(imageHash, size)
  }

  const wholes = new Map<string, Encoded | null>()
  const pieces = new Map<string, Encoded | null>()
  const one = async (imageHash: string, want: Want): Promise<void> => {
    checkGeneration(expected)
    const original = originals.get(imageHash)
    if (original === undefined) return

    let decoded: ImageBitmap
    try {
      decoded = await decodeImage(original)
    } catch {
      return
    }
    const sourcePng = isPng(original)
    let consumed = false
    try {
      checkGeneration(expected)
      for (const [key, job] of want.pieces) {
        checkGeneration(expected)
        try {
          const out = await encodePiece(
            decoded,
            job.crop,
            job.target,
            sourcePng,
            reencodeOpaquePng,
            quality
          )
          retain(
            encodedKey(imageHash, job.target, quality, reencodeOpaquePng, job.crop),
            { ...out, ok: true, changed: true },
            expected
          )
          pieces.set(`${imageHash}|${key}`, {
            bytes: out.bytes.length,
            mime: out.mime,
            sized: await figmaSizeOf(out.bytes)
          })
        } catch {
          pieces.set(`${imageHash}|${key}`, null)
        }
      }
      const targets = [...want.targets]
      for (let at = 0; at < targets.length; at += 1) {
        checkGeneration(expected)
        const last = at === targets.length - 1
        const key = `${imageHash}|${targets[at]}`
        try {
          const bitmap = last ? decoded : await cloneBitmap(decoded)
          if (last) consumed = true
          const result = await resizeDecoded(
            bitmap,
            original,
            targets[at],
            quality,
            reencodeOpaquePng
          )
          if (!result.ok) {
            wholes.set(key, null)
            continue
          }
          retain(encodedKey(imageHash, targets[at], quality, reencodeOpaquePng), result, expected)
          const keeps = !result.changed || keepsOriginal(original.length, result.bytes.length)
          if (keeps && !sizedOriginals.has(imageHash)) {
            const size = await figmaSizeOf(original)
            checkGeneration(expected)
            sizedOriginals.set(imageHash, size)
          }
          wholes.set(key, {
            bytes: result.bytes.length,
            mime: result.mime,
            sized: keeps ? sizedOriginals.get(imageHash) : await figmaSizeOf(result.bytes)
          })
        } catch {
          wholes.set(key, null)
        }
      }
    } finally {
      if (!consumed) decoded.close()
    }
  }

  await Promise.all(
    [...wants].map(([hash, want]) =>
      workQueue.run(workCost(originals.get(hash) ?? new Uint8Array()), () => one(hash, want))
    )
  )
  checkGeneration(expected)

  const tally = tallyProbe(items, {
    whole: (imageHash, targetLongEdge) => wholes.get(`${imageHash}|${targetLongEdge}`) ?? null,
    piece: (imageHash, crop, targetLongEdge) =>
      pieces.get(`${imageHash}|${pieceKeyOf(crop, targetLongEdge)}`) ?? null,
    original: (imageHash) => sizedOriginals.get(imageHash) ?? null
  })
  console.log(
    `[probe] q${quality} items ${items.length} (originals ${wants.size}) → ${tally.totalBytes} B` +
      ` cropped ${tally.cropped} failed ${tally.failed} recovered ${tally.recovered}`
  )
  return tally
}
