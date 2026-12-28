import { FIGMA_JPEG_QUALITY } from '../lib/fitToSize'
import { t } from '../lib/i18n'
import { keepsOriginal, scaledSize } from '../lib/imageTarget'
import { CropRect } from '../lib/types'

export type ResizeRequest = {
  bytes: Uint8Array
  targetLongEdge: number
  quality: number
  reencodeOpaquePng: boolean
  enlarge?: number
}

export type ResizeResult =
  | {
      ok: true
      bytes: Uint8Array
      mime: 'image/jpeg' | 'image/png'
      width: number
      height: number
      changed: boolean
    }
  | { ok: false; reason: string }

export type ResizeManyRequest = {
  bytes: Uint8Array
  quality: number
  reencodeOpaquePng: boolean
  jobs: Array<{ targetLongEdge: number; crop: CropRect }>
}

export type ResizeManyResult =
  | {
      ok: true
      results: Array<{
        bytes: Uint8Array
        mime: 'image/jpeg' | 'image/png'
        width: number
        height: number
      }>
    }
  | { ok: false; reason: string }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

export function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
}

export async function resizeImage(request: ResizeRequest): Promise<ResizeResult> {
  const { bytes, targetLongEdge, quality, reencodeOpaquePng } = request
  let decoded: ImageBitmap | undefined
  try {
    decoded = await decodeImage(bytes)
    if (request.enlarge !== undefined) return await enlargeDecoded(decoded, request.enlarge)
    return await resizeDecoded(decoded, bytes, targetLongEdge, quality, reencodeOpaquePng)
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

async function enlargeDecoded(bitmap: ImageBitmap, factor: number): Promise<ResizeResult> {
  try {
    const width = bitmap.width * factor
    const height = bitmap.height * factor
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(t('resize.noContext'))
    context.imageSmoothingEnabled = false
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return { ok: true, bytes, mime: 'image/png', width, height, changed: true }
  } finally {
    bitmap.close()
  }
}

export function decodeImage(bytes: Uint8Array): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
}

export function cloneBitmap(decoded: ImageBitmap): Promise<ImageBitmap> {
  return createImageBitmap(decoded)
}

export async function resizeDecoded(
  decoded: ImageBitmap,
  bytes: Uint8Array,
  targetLongEdge: number,
  quality: number,
  reencodeOpaquePng: boolean
): Promise<ResizeResult> {
  let bitmap: ImageBitmap | undefined = decoded
  try {
    const sourcePng = isPng(bytes)
    const originalWidth = bitmap.width
    const originalHeight = bitmap.height

    const size = scaledSize(bitmap.width, bitmap.height, targetLongEdge)
    const mustResize = size.width !== bitmap.width || size.height !== bitmap.height

    if (!mustResize && !(sourcePng && reencodeOpaquePng)) {
      return {
        ok: true,
        bytes,
        mime: sourcePng ? 'image/png' : 'image/jpeg',
        width: size.width,
        height: size.height,
        changed: false
      }
    }

    const encoded = await encodeBitmap(bitmap, size, sourcePng, reencodeOpaquePng, quality)
    bitmap = undefined
    const { mime } = encoded
    const out = encoded.bytes

    if (keepsOriginal(bytes.length, out.length)) {
      return {
        ok: true,
        bytes,
        mime: sourcePng ? 'image/png' : 'image/jpeg',
        width: originalWidth,
        height: originalHeight,
        changed: false
      }
    }

    return { ok: true, bytes: out, mime, width: size.width, height: size.height, changed: true }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  } finally {
    bitmap?.close()
  }
}

export async function encodePiece(
  decoded: ImageBitmap,
  crop: CropRect,
  targetLongEdge: number,
  sourcePng: boolean,
  reencodeOpaquePng: boolean,
  quality: number
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png'; width: number; height: number }> {
  const piece = await createImageBitmap(decoded, crop.x0, crop.y0, crop.w, crop.h)
  const size = scaledSize(piece.width, piece.height, targetLongEdge)
  const encoded = await encodeBitmap(piece, size, sourcePng, reencodeOpaquePng, quality)
  return { bytes: encoded.bytes, mime: encoded.mime, width: size.width, height: size.height }
}

async function encodeBitmap(
  source: ImageBitmap,
  size: { width: number; height: number },
  sourcePng: boolean,
  reencodeOpaquePng: boolean,
  quality: number
): Promise<{ bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' }> {
  let bitmap = source
  const mustResize = size.width !== bitmap.width || size.height !== bitmap.height
  if (mustResize) bitmap = await stepDown(bitmap, size.width, size.height)

  const canvas = new OffscreenCanvas(size.width, size.height)
  const willReadFrequently = sourcePng && reencodeOpaquePng
  const context = canvas.getContext('2d', { willReadFrequently })
  if (context === null) {
    bitmap.close()
    throw new Error(t('resize.noContext'))
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()

  const keepPng =
    sourcePng &&
    (!reencodeOpaquePng || hasAlphaPixels(context.getImageData(0, 0, size.width, size.height).data))
  const mime: 'image/png' | 'image/jpeg' = keepPng ? 'image/png' : 'image/jpeg'
  const blob = await canvas.convertToBlob(keepPng ? { type: mime } : { type: mime, quality })
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime }
}

export async function resizeMany(request: ResizeManyRequest): Promise<ResizeManyResult> {
  const { bytes, quality, reencodeOpaquePng, jobs } = request
  let decoded: ImageBitmap | undefined
  try {
    const sourcePng = isPng(bytes)
    decoded = await decodeImage(bytes)
    const results: Array<{
      bytes: Uint8Array
      mime: 'image/jpeg' | 'image/png'
      width: number
      height: number
    }> = []
    for (const job of jobs) {
      results.push(
        await encodePiece(
          decoded,
          job.crop,
          job.targetLongEdge,
          sourcePng,
          reencodeOpaquePng,
          quality
        )
      )
    }
    return { ok: true, results }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  } finally {
    decoded?.close()
  }
}

async function stepDown(source: ImageBitmap, width: number, height: number): Promise<ImageBitmap> {
  let current = source

  try {
    while (current.width > width * 2 && current.height > height * 2) {
      const half = await createImageBitmap(current, {
        resizeWidth: Math.max(width, Math.round(current.width / 2)),
        resizeHeight: Math.max(height, Math.round(current.height / 2)),
        resizeQuality: 'high'
      })
      current.close()
      current = half
    }

    if (current.width === width && current.height === height) return current

    const final = await createImageBitmap(current, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high'
    })
    current.close()
    return final
  } catch (error) {
    current.close()
    throw error
  }
}

export function hasAlphaPixels(data: Uint8ClampedArray | Uint8Array): boolean {
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 255) return true
  }
  return false
}

async function figmaJpegBlobOf(bytes: Uint8Array): Promise<Blob> {
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: 'from-image'
    })
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(t('resize.noContext'))
    context.drawImage(bitmap, 0, 0)
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: FIGMA_JPEG_QUALITY })
  } finally {
    bitmap?.close()
  }
}

export async function figmaJpegOf(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await (await figmaJpegBlobOf(bytes)).arrayBuffer())
}

export async function figmaSizeOf(bytes: Uint8Array): Promise<number> {
  try {
    return (await figmaJpegBlobOf(bytes)).size
  } catch {
    return bytes.length
  }
}
