import { PDFContext, PDFFont, PDFRef } from 'pdf-lib'

import { Outline } from '../lib/trueTypeOutline'

/** What this needs of a fontkit glyph */
export type CodedGlyph = { id: number; advanceWidth: number; codePoints: readonly number[] }

type Embedder = {
  /** Missing when the whole font goes into the file, because its licence doesn't allow a part of it */
  subset?: {
    includeGlyph: (glyph: unknown) => number
    repeatGlyph: (id: number) => number
    drawGlyph?: (outline: Outline, advance: number) => number
  }
  glyphs: CodedGlyph[]
  glyphIdMap: Map<number, number>
  /** pdf-lib's built-in fonts have none */
  glyphCache?: { access: () => CodedGlyph[]; invalidate: () => void }
  glyphId: (glyph?: CodedGlyph) => number
  embedUnicodeCmap: (context: PDFContext) => PDFRef
}

type Codes = { byKey: Map<string, number>; byGlyph: Map<CodedGlyph, number> }

const known = new WeakMap<Embedder, Codes>()

/**
 * The code that shows a glyph, for a text operator.
 *
 * pdf-lib takes letters and picks the glyphs itself, one letter at a time. Some glyphs depend on the letters
 * around them: in Inter the colon of "9:30" sits higher than the one of "Time:", and the x of "10x20" is a
 * multiplication sign. So the glyphs of the whole line are handed over instead.
 *
 * `letters` is what copied text gets. A glyph that stands for different letters gets a code for each.
 */
export function encodeGlyph(
  font: PDFFont,
  glyph: CodedGlyph,
  letters: string = String.fromCodePoint(...glyph.codePoints)
): string {
  const { embedder } = font as unknown as { embedder: Embedder }
  ;(font as unknown as { modified: boolean }).modified = true
  const code =
    embedder.subset === undefined
      ? codeInWholeFont(embedder, glyph)
      : codeInSubset(embedder, embedder.subset, glyph, letters)
  return hex(code)
}

const listedIds = new WeakMap<CodedGlyph[], Set<number>>()

/** Every glyph keeps its own number. Those without a letter of their own still need a width */
function codeInWholeFont(embedder: Embedder, glyph: CodedGlyph): number {
  const listed = embedder.glyphCache?.access()
  if (listed === undefined) return glyph.id
  const ids = listedIds.get(listed) ?? new Set(listed.map(({ id }) => id))
  listedIds.set(listed, ids)
  if (!ids.has(glyph.id)) {
    ids.add(glyph.id)
    listed.push(glyph)
    listed.sort((a, b) => a.id - b.id)
  }
  return glyph.id
}

function codeInSubset(
  embedder: Embedder,
  subset: NonNullable<Embedder['subset']>,
  glyph: CodedGlyph,
  letters: string
): number {
  const codes = known.get(embedder) ?? takeOver(embedder)
  const key = `${glyph.id} ${letters}`
  const found = codes.byKey.get(key)
  if (found !== undefined) return found

  const first = !embedder.glyphIdMap.has(glyph.id)
  const code = first ? subset.includeGlyph(glyph) : subset.repeatGlyph(glyph.id)
  if (first) embedder.glyphIdMap.set(glyph.id, code)
  return note(embedder, codes, key, code, glyph.advanceWidth, letters)
}

function note(
  embedder: Embedder,
  codes: Codes,
  key: string,
  code: number,
  advanceWidth: number,
  letters: string
): number {
  const own: CodedGlyph = {
    id: code,
    advanceWidth,
    codePoints: [...letters].map((char) => char.codePointAt(0) ?? 0)
  }
  embedder.glyphs[code - 1] = own
  embedder.glyphCache?.invalidate()
  codes.byKey.set(key, code)
  codes.byGlyph.set(own, code)
  return code
}

/** Whether the font takes shapes that it doesn't have itself */
export function canDrawGlyphs(font: PDFFont): boolean {
  const { embedder } = font as unknown as { embedder: Embedder }
  return embedder.subset?.drawGlyph !== undefined
}

/** Adds a shape to the font. `key` says what is in it, so that every shape is added once */
export function encodeDrawn(
  font: PDFFont,
  key: string,
  letters: string,
  advance: number,
  outline: () => Outline
): string {
  const { embedder } = font as unknown as { embedder: Embedder }
  const { subset } = embedder
  if (subset?.drawGlyph === undefined) throw new Error('This font takes no shapes')
  ;(font as unknown as { modified: boolean }).modified = true
  const codes = known.get(embedder) ?? takeOver(embedder)
  const own = `${key} ${advance} ${letters}`
  const found = codes.byKey.get(own)
  if (found !== undefined) return hex(found)
  return hex(note(embedder, codes, own, subset.drawGlyph(outline(), advance), advance, letters))
}

/** pdf-lib expects one code for each glyph */
function takeOver(embedder: Embedder): Codes {
  const codes: Codes = { byKey: new Map(), byGlyph: new Map() }
  known.set(embedder, codes)
  embedder.glyphId = (glyph) =>
    glyph === undefined
      ? -1
      : (codes.byGlyph.get(glyph) ?? embedder.glyphIdMap.get(glyph.id) ?? glyph.id)
  embedder.embedUnicodeCmap = (context) => {
    const entries = embedder.glyphs.map((glyph): [number, string] => [
      embedder.glyphId(glyph),
      String.fromCodePoint(...glyph.codePoints)
    ])
    return context.register(context.flateStream(toUnicode(entries)))
  }
  return codes
}

/** The format allows this many entries in a row */
const ENTRIES = 100

/** The table that says which letters each code stands for */
export function toUnicode(entries: ReadonlyArray<readonly [number, string]>): string {
  // A code without letters, such as the dots of an Arabic letter, makes some readers lose the rest
  const sorted = [
    ...entries.filter(([, letters]) => letters !== ''),
    ...entries.filter(([, letters]) => letters === '')
  ]
  const blocks: string[] = []
  for (let at = 0; at < sorted.length; at += ENTRIES) {
    const part = sorted.slice(at, at + ENTRIES)
    blocks.push(
      `${part.length} beginbfchar`,
      ...part.map(([code, letters]) => `<${hex(code)}> <${utf16(letters)}>`),
      'endbfchar'
    )
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <ffff>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end'
  ].join('\n')
}

const hex = (value: number): string => value.toString(16).padStart(4, '0').toUpperCase()

const utf16 = (text: string): string =>
  Array.from({ length: text.length }, (_, at) => hex(text.charCodeAt(at))).join('')
