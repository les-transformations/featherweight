import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { packStreams } from '../src/ui/packedStreams'

const name = (value: string): PDFName => PDFName.of(value)

/** An angular gradient as Figma writes it: a flag, two places of 32 bits and three colours a corner */
function corners(count: number): Uint8Array {
  const bytes = new Uint8Array(count * 12)
  const view = new DataView(bytes.buffer)
  for (let at = 0; at < count; at += 1) {
    view.setUint32(at * 12 + 1, at === 0 ? 0xffffffff : at * 0x10001)
    view.setUint32(at * 12 + 5, 0x7fffffff)
    bytes.set([at % 256, 128, 255], at * 12 + 9)
  }
  return bytes
}

async function packed(
  entries: Record<string, unknown>,
  bytes: Uint8Array
): Promise<{ dict: PDFDict; contents: Uint8Array; size: number }> {
  const document = await PDFDocument.create()
  const { context } = document
  const dict = context.obj(entries as never) as unknown as PDFDict
  const ref = context.register(PDFRawStream.of(dict, bytes))
  packStreams(document)
  const stream = context.lookup(ref) as PDFRawStream
  return {
    dict: stream.dict,
    contents: decodePDFRawStream(stream).decode(),
    size: stream.contents.length
  }
}

const GRADIENT = {
  ShadingType: 4,
  BitsPerCoordinate: 32,
  BitsPerComponent: 8,
  BitsPerFlag: 8,
  Decode: [-0.5, 1.5, -0.5, 1.5, 0, 1, 0, 1, 0, 1]
}

describe('packStreams', () => {
  it('stores the triangles of a gradient smaller, at the same places', async () => {
    const { dict, contents, size } = await packed(GRADIENT, corners(3000))
    expect(size).toBeLessThan(3000 * 4)
    expect(dict.lookup(name('BitsPerCoordinate'), PDFNumber).asNumber()).toBe(16)
    expect(contents).toHaveLength(3000 * 8)
    const view = new DataView(contents.buffer, contents.byteOffset)
    expect([0, 1, 2999].map((at) => view.getUint16(at * 8 + 1))).toEqual([0xffff, 1, 2999])
    expect([...contents.subarray(8 + 5, 16)]).toEqual([1, 128, 255])
  })

  it('leaves a gradient of a few triangles exactly as it is', async () => {
    const bytes = corners(6)
    const { dict, contents } = await packed(GRADIENT, bytes)
    expect(dict.lookup(name('BitsPerCoordinate'), PDFNumber).asNumber()).toBe(32)
    expect(contents).toEqual(bytes)
  })

  it('compresses what was left uncompressed, except the document details', async () => {
    const bytes = new Uint8Array(1000).fill(65)
    const page = await packed({}, bytes)
    expect(page.size).toBeLessThan(100)
    expect(page.contents).toEqual(bytes)
    const details = await packed({ Type: 'Metadata', Subtype: 'XML' }, bytes)
    expect(details.size).toBe(1000)
  })
})
