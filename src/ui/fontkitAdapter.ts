import { t } from '../lib/i18n'
import * as fontkit from 'fontkit'
import { Font } from 'fontkit'

import { FontFacts, parseFontVersion } from '../lib/fontFile'
import { FACTS_VERSION } from '../lib/types'
import { Outline, trueTypeOutline } from '../lib/trueTypeOutline'
import { PDFDocument } from 'pdf-lib'

export type FontProbe = Font

type PdfLibFontkit = Parameters<PDFDocument['registerFontkit']>[0]

type Subset2 = {
  glyphs: number[]
  /** Only in TrueType fonts */
  glyphEncoder?: unknown
  _addGlyph: (id: number) => number
  glyf: Uint8Array[]
  loca: { offsets: number[] }
  hmtx: { metrics: Array<{ advance: number; bearing: number }> }
  offset: number
  includeGlyph: (glyph: never) => number
  encode: () => Uint8Array
  cff?: unknown
}

function asFont(value: unknown): Font {
  const font = value as Font & { fonts?: unknown }
  if (font.fonts !== undefined) {
    throw new Error(t('font.ttc'))
  }
  return font
}

/** Every font goes through here, so that fontkit's own faults are mended before it is used */
function open(bytes: Uint8Array, postscriptName?: string): Font {
  const font = asFont(fontkit.create(bytes as Buffer, postscriptName))
  mend(font)
  return font
}

export function createProbe(bytes: Uint8Array): FontProbe {
  return open(bytes)
}

type Prototype = Record<string, unknown> & { mended?: true }

/** For every glyph of a layout, in the order of the text: the letters it was made from */
const letters = new WeakMap<object, ReadonlyArray<readonly number[]>>()

export function lettersOf(
  layout: ReturnType<FontProbe['layout']>
): ReadonlyArray<readonly number[]> | undefined {
  return letters.get(layout)
}

const prototypeWith = (value: unknown, method: string): Prototype | undefined => {
  let prototype = value as object | null
  while (prototype !== null && prototype !== undefined) {
    if (Object.prototype.hasOwnProperty.call(prototype, method)) return prototype as Prototype
    prototype = Object.getPrototypeOf(prototype) as object | null
  }
  return undefined
}

/**
 * Two faults in fontkit 2.0.4 that end in an exception:
 *
 * - A glyph without a shape, such as the space, has no header to read its size from. When it is the last
 *   glyph of the file, reading one runs past the end (IBM Plex Mono).
 * - A mark that has no place on the letter before it, which is common in Arabic and Indian fonts. The
 *   rule should then be passed over.
 */
function mend(font: Font): void {
  const inner = font as unknown as {
    loca?: { offsets?: number[] }
    getGlyph?: (id: number) => unknown
    _layoutEngine?: { engine?: { GPOSProcessor?: unknown } }
  }

  if (inner.loca?.offsets !== undefined && inner.getGlyph !== undefined) {
    const glyph = prototypeWith(inner.getGlyph(0), '_getCBox')
    if (glyph !== undefined && glyph.mended !== true) {
      glyph.mended = true
      const read = glyph._getCBox as (internal?: boolean) => unknown
      const empty = Object.freeze({ minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 })
      glyph._getCBox = function (
        this: { id: number; _font: { loca: { offsets: number[] } } },
        internal?: boolean
      ) {
        const { offsets } = this._font.loca
        if (offsets[this.id] === offsets[this.id + 1]) return empty
        return read.call(this, internal)
      }
    }
  }

  // Not a fault: a glyph shared by several letters only remembers the first, so keep them per layout
  const substituting = prototypeWith(inner._layoutEngine?.engine, 'substitute')
  if (substituting !== undefined && substituting.mended !== true) {
    substituting.mended = true
    const substitute = substituting.substitute as (run: object) => void
    substituting.substitute = function (
      this: { glyphInfos?: Array<{ codePoints: number[] }> | null },
      run: object
    ) {
      substitute.call(this, run)
      const infos = this.glyphInfos
      if (infos)
        letters.set(
          run,
          infos.map(({ codePoints }) => [...codePoints])
        )
    }
  }

  const positioning = prototypeWith(inner._layoutEngine?.engine?.GPOSProcessor, 'applyAnchor')
  if (positioning !== undefined && positioning.mended !== true) {
    positioning.mended = true
    const NO_PLACE = new Error('no anchor')
    const apply = positioning.applyAnchor as (...args: unknown[]) => void
    const lookup = positioning.applyLookup as (...args: unknown[]) => boolean
    positioning.applyAnchor = function (
      this: unknown,
      mark: { markAnchor?: unknown } | null,
      base: unknown,
      index: unknown
    ) {
      if (base === null || base === undefined || !mark?.markAnchor) throw NO_PLACE
      apply.call(this, mark, base, index)
    }
    positioning.applyLookup = function (this: unknown, ...args: unknown[]) {
      try {
        return lookup.apply(this, args)
      } catch (error) {
        if (error === NO_PLACE) return false
        throw error
      }
    }
  }
}

