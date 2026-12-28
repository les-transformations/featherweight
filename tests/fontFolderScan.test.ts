import { describe, expect, it, vi } from 'vitest'

type FakeFace = {
  family: string
  subfamily: string
  weight: number
  italic: boolean
  variable?: boolean
  glyphs?: string
  version?: string
  numGlyphs?: number
  broken?: boolean
  embedding?: 'installable' | 'editable' | 'preview' | 'restricted' | 'bitmap-only'
  glyphsThrow?: boolean
}

const { registry } = vi.hoisted(() => ({ registry: new Map<string, FakeFace[]>() }))

const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)
const encode = (text: string): Uint8Array => new TextEncoder().encode(text)

vi.mock('../src/ui/fontkitAdapter', () => {
  type FaceObject = {
    _face: FakeFace
    numGlyphs: number
    hasGlyphForCodePoint: (p: number) => boolean
  }
  const faceObject = (face: FakeFace): FaceObject => ({
    _face: face,
    numGlyphs: face.numGlyphs ?? 100,
    hasGlyphForCodePoint: (point: number) => {
      if (face.glyphsThrow === true) throw new Error('broken glyf')
      return face.glyphs === undefined || [...face.glyphs].some((c) => c.codePointAt(0) === point)
    }
  })
  const lookup = (bytes: Uint8Array): { faces: FakeFace[]; name: string; index: number } => {
    const [name, index] = decode(bytes).split('#')
    const faces = registry.get(name)
    if (faces === undefined) throw new Error('not a font')
    return { faces, name, index: index === undefined ? 0 : Number(index) }
  }
  return {
    collectionFaces: (bytes: Uint8Array) => {
      const { faces, name } = lookup(bytes)
      return name.endsWith('.ttc') ? faces.map(faceObject) : null
    },
    createProbe: (bytes: Uint8Array) => {
      const { faces, index } = lookup(bytes)
      const face = faces[index]
      if (face === undefined || face.broken) throw new Error('broken')
      return faceObject(face)
    },
    namesOf: (face: FaceObject) => ({
      family: face._face.family,
      subfamily: face._face.subfamily
    }),
    factsOf: (face: FaceObject) => {
      if (face._face.broken) throw new Error('broken')
      return {
        tables: ['glyf'],
        axes: face._face.variable === true ? ['wght'] : [],
        weightClass: face._face.weight,
        italic: face._face.italic,
        version: face._face.version,
        embedding: face._face.embedding
      }
    }
  }
})

vi.mock('../src/lib/fontCollection', () => ({
  extractFace: (bytes: Uint8Array, index: number) => encode(`${decode(bytes)}#${index}`)
}))

import { fontKey } from '../src/lib/fontInventory'
import { FontUsage } from '../src/lib/types'

const k = (family: string, style: string): string => fontKey({ family, style })
import { findFontFiles } from '../src/ui/fontFolder'

function fakeFile(name: string, faces: FakeFace[], unreadable = false): File {
  registry.set(name, faces)
  return {
    name,
    arrayBuffer: async () => {
      if (unreadable) throw new Error('cannot read')
      return encode(name).buffer
    }
  } as unknown as File
}

function usage(
  family: string,
  style: string,
  weight: number,
  italic = false,
  chars?: string
): FontUsage {
  return {
    family,
    style,
    weight,
    italic,
    nodeCount: 1,
    charCount: 10,
    nodeIds: ['1:1'],
    ...(chars === undefined ? {} : { codePoints: [...chars].map((c) => c.codePointAt(0) ?? 0) })
  }
}

const progress = (): void => undefined
const regular = (family: string, extra: Partial<FakeFace> = {}): FakeFace => ({
  family,
  subfamily: 'Regular',
  weight: 400,
  italic: false,
  ...extra
})

