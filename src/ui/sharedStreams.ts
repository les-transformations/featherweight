import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRawStream, PDFRef } from 'pdf-lib'

const name = (value: string): PDFName => PDFName.of(value)

/**
 * Stores a picture once when it is on several pages, such as a logo or a background.
 *
 * Figma exports page by page, so every page brings its own copy. Colour profiles are shared the same way.
 */
export function shareRepeatedStreams(document: PDFDocument): number {
  const { context } = document
  let removed = 0
  // First what pictures are made of (profiles, masks), then the pictures that now point at the same parts
  for (let round = 0; round < ROUNDS; round += 1) {
    const twins = twinsOf(document)
    if (twins.size === 0) break
    for (const [, object] of context.enumerateIndirectObjects()) redirect(object, twins)
    for (const [ref] of twins) context.delete(ref)
    removed += twins.size
  }
  return removed
}

/** Profile, colour space, mask, picture: each points at the one before it */
const ROUNDS = 5

/** Every repeated part with the first one like it */
function twinsOf(document: PDFDocument): Map<PDFRef, PDFRef> {
  const twins = new Map<PDFRef, PDFRef>()
  const seen = new Map<string, Array<{ ref: PDFRef; contents: Uint8Array }>>()
  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    const contents = object instanceof PDFRawStream ? object.contents : NONE
    const key = keyOf(object)
    if (key === null) continue
    const alike = seen.get(key)
    if (alike === undefined) {
      seen.set(key, [{ ref, contents }])
      continue
    }
    const first = alike.find((other) => same(other.contents, contents))
    if (first === undefined) alike.push({ ref, contents })
    else twins.set(ref, first.ref)
  }
  return twins
}

const NONE = new Uint8Array()

/** Everything about a part but its bytes. Null for what can't be shared */
function keyOf(object: PDFObject): string | null {
  // How pictures name their colours: [/ICCBased profile]
  if (object instanceof PDFArray) {
    return object.size() > 0 && object.get(0) === name('ICCBased') ? String(object) : null
  }
  if (!(object instanceof PDFRawStream) || !shareable(object.dict)) return null
  // The length can be an object of its own, which differs for every copy
  const entries = object.dict
    .entries()
    .filter(([key]) => key !== name('Length'))
    .map(([key, value]) => `${String(key)} ${String(value)}`)
  return `${entries.sort().join(' ')}|${object.contents.length}`
}

/** Pictures, and colour profiles, which say how many colours they have */
function shareable(dict: PDFDict): boolean {
  if (dict.has(name('StructParent'))) return false
  return (
    dict.get(name('Subtype')) === name('Image') || (dict.has(name('N')) && !dict.has(name('Type')))
  )
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  for (let at = 0; at < a.length; at += 1) if (a[at] !== b[at]) return false
  return true
}

function redirect(object: PDFObject, twins: ReadonlyMap<PDFRef, PDFRef>): void {
  if (object instanceof PDFRawStream) redirect(object.dict, twins)
  if (object instanceof PDFDict) {
    for (const [key, value] of object.entries()) {
      const twin = value instanceof PDFRef ? twins.get(value) : undefined
      if (twin !== undefined) object.set(key, twin)
      else redirect(value, twins)
    }
  }
  if (object instanceof PDFArray) {
    object.asArray().forEach((value, at) => {
      const twin = value instanceof PDFRef ? twins.get(value) : undefined
      if (twin !== undefined) object.set(at, twin)
      else redirect(value, twins)
    })
  }
}
