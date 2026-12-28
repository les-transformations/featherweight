import { existsSync, readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import {
  collectionFaceCount,
  extractFace,
  fileChecksum,
  isFontCollection
} from '../src/lib/fontCollection'
import { screenFontFile } from '../src/lib/fontFile'
import {
  collectionFaces,
  createProbe,
  factsOf,
  namesOf,
  pdfLibFontkit
} from '../src/ui/fontkitAdapter'

const u32 = (bytes: Uint8Array, at: number, value: number): void => {
  bytes[at] = (value >>> 24) & 0xff
  bytes[at + 1] = (value >>> 16) & 0xff
  bytes[at + 2] = (value >>> 8) & 0xff
  bytes[at + 3] = value & 0xff
}
const u16 = (bytes: Uint8Array, at: number, value: number): void => {
  bytes[at] = (value >>> 8) & 0xff
  bytes[at + 1] = value & 0xff
}
const readU32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
const tagAt = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])

function buildCollection(): { bytes: Uint8Array; tables: Record<string, Uint8Array> } {
  const head = new Uint8Array(54).map((_, i) => (i * 7 + 3) & 0xff)
  const hhea = new Uint8Array(36).map((_, i) => (i * 13 + 1) & 0xff)
  const zzzz = new Uint8Array([9, 8, 7, 6, 5])
  const bytes = new Uint8Array(224)
  bytes.set([0x74, 0x74, 0x63, 0x66], 0) // 'ttcf'
  u16(bytes, 4, 1)
  u16(bytes, 6, 0)
  u32(bytes, 8, 2)
  u32(bytes, 12, 20)
  u32(bytes, 16, 80)
  const dir = (at: number, entries: Array<[string, number, number]>): void => {
    u32(bytes, at, 0x00010000)
    u16(bytes, at + 4, entries.length)
    entries.forEach(([tag, offset, length], i) => {
      const e = at + 12 + i * 16
      bytes.set(
        [...tag].map((c) => c.charCodeAt(0)),
        e
      )
      u32(bytes, e + 4, 0x12345678)
      u32(bytes, e + 8, offset)
      u32(bytes, e + 12, length)
    })
  }
  dir(20, [
    ['head', 124, 54],
    ['hhea', 180, 36],
    ['zzzz', 216, 5]
  ])
  dir(80, [
    ['head', 124, 54],
    ['zzzz', 216, 5]
  ])
  bytes.set(head, 124)
  bytes.set(hhea, 180)
  bytes.set(zzzz, 216)
  return { bytes, tables: { head, hhea, zzzz } }
}

describe('fontCollection', () => {
  it('recognises a collection and counts its faces', () => {
    const { bytes } = buildCollection()
    expect(isFontCollection(bytes)).toBe(true)
    expect(collectionFaceCount(bytes)).toBe(2)
    const single = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(isFontCollection(single)).toBe(false)
    expect(collectionFaceCount(single)).toBe(0)
  })

  it('one face as a single SFNT: directory, table bytes, alignment, checksum', () => {
    const { bytes, tables } = buildCollection()
    const out = extractFace(bytes, 0)

    expect(out.length).toBe(12 + 3 * 16 + 56 + 36 + 8)
    expect(readU32(out, 0)).toBe(0x00010000)
    expect((out[4] << 8) | out[5]).toBe(3)
    expect([tagAt(out, 12), tagAt(out, 28), tagAt(out, 44)]).toEqual(['head', 'hhea', 'zzzz'])
    expect([readU32(out, 12 + 8), readU32(out, 28 + 8), readU32(out, 44 + 8)]).toEqual([
      60, 116, 152
    ])
    expect(out.subarray(116, 116 + 36)).toEqual(tables.hhea)
    expect(out.subarray(152, 152 + 5)).toEqual(tables.zzzz)
    expect(out.subarray(60, 68)).toEqual(tables.head.subarray(0, 8))
    expect(out.subarray(72, 60 + 54)).toEqual(tables.head.subarray(12))
    expect(fileChecksum(out)).toBe(0xb1b0afba)
  })

  it('a second face sharing tables comes out with its own directory', () => {
    const { bytes, tables } = buildCollection()
    const out = extractFace(bytes, 1)
    expect((out[4] << 8) | out[5]).toBe(2)
    expect([tagAt(out, 12), tagAt(out, 28)]).toEqual(['head', 'zzzz'])
    expect(out.subarray(readU32(out, 28 + 8), readU32(out, 28 + 8) + 5)).toEqual(tables.zzzz)
    expect(fileChecksum(out)).toBe(0xb1b0afba)
  })

  it('throws for a missing face', () => {
    const { bytes } = buildCollection()
    expect(() => extractFace(bytes, 2)).toThrow(RangeError)
    expect(() => extractFace(bytes, -1)).toThrow(RangeError)
  })
})

