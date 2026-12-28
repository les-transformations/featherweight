import {
  decodePDFRawStream,
  PDFArray,
  PDFContext,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef
} from 'pdf-lib'

const name = (value: string): PDFName => PDFName.of(value)

/** Smaller ones don't get smaller */
const WORTH_IT = 128

/**
 * Compresses what Figma leaves uncompressed, without changing how it looks.
 *
 * Angular and diamond gradients go into the PDF as thousands of small triangles. One of them can be larger
 * than all pictures of a document together.
 */
export function packStreams(document: PDFDocument): void {
  const { context } = document
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue
    const mesh = trianglesOf(context, object)
    if (mesh !== null) pack(context, ref, object, mesh, { BitsPerCoordinate: 16 })
    else if (!object.dict.has(name('Filter'))) pack(context, ref, object, object.contents)
  }
}

function pack(
  context: PDFContext,
  ref: PDFRef,
  stream: PDFRawStream,
  contents: Uint8Array,
  changes: Readonly<Record<string, number>> = {}
): void {
  // Document details are kept readable for programs that look for them without reading the PDF
  if (contents.length < WORTH_IT || stream.dict.get(name('Type')) === name('Metadata')) return
  const packed = context.flateStream(contents)
  if (packed.contents.length >= stream.contents.length) return
  const dict = stream.dict.clone(context)
  for (const [key, value] of Object.entries(changes)) dict.set(name(key), PDFNumber.of(value))
  dict.delete(name('DecodeParms'))
  dict.set(name('Filter'), name('FlateDecode'))
  dict.set(name('Length'), PDFNumber.of(packed.contents.length))
  context.assign(ref, PDFRawStream.of(dict, packed.contents))
}

/**
 * The triangles of a gradient with places in 16 bits instead of 32. On an A4 page that is still finer than
 * a hundredth of a point. Null for anything else.
 */
function trianglesOf(context: PDFContext, stream: PDFRawStream): Uint8Array | null {
  const { dict } = stream
  const number = (key: string): number | undefined =>
    context.lookupMaybe(dict.get(name(key)), PDFNumber)?.asNumber()
  if (number('ShadingType') !== 4) return null
  if (number('BitsPerCoordinate') !== 32 || number('BitsPerFlag') !== 8) return null
  if (number('BitsPerComponent') !== 8) return null
  const ranges = context.lookupMaybe(dict.get(name('Decode')), PDFArray)?.size() ?? 0
  const colours = ranges / 2 - 2
  if (!Number.isInteger(colours) || colours < 1) return null

  const wide = decodePDFRawStream(stream).decode()
  const from = 1 + 4 + 4 + colours
  const to = 1 + 2 + 2 + colours
  if (wide.length === 0 || wide.length % from !== 0) return null
  const corners = wide.length / from
  const out = new Uint8Array(corners * to)
  const source = new DataView(wide.buffer, wide.byteOffset, wide.byteLength)
  const target = new DataView(out.buffer)
  for (let corner = 0; corner < corners; corner += 1) {
    const read = corner * from
    const write = corner * to
    out[write] = wide[read]
    // 0xffffffff is 0xffff times 0x10001, so the ends of the range stay where they are
    target.setUint16(write + 1, Math.round(source.getUint32(read + 1) / 0x10001))
    target.setUint16(write + 3, Math.round(source.getUint32(read + 5) / 0x10001))
    out.set(wide.subarray(read + 9, read + from), write + 5)
  }
  return out
}