describe('findFontFiles: picks only usable candidates', () => {
  it('picks the static file even when a variable one with the same name comes first', async () => {
    const files = [
      fakeFile('Montserrat-VariableFont_wght.ttf', [regular('Montserrat', { variable: true })]),
      fakeFile('Montserrat-Regular.ttf', [regular('Montserrat')])
    ]
    const result = await findFontFiles(files, [usage('Montserrat', 'Regular', 400)], progress)
    expect(result.found.get(k('Montserrat', 'Regular'))?.fileName).toBe('Montserrat-Regular.ttf')
    expect(result.reasons.size).toBe(0)
    expect(result.unreadable).toBe(0)
  })

  it('variable-only when that is all there is', async () => {
    const files = [
      fakeFile('Montserrat-VariableFont_wght.ttf', [regular('Montserrat', { variable: true })])
    ]
    const result = await findFontFiles(files, [usage('Montserrat', 'Regular', 400)], progress)
    expect(result.found.size).toBe(0)
    expect(result.reasons.get(k('Montserrat', 'Regular'))).toBe('variable-only')
  })

  it('style-missing when the family exists, family-missing when it does not', async () => {
    const files = [fakeFile('Montserrat-Regular.ttf', [regular('Montserrat')])]
    const result = await findFontFiles(
      files,
      [usage('Montserrat', 'Bold', 700), usage('Nexa', 'Heavy', 900)],
      progress
    )
    expect(result.reasons.get(k('Montserrat', 'Bold'))).toBe('style-missing')
    expect(result.reasons.get(k('Nexa', 'Heavy'))).toBe('family-missing')
  })

  it('unreadable files make a missing font "not fully checked", not "missing"', async () => {
    const files = [
      fakeFile('broken.ttf', [], true),
      fakeFile('Montserrat-Regular.ttf', [regular('Montserrat')])
    ]
    const result = await findFontFiles(
      files,
      [usage('Montserrat', 'Regular', 400), usage('Nexa', 'Heavy', 900)],
      progress
    )
    expect(result.found.has(k('Montserrat', 'Regular'))).toBe(true)
    expect(result.unreadable).toBe(1)
    expect(result.reasons.get(k('Nexa', 'Heavy'))).toBe('unchecked')
  })

  it('counts files that do not parse as fonts and carries on', async () => {
    const files = [
      fakeFile('Montserrat-Broken.otf', [regular('Montserrat', { broken: true })]),
      fakeFile('Montserrat-Regular.ttf', [regular('Montserrat')])
    ]
    const result = await findFontFiles(files, [usage('Montserrat', 'Regular', 400)], progress)
    expect(result.found.has(k('Montserrat', 'Regular'))).toBe(true)
    expect(result.unreadable).toBe(1)
  })
})

describe('findFontFiles: collections and several candidates', () => {
  it('takes only the matching face from a TTC and notes it in the file name', async () => {
    const files = [
      fakeFile('HelveticaNeue.ttc', [
        regular('Helvetica Neue'),
        { family: 'Helvetica Neue', subfamily: 'Bold', weight: 700, italic: false },
        { family: 'Helvetica Neue', subfamily: 'Italic', weight: 400, italic: true }
      ])
    ]
    const result = await findFontFiles(files, [usage('Helvetica Neue', 'Bold', 700)], progress)
    const found = result.found.get(k('Helvetica Neue', 'Bold'))
    expect(found?.fileName).toBe('HelveticaNeue.ttc (Bold)')
    expect(decode(found?.bytes ?? new Uint8Array())).toBe('HelveticaNeue.ttc#1')
  })

  it("picks the file that covers the document's text and lists the alternatives", async () => {
    const files = [
      fakeFile('NotoSans-Regular.ttf', [regular('Noto Sans', { glyphs: 'abc', version: '2.0' })]),
      fakeFile('NotoSansFull-Regular.ttf', [
        regular('Noto Sans', { glyphs: 'abc\ud55c', version: '1.0' })
      ])
    ]
    const result = await findFontFiles(
      files,
      [usage('Noto Sans', 'Regular', 400, false, 'a\ud55c')],
      progress
    )
    const found = result.found.get(k('Noto Sans', 'Regular'))
    expect(found?.fileName).toBe('NotoSansFull-Regular.ttf')
    expect(found?.missingGlyphs).toBe(0)
    expect(found?.alternatives).toBe(1)
  })

  it('picks the newer version when both cover the text, whatever the order', async () => {
    const older = fakeFile('Inter-Regular.ttf', [regular('Inter', { version: '3.019' })])
    const newer = fakeFile('Inter-Regular-4.ttf', [regular('Inter', { version: '4.001' })])
    for (const order of [
      [older, newer],
      [newer, older]
    ]) {
      const result = await findFontFiles(order, [usage('Inter', 'Regular', 400)], progress)
      expect(result.found.get(k('Inter', 'Regular'))?.fileName).toBe('Inter-Regular-4.ttf')
    }
  })
})