export function collectionFaces(bytes: Uint8Array): FontProbe[] | null {
  const parsed = fontkit.create(bytes as Buffer) as unknown as { fonts?: Font[] }
  return parsed.fonts === undefined ? null : parsed.fonts
}

export function factsOf(font: FontProbe): FontFacts {
  const inner = font as unknown as {
    directory?: { tables?: Record<string, unknown> }
    variationAxes?: Record<string, unknown>
    fvar?: { axis?: Array<{ axisTag?: string; defaultValue?: number }> } | null
    'OS/2'?: {
      usWeightClass?: number
      fsSelection?: { italic?: boolean }
      fsType?: FsType | number | null
    } | null
    head?: { macStyle?: { italic?: boolean } } | null
    post?: { italicAngle?: number } | null
    subfamilyName?: string | null
    postscriptName?: string | null
  }
  const wght = inner.fvar?.axis?.find((axis) => axis.axisTag === 'wght')
  const fsType = fsTypeOf(inner['OS/2']?.fsType)
  return {
    tables: Object.keys(inner.directory?.tables ?? {}),
    axes: Object.keys(inner.variationAxes ?? {}),
    weightClass: inner['OS/2']?.usWeightClass,
    italic: italicOf(inner),
    defaultWeight: wght?.defaultValue,
    version: parseFontVersion((font as unknown as { version?: string }).version),
    ...(fsType === undefined
      ? {}
      : { embedding: embeddingOf(fsType), noSubsetting: fsType.noSubsetting }),
    read: FACTS_VERSION
  }
}

type FsType = {
  noEmbedding?: boolean
  viewOnly?: boolean
  editable?: boolean
  noSubsetting?: boolean
  bitmapOnly?: boolean
}

function fsTypeOf(raw: FsType | number | null | undefined): FsType | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw === 'number') {
    return {
      noEmbedding: (raw & 0x0002) !== 0,
      viewOnly: (raw & 0x0004) !== 0,
      editable: (raw & 0x0008) !== 0,
      noSubsetting: (raw & 0x0100) !== 0,
      bitmapOnly: (raw & 0x0200) !== 0
    }
  }
  return raw
}

export function embeddingOf(fsType: FsType): FontFacts['embedding'] {
  if (fsType.bitmapOnly === true) return 'bitmap-only'
  if (fsType.editable === true) return 'editable'
  if (fsType.viewOnly === true) return 'preview'
  if (fsType.noEmbedding === true) return 'restricted'
  return 'installable'
}

function italicOf(inner: {
  'OS/2'?: { fsSelection?: { italic?: boolean } } | null
  head?: { macStyle?: { italic?: boolean } } | null
  post?: { italicAngle?: number } | null
  subfamilyName?: string | null
  postscriptName?: string | null
}): boolean | undefined {
  const bit = inner['OS/2']?.fsSelection?.italic
  const macBit = inner.head?.macStyle?.italic
  const angle = inner.post?.italicAngle
  const named = /italic|oblique/i.test(`${inner.subfamilyName ?? ''} ${inner.postscriptName ?? ''}`)
  if (bit === undefined && macBit === undefined && angle === undefined && !named) return undefined
  return bit === true || macBit === true || (angle !== undefined && angle !== 0) || named
}

