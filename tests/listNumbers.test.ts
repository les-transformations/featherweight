import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

import {
  Contour,
  contoursOf,
  formatAt,
  formatIndex,
  indexOf,
  readIndex
} from '../src/lib/listNumbers'
import { parseSvgText } from '../src/lib/svgText'
import { TextRunSource } from '../src/lib/types'
import { markersOf } from '../src/ui/listMarkers'
import { probeOf, sampleNamed, sourceOf } from './fixtures/listNumbers'

const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

async function read(source: TextRunSource, font: string): Promise<string[] | null> {
  const probe = probeOf(font)
  const markers = await markersOf(source, parseSvgText(source.svg, parseXml), async () => probe)
  return markers === null ? null : markers.map((marker) => marker.text)
}
const readSample = (name: string, only?: number): Promise<string[] | null> =>
  read(sourceOf(name, only), sampleNamed(name).font)

describe('list labels', () => {
  it('goes 1. a. i. and starts over, as Figma does', () => {
    expect([1, 2, 3, 4, 5, 6].map(formatAt)).toEqual([
      'decimal',
      'letters',
      'roman',
      'decimal',
      'letters',
      'roman'
    ])
  })

  it('writes and reads back every label', () => {
    expect([1, 26, 27, 28, 703].map((n) => formatIndex('letters', n))).toEqual([
      'a',
      'z',
      'aa',
      'ab',
      'aaa'
    ])
    expect([4, 9, 14, 40, 90, 400].map((n) => formatIndex('roman', n))).toEqual([
      'iv',
      'ix',
      'xiv',
      'xl',
      'xc',
      'cd'
    ])
    for (const format of ['decimal', 'letters', 'roman'] as const) {
      for (let n = 1; n <= 200; n += 1) expect(indexOf(format, formatIndex(format, n))).toBe(n)
    }
  })

  it('refuses letters that are not a number', () => {
    expect(indexOf('roman', 'iix')).toBeNull()
    expect(indexOf('roman', 'vv')).toBeNull()
    expect(indexOf('decimal', '07')).toBeNull()
  })
})

describe('reading the numbers Figma drew', () => {
  it('a long list', async () => {
    const all = Array.from({ length: 12 }, (_, i) => `${i + 1}.`)
    expect(await readSample('inter-bold-long')).toEqual(all)
  })

  it('a list that starts at another number: the handbook headings that all became 1.', async () => {
    for (let item = 0; item < 12; item += 1) {
      expect(await readSample('inter-bold-long', item)).toEqual([`${item + 1}.`])
    }
  })

  it('nested levels', async () => {
    const nested = ['1.', 'a.', 'i.', '1.', 'a.', 'b.', '2.', 'ii.', 'b.', '2.']
    expect(await readSample('inter-regular-deep')).toEqual(nested)
  })

  it('numbering starts again after plain text or a bullet on the same level', async () => {
    const mixed = ['1.', '1.', '•', '1.', '•', '2.', 'a.', 'b.']
    expect(await readSample('roboto-mix')).toEqual(mixed)
  })

  it('numbers that hang outside the text box, on paragraphs that wrap', async () => {
    expect(await readSample('inter-hanging-wrap')).toEqual(['1.', '2.'])
  })

  it('letters past z and Roman numerals', async () => {
    const letters = Array.from({ length: 28 }, (_, i) => `${formatIndex('letters', i + 1)}.`)
    const roman = Array.from({ length: 14 }, (_, i) => `${formatIndex('roman', i + 1)}.`)
    expect(await readSample('inter-alpha')).toEqual(letters)
    expect(await readSample('inter-roman')).toEqual(roman)
  })
})

describe('labels whose letters touch or look alike', () => {
  const box = (x: number, y: number, width: number, height: number): Contour => [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height]
  ]
  // A made-up font in em units: the arm of the "f" reaches over the full stop
  const font: Record<string, Contour[]> = {
    e: [box(0, -0.5, 0.4, 0.5)],
    f: [box(0, -0.7, 0.1, 0.7), box(0, -0.7, 0.5, 0.1)],
    g: [box(0, -0.5, 0.4, 0.1), box(0.3, -0.5, 0.1, 0.7)],
    '.': [box(0, -0.1, 0.1, 0.1)]
  }
  const shape = (label: string): readonly Contour[] | null => {
    const letters = [...label].map((letter) => font[letter])
    if (letters.some((letter) => letter === undefined)) return null
    return letters.flatMap((own, at) =>
      own.map((contour) => contour.map(([x, y]) => [x + at * 0.3, y] as const))
    )
  }
  const line = { x: 100, y: 20, fontSize: 10 }
  const drawn = (label: string): Contour[] =>
    (shape(label) ?? []).map((contour) =>
      contour.map(([x, y]) => [90 + x * 10, 20 + y * 10] as const)
    )

  it('are read as a whole', () => {
    expect(readIndex(drawn('f.'), line, 'letters', shape)).toBe(6)
    expect(readIndex(drawn('f.'), line, 'letters', shape, 6)).toBe(6)
  })

  it('but never as the number that was expected when the shapes say otherwise', () => {
    expect(readIndex(drawn('f.'), line, 'letters', shape, 5)).toBeNull()
    expect(readIndex(drawn('f.'), line, 'letters', shape, 7)).toBeNull()
  })
})

describe('never guesses a number', () => {
  const source = sourceOf('inter-bold-long')

  it('without outlines', async () => {
    expect(await read({ ...source, outline: undefined }, 'Inter Bold')).toBeNull()
  })

  it('when the outlines hold no numbers', async () => {
    const outline = '<svg><path d="M34.51 3.82V14H32.36V3.82H34.51Z" fill="black"/></svg>'
    expect(await read({ ...source, outline }, 'Inter Bold')).toBeNull()
  })

  it('when the shapes match no digit', async () => {
    const square = 'M10 4H20V14H10V4ZM23.57 12H25.96V14H23.57V12Z'
    const only = sourceOf('inter-bold-long', 0)
    expect(await read({ ...only, outline: `<path d="${square}"/>` }, 'Inter Bold')).toBeNull()
  })

  it('when two neighbours do not follow each other', async () => {
    // Items 1 and 3 on lines that belong together: something in between was missed
    const svg = source.svg.replace(/<tspan x="31.47" y="30.59">.*?<\/tspan>/s, '')
    const characters = source.characters.slice(2)
    expect(await read({ ...source, svg, characters }, 'Inter Bold')).toBeNull()
  })

  it('when the SVG uses commands it does not know', () => {
    expect(contoursOf('<path d="M0 0A5 5 0 0 1 10 10Z"/>')).toBeNull()
    expect(contoursOf('<g transform="scale(2)"><path d="M0 0H1V1Z"/></g>')).toBeNull()
  })

  it('bullets need no outlines', async () => {
    const segments = source.segments.map((own) => ({ ...own, listType: 'UNORDERED' as const }))
    const bullets = { ...source, segments, outline: undefined }
    expect(await read(bullets, 'Inter Bold')).toEqual(Array(12).fill('•'))
  })
})