describe('findFontFiles: limits', () => {
  it('counts unread files over the limit and marks missing fonts as not fully checked', async () => {
    const files = ['a.ttf', 'b.ttf', 'c.ttf', 'd.ttf'].map((name) =>
      fakeFile(name, [regular('Other')])
    )
    const result = await findFontFiles(files, [usage('Nexa', 'Heavy', 900)], progress, {
      fileCap: 2
    })
    expect(result.unread).toBe(2)
    expect(result.reasons.get(k('Nexa', 'Heavy'))).toBe('unchecked')
  })

  it('stops and reports when the chosen bytes pass the limit', async () => {
    const files = [fakeFile('Montserrat-Regular.ttf', [regular('Montserrat')])]
    const result = await findFontFiles(files, [usage('Montserrat', 'Regular', 400)], progress, {
      retainedBytesCap: 4
    })
    expect(result.memoryCapped).toBe(true)
    expect(result.found.size).toBe(0)
    expect(result.reasons.get(k('Montserrat', 'Regular'))).toBe('unchecked')
  })
})

describe('findFontFiles: files that forbid embedding', () => {
  it('restricted when only forbidden files exist, otherwise the allowed one', async () => {
    const restricted = fakeFile('Corp-Regular.ttf', [regular('Corp', { embedding: 'restricted' })])
    const only = await findFontFiles([restricted], [usage('Corp', 'Regular', 400)], progress)
    expect(only.found.size).toBe(0)
    expect(only.reasons.get(k('Corp', 'Regular'))).toBe('restricted')

    const allowed = fakeFile('Corp-Regular-Web.ttf', [regular('Corp', { embedding: 'preview' })])
    const both = await findFontFiles(
      [restricted, allowed],
      [usage('Corp', 'Regular', 400)],
      progress
    )
    expect(both.found.get(k('Corp', 'Regular'))?.fileName).toBe('Corp-Regular-Web.ttf')
  })
})

describe('findFontFiles: files whose glyph lookup throws', () => {
  it('skips that candidate and finds the font in the next file', async () => {
    const files = [
      fakeFile('Nexa-Heavy-Broken.ttf', [
        { family: 'Nexa', subfamily: 'Heavy', weight: 900, italic: false, glyphsThrow: true }
      ]),
      fakeFile('Nexa-Heavy.ttf', [
        { family: 'Nexa', subfamily: 'Heavy', weight: 900, italic: false }
      ])
    ]
    const result = await findFontFiles(files, [usage('Nexa', 'Heavy', 900, false, 'ab')], progress)
    expect(result.found.get(k('Nexa', 'Heavy'))?.fileName).toBe('Nexa-Heavy.ttf')
    expect(result.brokenFaces).toBe(1)
    expect(result.error).toBeUndefined()
  })

  it('not fully checked, rather than missing, when every candidate is broken', async () => {
    const files = [
      fakeFile('Nexa-Heavy-Broken.ttf', [
        { family: 'Nexa', subfamily: 'Heavy', weight: 900, italic: false, glyphsThrow: true }
      ])
    ]
    const result = await findFontFiles(files, [usage('Nexa', 'Heavy', 900, false, 'ab')], progress)
    expect(result.found.size).toBe(0)
    expect(result.reasons.get(k('Nexa', 'Heavy'))).toBe('unchecked')
  })
})