export function namesOf(font: FontProbe): { family: string; subfamily: string } {
  const records =
    (font as unknown as { name?: { records?: Record<string, Record<string, string>> } }).name
      ?.records ?? {}
  const pick = (key: string): string | undefined => {
    const entry = records[key]
    if (entry === undefined) return undefined
    return entry.en ?? Object.values(entry)[0]
  }
  return {
    family: pick('preferredFamily') ?? pick('fontFamily') ?? font.familyName ?? '',
    subfamily: pick('preferredSubfamily') ?? pick('fontSubfamily') ?? font.subfamilyName ?? ''
  }
}

/** Above every glyph number a font can have */
const DRAWN = 0x10000

/** Adds shapes of our own to the part of a font that goes into the PDF. Null for fonts that can't take them */
function drawer(
  subset: Subset2,
  font: Font
): ((outline: Outline, advance: number) => number) | null {
  if (subset.glyphEncoder === undefined) return null
  const own = new Map<number, { outline: Outline; advance: number }>()
  const add = subset._addGlyph.bind(subset)
  subset._addGlyph = (id) => {
    const shape = own.get(id)
    if (shape === undefined) return add(id)
    const { outline, advance } = shape
    const bytes = trueTypeOutline(outline)
    if (bytes === null) throw new Error('This outline has curves a TrueType font has no room for')
    const lefts = outline.commands.flatMap(({ args }) => args.filter((_, at) => at % 2 === 0))
    subset.glyf.push(bytes)
    subset.loca.offsets.push(subset.offset)
    subset.hmtx.metrics.push({
      advance,
      bearing: lefts.length === 0 ? 0 : lefts.reduce((a, b) => Math.min(a, b))
    })
    subset.offset += bytes.length
    return subset.glyf.length - 1
  }
  const { maxp } = font as unknown as { maxp: { maxPoints: number; maxContours: number } }
  return (outline, advance) => {
    const id = DRAWN + own.size
    own.set(id, { outline, advance })
    const { commands } = outline
    maxp.maxPoints = Math.max(
      maxp.maxPoints,
      commands.reduce((sum, { args }) => sum + args.length / 2, 0)
    )
    maxp.maxContours = Math.max(
      maxp.maxContours,
      commands.filter(({ command }) => command === 'moveTo').length
    )
    return subset.glyphs.push(id) - 1
  }
}

export function pdfLibFontkit(): PdfLibFontkit {
  const adapter = {
    create(bytes: Uint8Array, postscriptName?: string): unknown {
      const font = open(bytes, postscriptName)
      const mutable = font as unknown as Record<string, unknown>
      const createSubset = (mutable.createSubset as () => Subset2).bind(font)

      const tables = (font as unknown as { directory?: { tables?: Record<string, unknown> } })
        .directory?.tables
      mutable.cff = tables !== undefined && ('CFF ' in tables || 'CFF2' in tables)

      mutable.createSubset = (): unknown => {
        const subset = createSubset()
        const drawGlyph = drawer(subset, font)
        return {
          ...(drawGlyph === null ? {} : { drawGlyph }),
          cff: subset.cff,
          includeGlyph: (glyph: never) => subset.includeGlyph(glyph),
          // The same shape once more, for when it stands for another letter
          repeatGlyph: (id: number) => subset.glyphs.push(id) - 1,
          encodeStream: () => {
            const handlers: Record<string, ((payload: never) => void) | undefined> = {}
            const stream = {
              on(event: string, callback: (payload: never) => void) {
                handlers[event] = callback
                return stream
              }
            }
            queueMicrotask(() => {
              let bytes: Uint8Array
              try {
                bytes = subset.encode()
              } catch (error) {
                handlers.error?.(
                  (error instanceof Error ? error : new Error(String(error))) as never
                )
                return
              }
              handlers.data?.(bytes as never)
              handlers.end?.(new Uint8Array() as never)
            })
            return stream
          }
        }
      }

      return font
    }
  }

  return adapter as unknown as PdfLibFontkit
}
