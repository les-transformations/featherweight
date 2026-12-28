import { describe, expect, it, vi } from 'vitest'

type FakeFace = {
  family: string
  subfamily: string
  weight: number
  italic: boolean
  version?: string
  broken?: boolean
}

const { registry } = vi.hoisted(() => ({ registry: new Map<string, FakeFace[]>() }))

const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)
const encode = (text: string): Uint8Array => new TextEncoder().encode(text)

vi.mock('../src/ui/fontkitAdapter', () => {
  type FaceObject = { _face: FakeFace; numGlyphs: number; hasGlyphForCodePoint: () => boolean }
  const faceObject = (face: FakeFace): FaceObject => ({
    _face: face,
    numGlyphs: 100,
    hasGlyphForCodePoint: () => true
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
    namesOf: (face: FaceObject) => {
      if (face._face.broken) throw new Error('broken name table')
      return { family: face._face.family, subfamily: face._face.subfamily }
    },
    factsOf: (face: FaceObject) => ({
      tables: ['glyf'],
      axes: [],
      weightClass: face._face.weight,
      italic: face._face.italic,
      version: face._face.version
    })
  }
})

vi.mock('../src/lib/fontCollection', () => ({
  extractFace: (bytes: Uint8Array, index: number) => encode(`${decode(bytes)}#${index}`)
}))

import { fontKey } from '../src/lib/fontInventory'
import { FontUsage } from '../src/lib/types'
import { findFontFiles } from '../src/ui/fontFolder'

const k = (family: string, style: string): string => fontKey({ family, style })

function fakeFile(name: string, faces: FakeFace[], size = 1000): File {
  registry.set(name, faces)
  return { name, size, arrayBuffer: async () => encode(name).buffer } as unknown as File
}

const usage = (family: string, style: string, weight: number, size?: number): FontUsage => ({
  family,
  style,
  weight,
  italic: false,
  nodeCount: 1,
  charCount: 10,
  nodeIds: ['1:1'],
  ...(size === undefined ? {} : { size })
})

const progress = (): void => undefined

describe('findFontFiles: the match tier comes before the version', () => {
  it('a newer Book with the same weight does not beat an older exact Regular', async () => {
    const regular = fakeFile('Example-Regular.ttf', [
      { family: 'Example', subfamily: 'Regular', weight: 400, italic: false, version: '1.0' }
    ])
    const book = fakeFile('Example-Book.ttf', [
      { family: 'Example', subfamily: 'Book', weight: 400, italic: false, version: '2.0' }
    ])
    for (const order of [
      [regular, book],
      [book, regular]
    ]) {
      const result = await findFontFiles(order, [usage('Example', 'Regular', 400)], progress)
      const found = result.found.get(k('Example', 'Regular'))
      expect(found?.fileName).toBe('Example-Regular.ttf')
      expect(found?.tier).toBe(0)
      expect(found?.alternatives).toBe(0)
    }
  })

  it('uses another style of the same weight only without an exact name', async () => {
    const files = [
      fakeFile('Example-Book.ttf', [
        { family: 'Example', subfamily: 'Book', weight: 400, italic: false }
      ])
    ]
    const result = await findFontFiles(files, [usage('Example', 'Regular', 400)], progress)
    const found = result.found.get(k('Example', 'Regular'))
    expect(found?.fileName).toBe('Example-Book.ttf')
    expect(found?.tier).toBe(2)
  })

  it('keeps the first file read when tier and score are equal', async () => {
    const a = fakeFile('Example-A.ttf', [
      { family: 'Example', subfamily: 'Regular', weight: 400, italic: false, version: '1.0' }
    ])
    const b = fakeFile('Example-B.ttf', [
      { family: 'Example', subfamily: 'Regular', weight: 400, italic: false, version: '1.0' }
    ])
    expect(
      (await findFontFiles([a, b], [usage('Example', 'Regular', 400)], progress)).found.get(
        k('Example', 'Regular')
      )?.fileName
    ).toBe('Example-A.ttf')
    expect(
      (await findFontFiles([b, a], [usage('Example', 'Regular', 400)], progress)).found.get(
        k('Example', 'Regular')
      )?.fileName
    ).toBe('Example-B.ttf')
  })
})

describe('findFontFiles: a broken face in a collection', () => {
  it('not fully checked, rather than missing, when the wanted face is broken', async () => {
    const files = [
      fakeFile('Mixed.ttc', [
        { family: 'Other', subfamily: 'Regular', weight: 400, italic: false },
        { family: 'Wanted', subfamily: 'Regular', weight: 400, italic: false, broken: true }
      ])
    ]
    const result = await findFontFiles(files, [usage('Wanted', 'Regular', 400)], progress)
    expect(result.found.size).toBe(0)
    expect(result.unreadable).toBe(0)
    expect(result.brokenFaces).toBe(1)
    expect(result.reasons.get(k('Wanted', 'Regular'))).toBe('unchecked')
  })

  it('still finds good faces next to a broken one', async () => {
    const files = [
      fakeFile('Mixed.ttc', [
        { family: 'Wanted', subfamily: 'Regular', weight: 400, italic: false },
        { family: 'Other', subfamily: 'Regular', weight: 400, italic: false, broken: true }
      ])
    ]
    const result = await findFontFiles(files, [usage('Wanted', 'Regular', 400)], progress)
    expect(result.found.get(k('Wanted', 'Regular'))?.fileName).toBe('Mixed.ttc (Regular)')
    expect(result.brokenFaces).toBe(1)
  })
})

describe('findFontFiles: skips large files whose name does not match', () => {
  it('counts oversized files as unread, but reads large ones with a matching name', async () => {
    const files = [
      fakeFile(
        'AppleColorEmoji.ttc',
        [{ family: 'Apple Color Emoji', subfamily: 'Regular', weight: 400, italic: false }],
        183_000_000
      ),
      fakeFile(
        'HelveticaNeue.ttc',
        [{ family: 'Helvetica Neue', subfamily: 'Bold', weight: 700, italic: false }],
        60_000_000
      )
    ]
    const result = await findFontFiles(
      files,
      [usage('Helvetica Neue', 'Bold', 700), usage('Nexa', 'Heavy', 900)],
      progress,
      { restFileBytesCap: 32_000_000 }
    )
    expect(result.found.get(k('Helvetica Neue', 'Bold'))?.fileName).toBe('HelveticaNeue.ttc (Bold)')
    expect(result.unread).toBe(1)
    expect(result.reasons.get(k('Nexa', 'Heavy'))).toBe('unchecked')
  })
})

describe('findFontFiles: static instances by optical size (opsz)', () => {
  const inter = (): File[] => [
    fakeFile('Inter_18pt-SemiBold.ttf', [
      { family: 'Inter 18pt', subfamily: 'SemiBold', weight: 600, italic: false }
    ]),
    fakeFile('Inter_24pt-SemiBold.ttf', [
      { family: 'Inter 24pt', subfamily: 'SemiBold', weight: 600, italic: false }
    ]),
    fakeFile('Inter_28pt-SemiBold.ttf', [
      { family: 'Inter 28pt', subfamily: 'SemiBold', weight: 600, italic: false }
    ])
  ]

  it('finds families without an unsuffixed file (Inter, Merriweather), nearest to the text size', async () => {
    const small = await findFontFiles(inter(), [usage('Inter', 'SemiBold', 600, 14)], progress)
    expect(small.found.get(k('Inter', 'SemiBold'))?.fileName).toBe('Inter_18pt-SemiBold.ttf')
    expect(small.found.get(k('Inter', 'SemiBold'))?.tier).toBe(1)

    const large = await findFontFiles(inter(), [usage('Inter', 'SemiBold', 600, 40)], progress)
    expect(large.found.get(k('Inter', 'SemiBold'))?.fileName).toBe('Inter_28pt-SemiBold.ttf')

    const unknown = await findFontFiles(inter(), [usage('Inter', 'SemiBold', 600)], progress)
    expect(unknown.found.get(k('Inter', 'SemiBold'))?.fileName).toBe('Inter_18pt-SemiBold.ttf')
  })

  it('picks the nearest size whatever the file order', async () => {
    const reversed = inter().reverse()
    const result = await findFontFiles(reversed, [usage('Inter', 'SemiBold', 600, 22)], progress)
    expect(result.found.get(k('Inter', 'SemiBold'))?.fileName).toBe('Inter_24pt-SemiBold.ttf')
  })

  it('"no such weight", not "no such family", when only optical sizes exist', async () => {
    const result = await findFontFiles(inter(), [usage('Inter', 'Black', 900)], progress)
    expect(result.reasons.get(k('Inter', 'Black'))).toBe('style-missing')
  })
})

describe('findFontFiles: static width families (Condensed)', () => {
  const openSans = (): File[] => [
    fakeFile('OpenSans-Bold.ttf', [
      { family: 'Open Sans', subfamily: 'Bold', weight: 700, italic: false }
    ]),
    fakeFile('OpenSans_Condensed-Bold.ttf', [
      { family: 'Open Sans Condensed', subfamily: 'Bold', weight: 700, italic: false }
    ])
  ]

  it('"Condensed Bold" picks the Condensed file and "Bold" the normal width', async () => {
    const result = await findFontFiles(
      openSans(),
      [usage('Open Sans', 'Condensed Bold', 700), usage('Open Sans', 'Bold', 700)],
      progress
    )
    expect(result.found.get(k('Open Sans', 'Condensed Bold'))?.fileName).toBe(
      'OpenSans_Condensed-Bold.ttf'
    )
    expect(result.found.get(k('Open Sans', 'Bold'))?.fileName).toBe('OpenSans-Bold.ttf')
  })

  it('never uses the normal Bold when the Condensed file is missing', async () => {
    const result = await findFontFiles(
      [openSans()[0]],
      [usage('Open Sans', 'Condensed Bold', 700)],
      progress
    )
    expect(result.found.size).toBe(0)
    expect(result.reasons.get(k('Open Sans', 'Condensed Bold'))).toBe('style-missing')
  })
})