describe('fontCollection: rejects broken input', () => {
  it('truncated header: not enough offsets in the file', () => {
    const { bytes } = buildCollection()
    expect(collectionFaceCount(bytes.subarray(0, 14))).toBe(0)
    expect(() => extractFace(bytes.subarray(0, 14), 0)).toThrow(RangeError)
  })

  it('face header points outside the file', () => {
    const { bytes } = buildCollection()
    u32(bytes, 12, 5000)
    expect(() => extractFace(bytes, 0)).toThrow(/outside the file/)
  })

  it('table points outside the file', () => {
    const { bytes } = buildCollection()
    const short = bytes.subarray(0, 124)
    expect(() => extractFace(short, 0)).toThrow(/outside the file/)
    const whole = buildCollection().bytes
    u32(whole, 20 + 12 + 8, 1000)
    expect(() => extractFace(whole, 0)).toThrow(/outside the file/)
  })

  it('rejects a table with an abnormal length without producing a huge output', () => {
    const { bytes } = buildCollection()
    u32(bytes, 20 + 12 + 12, 0x7fffff00)
    expect(() => extractFace(bytes, 0)).toThrow(RangeError)
  })

  it('rejects zero or absurd table counts', () => {
    const zero = buildCollection().bytes
    u16(zero, 20 + 4, 0)
    expect(() => extractFace(zero, 0)).toThrow(/tables/)
    const many = buildCollection().bytes
    u16(many, 20 + 4, 60000)
    expect(() => extractFace(many, 0)).toThrow(RangeError)
  })

  it('rejects a tag that is not ASCII', () => {
    const { bytes } = buildCollection()
    bytes[20 + 12] = 0xff
    expect(() => extractFace(bytes, 0)).toThrow(/tag/)
  })

  it('does not treat a header with an absurd face count as a collection', () => {
    const { bytes } = buildCollection()
    u32(bytes, 8, 100000)
    expect(collectionFaceCount(bytes)).toBe(0)
  })
})

const HELVETICA = '/System/Library/Fonts/Helvetica.ttc'
const GOTHIC = '/System/Library/Fonts/AppleSDGothicNeo.ttc'

describe.skipIf(!existsSync(HELVETICA))('macOS Helvetica.ttc (real local file)', () => {
  const bytes = existsSync(HELVETICA) ? new Uint8Array(readFileSync(HELVETICA)) : new Uint8Array()

  it('an extracted face reads as a single font with the same names and glyph count', () => {
    const faces = collectionFaces(bytes)
    expect(faces).not.toBeNull()
    const index = (faces ?? []).findIndex((face) => namesOf(face).subfamily === 'Bold')
    expect(index).toBeGreaterThanOrEqual(0)
    const single = extractFace(bytes, index)
    const probe = createProbe(single)
    expect(namesOf(probe)).toEqual({ family: 'Helvetica', subfamily: 'Bold' })
    expect(probe.numGlyphs).toBe((faces ?? [])[index].numGlyphs)
    expect(screenFontFile(factsOf(probe)).ok).toBe(true)
    expect(fileChecksum(single)).toBe(0xb1b0afba)
  })

  it('reads every Italic or Oblique face as italic', () => {
    const faces = collectionFaces(bytes) ?? []
    expect(faces.length).toBeGreaterThan(0)
    for (const face of faces) {
      const names = namesOf(face)
      expect([names.subfamily, factsOf(face).italic]).toEqual([
        names.subfamily,
        /italic|oblique/i.test(names.subfamily)
      ])
    }
  })

  it('subset, embed and save an extracted face, then reopen it', async () => {
    const single = extractFace(bytes, 0)
    const document = await PDFDocument.create()
    document.registerFontkit(pdfLibFontkit())
    const font = await document.embedFont(single, { subset: true })
    const page = document.addPage([400, 100])
    page.drawText('Helvetica from a .ttc: 1st, 2nd', { x: 20, y: 40, size: 24, font })
    const out = await document.save()
    expect(out.length).toBeLessThan(200_000)
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1)
  })
})

