import { t } from '../lib/i18n'
import * as fontkit from 'fontkit'
import { Font } from 'fontkit'

import { FontFacts, parseFontVersion } from '../lib/fontFile'
import { FACTS_VERSION } from '../lib/types'
import { PDFDocument } from 'pdf-lib'

export type FontProbe = Font

type PdfLibFontkit = Parameters<PDFDocument['registerFontkit']>[0]

type Subset2 = { includeGlyph: (glyph: never) => number; encode: () => Uint8Array; cff?: unknown }

function asFont(value: unknown): Font {
  const font = value as Font & { fonts?: unknown }
  if (font.fonts !== undefined) {
    throw new Error(t('font.ttc'))
  }
  measureEmptyGlyphs(font)
  return font
}

type Outlined = {
  id: number
  _font: { loca?: { offsets?: readonly number[] } }
  _getCBox: (internal?: boolean) => unknown
}

const NOTHING = Object.freeze({ minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 })
const patched = new WeakSet<object>()

/**
 * fontkit reads the size of a space from whatever comes next in the file. In IBM Plex Mono the space is the
 * very last glyph, so there is nothing to read and every text with a space in it fails.
 */
function measureEmptyGlyphs(font: Font): void {
  if ((font as unknown as { directory?: { tables?: object } }).directory?.tables === undefined)
    return
  if (!('glyf' in (font as unknown as { directory: { tables: object } }).directory.tables)) return
  let proto: object | null = Object.getPrototypeOf(font.getGlyph(0)) as object | null
  while (proto !== null && !Object.prototype.hasOwnProperty.call(proto, '_getCBox')) {
    proto = Object.getPrototypeOf(proto) as object | null
  }
  if (proto === null || patched.has(proto)) return
  patched.add(proto)
  const target = proto as Outlined
  const original = target._getCBox
  target._getCBox = function (this: Outlined, internal?: boolean): unknown {
    const offsets = this._font.loca?.offsets
    const empty = offsets !== undefined && offsets[this.id] === offsets[this.id + 1]
    return empty ? NOTHING : original.call(this, internal)
  }
}

export function createProbe(bytes: Uint8Array): FontProbe {
  return asFont(fontkit.create(bytes as Buffer))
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

export function pdfLibFontkit(): PdfLibFontkit {
  const adapter = {
    create(bytes: Uint8Array, postscriptName?: string): unknown {
      const font = asFont(fontkit.create(bytes as Buffer, postscriptName))
      const mutable = font as unknown as Record<string, unknown>
      const createSubset = (mutable.createSubset as () => Subset2).bind(font)

      const tables = (font as unknown as { directory?: { tables?: Record<string, unknown> } })
        .directory?.tables
      mutable.cff = tables !== undefined && ('CFF ' in tables || 'CFF2' in tables)

      mutable.createSubset = (): unknown => {
        const subset = createSubset()
        return {
          cff: subset.cff,
          includeGlyph: (glyph: never) => subset.includeGlyph(glyph),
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