const NEUE = '/System/Library/Fonts/HelveticaNeue.ttc'

describe.skipIf(!existsSync(NEUE))(
  'macOS HelveticaNeue.ttc: Medium Italic with the italic bit off (real local file)',
  () => {
    it('Medium Italic is italic, Medium is upright', () => {
      const faces = collectionFaces(new Uint8Array(readFileSync(NEUE))) ?? []
      const by = (sub: string): boolean | undefined => {
        const face = faces.find((candidate) => namesOf(candidate).subfamily === sub)
        expect(face).toBeDefined()
        return face === undefined ? undefined : factsOf(face).italic
      }
      expect(by('Medium Italic')).toBe(true)
      expect(by('Thin Italic')).toBe(true)
      expect(by('Medium')).toBe(false)
      expect(by('Bold')).toBe(false)
    })
  }
)

const FUTURA = '/System/Library/Fonts/Supplemental/Futura.ttc'
const DIN = '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf'

describe.skipIf(
  !existsSync(NEUE) || !existsSync(GOTHIC) || !existsSync(FUTURA) || !existsSync(DIN)
)('macOS embedding flags in real files', () => {
  const faceOf = (path: string, family: string, sub: string): ReturnType<typeof factsOf> => {
    const faces = collectionFaces(new Uint8Array(readFileSync(path))) ?? []
    const face = faces.find(
      (candidate) => namesOf(candidate).family === family && namesOf(candidate).subfamily === sub
    )
    expect(face).toBeDefined()
    return factsOf(face as NonNullable<typeof face>)
  }

  it('Installable, Editable and Preview pass', () => {
    expect(faceOf(NEUE, 'Helvetica Neue', 'Regular').embedding).toBe('installable')
    expect(faceOf(GOTHIC, 'Apple SD Gothic Neo', 'Regular').embedding).toBe('editable')
    const futura = faceOf(FUTURA, 'Futura', 'Medium')
    expect(futura.embedding).toBe('preview')
    expect(screenFontFile(futura).ok).toBe(true)
    const din = factsOf(createProbe(new Uint8Array(readFileSync(DIN))))
    expect(din.embedding).toBe('preview')
    expect(screenFontFile(din).ok).toBe(true)
  })
})

describe.skipIf(!existsSync(GOTHIC))(
  'macOS AppleSDGothicNeo.ttc: CFF collection (real local file)',
  () => {
    it('extracts the Regular face and embeds a subset of non-Latin text', async () => {
      const bytes = new Uint8Array(readFileSync(GOTHIC))
      const faces = collectionFaces(bytes) ?? []
      const index = faces.findIndex((face) => {
        const names = namesOf(face)
        return names.family === 'Apple SD Gothic Neo' && names.subfamily === 'Regular'
      })
      expect(index).toBeGreaterThanOrEqual(0)
      const single = extractFace(bytes, index)
      const probe = createProbe(single)
      expect(screenFontFile(factsOf(probe)).ok).toBe(true)
      expect(probe.hasGlyphForCodePoint('\ud55c'.codePointAt(0) ?? 0)).toBe(true)

      const document = await PDFDocument.create()
      document.registerFontkit(pdfLibFontkit())
      const font = await document.embedFont(single, { subset: true })
      const page = document.addPage([400, 100])
      page.drawText('\uc560\ud50c \uc0b0\ub3cc\uace0\ub515 \ub124\uc624 \ud55c\uae00 1st', {
        x: 20,
        y: 40,
        size: 24,
        font
      })
      const out = await document.save()
      expect(out.length).toBeLessThan(400_000)
      expect((await PDFDocument.load(out)).getPageCount()).toBe(1)
    }, 30_000)
  }
)
