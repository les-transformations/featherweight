import { JSDOM } from 'jsdom'
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { TextRunSource, TextSegment } from '../src/lib/types'
import { FontProbe } from '../src/ui/fontkitAdapter'
import { MergePart, mergePdfs } from '../src/ui/pdf'
import { PageTags } from '../src/ui/pdfTags'
import { drawTextLayer } from '../src/ui/textLayer'
import figma from './fixtures/figmaLabels.json'

const name = (value: string): PDFName => PDFName.of(value)
const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

const segment = (start: number, end: number, rest: Partial<TextSegment> = {}): TextSegment => ({
  start,
  end,
  fontName: { family: 'Test', style: 'Regular' },
  fontSize: 12,
  fills: [{ r: 0, g: 0, b: 0, a: 1 }],
  letterSpacing: { unit: 'PIXELS', value: 0 },
  textDecoration: 'NONE',
  textCase: 'ORIGINAL',
  features: {},
  hyperlink: null,
  listType: 'NONE',
  indentation: 0,
  ...rest
})

type Spot = [text: string, x: number, y: number]
/** A text layer whose pieces come grouped by style, not in reading order, as in Figma's SVG */
function layer(
  order: number,
  characters: string,
  styles: Spot[][],
  segments = [segment(0, characters.length)]
): TextRunSource {
  const texts = styles.map((spots) => {
    const lines = spots.map(([text, x, y]) => `<tspan x="${x}" y="${y}">${text}</tspan>`)
    return `<text font-family="Test" font-size="12" xml:space="preserve">${lines.join('')}</text>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">${texts.join('')}</svg>`
  return { nodeId: `1:${order}`, characters, svg, order, offset: { x: 20, y: 20 }, segments }
}

const probe = {
  layout: () => ({ glyphs: [], positions: [] }),
  unitsPerEm: 1000
} as unknown as FontProbe

async function merge(parts: MergePart[], text: TextRunSource[] = []): Promise<PDFDocument> {
  const merged = await mergePdfs(parts, {
    title: 'Test',
    createdAt: new Date(0),
    drawText: async (document, page, index, tags) => {
      const font = await document.embedFont(StandardFonts.Helvetica)
      const cache = { get: async () => ({ ok: true, font, probe, covers: () => [] }) as const }
      return drawTextLayer(page, index === 0 ? text : [], cache, parseXml, undefined, tags)
    }
  })
  return PDFDocument.load(merged.bytes, { updateMetadata: false })
}

async function blank(): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  document.addPage([300, 300])
  return document.save()
}

const kids = (element: PDFDict): unknown[] => {
  const list = element.lookup(name('K'))
  return list instanceof PDFArray ? list.asArray().map((_, i) => list.lookup(i)) : [list]
}

/** What a screen reader gets: per page the paragraphs, links between square brackets */
function read(document: PDFDocument): string[][] | null {
  const root = document.catalog.lookup(name('StructTreeRoot'))
  if (!(root instanceof PDFDict)) return null
  const [top] = kids(root) as PDFDict[]
  return (kids(top) as PDFDict[]).map((part) =>
    (kids(part) as PDFDict[]).map((paragraph) =>
      (kids(paragraph) as PDFDict[])
        .map((piece) => {
          const text = piece.lookup(name('ActualText'))
          const known = text instanceof PDFHexString || text instanceof PDFString
          const words = known ? text.decodeText() : '?'
          return piece.lookup(name('S')) === name('Link') ? `[${words}]` : words
        })
        .join('')
    )
  )
}

const site = { type: 'URL', value: 'https://a.com' } as const
const figmaPart = (leftover?: number[]): MergePart => ({
  index: 0,
  bytes: Uint8Array.from(atob(figma.pdf), (char) => char.charCodeAt(0)),
  ...(leftover === undefined ? {} : { leftover })
})

describe('labels for the text the plugin draws', () => {
  it('reads bold or coloured words where they belong, not after the paragraph', async () => {
    const characters = 'The Certificate has 10 modules, built up over\ntwelve months'
    const text = layer(0, characters, [
      [
        ['The ', 0, 10],
        [' has ', 80, 10],
        [', built up over', 0, 24],
        ['twelve months', 0, 38]
      ],
      [
        ['Certificate', 25, 10],
        ['10 modules', 110, 10]
      ]
    ])
    const document = await merge([{ index: 0, bytes: await blank(), leftover: [] }], [text])
    expect(read(document)).toEqual([
      ['The Certificate has 10 modules, built up over', 'twelve months']
    ])
  })

  it('follows the reading order of the page, not the layer order', async () => {
    const boxes = [
      layer(2, 'page 3', [[['page 3', 0, 200]]]),
      layer(1, 'body', [[['body', 0, 40]]]),
      layer(0, 'Heading', [[['Heading', 0, 10]]])
    ]
    const document = await merge([{ index: 0, bytes: await blank(), leftover: [] }], boxes)
    expect(read(document)).toEqual([['Heading', 'body', 'page 3']])
  })

  it('keeps bullets with their item', async () => {
    const segments = [segment(0, 7, { listType: 'UNORDERED', indentation: 1 })]
    const list = layer(
      0,
      'one\ntwo',
      [
        [
          ['one', 18, 10],
          ['two', 18, 24]
        ]
      ],
      segments
    )
    const document = await merge([{ index: 0, bytes: await blank(), leftover: [] }], [list])
    expect(read(document)).toEqual([['• one', '• two']])
  })

  it('labels links and ties them to the clickable area', async () => {
    const segments = [segment(0, 3), segment(3, 7, { hyperlink: site }), segment(7, 11)]
    const text = layer(
      0,
      'Go site now',
      [
        [
          ['Go ', 0, 10],
          [' now', 50, 10]
        ],
        [['site', 20, 10]]
      ],
      segments
    )
    const document = await merge([{ index: 0, bytes: await blank(), leftover: [] }], [text])
    expect(read(document)).toEqual([['Go [site] now']])

    const link = document.getPage(0).node.Annots()?.lookup(0, PDFDict)
    const key = link?.lookup(name('StructParent'), PDFNumber).asNumber()
    const root = document.catalog.lookup(name('StructTreeRoot'), PDFDict)
    const numbers = root.lookup(name('ParentTree'), PDFDict).lookup(name('Nums'), PDFArray)
    const at = numbers.asArray().findIndex((item, i) => i % 2 === 0 && String(item) === String(key))
    const owner = numbers.lookup(at + 1, PDFDict)
    expect(owner.lookup(name('S'))).toBe(name('Link'))
    expect((kids(owner)[1] as PDFDict).lookup(name('Obj'))).toBe(link)
  })
})

describe('labels Figma wrote', () => {
  it('are kept for text that stays as a drawing, in its place on the page', async () => {
    const title = layer(0, 'Title', [[['Title', 0, 10]]])
    const document = await merge([figmaPart([1, 2, 3, 4])], [title])
    expect(read(document)).toEqual([['Title', 'Go to [site] now', 'faded', '?', '07']])

    const link = document.getPage(0).node.Annots()?.lookup(0, PDFDict)
    expect(link?.lookup(name('StructParent'), PDFNumber).asNumber()).toBe(1)
  })

  it('are read after the rest when the number of text boxes does not match', async () => {
    const title = layer(0, 'Title', [[['Title', 0, 10]]])
    const document = await merge([figmaPart([1])], [title])
    expect(read(document)?.[0][0]).toBe('Title')
    expect(read(document)?.[0]).toHaveLength(5)
  })

  it('never share a number with the ones the plugin adds', async () => {
    const title = layer(0, 'Title', [[['Title', 0, 10]]])
    const document = await merge([figmaPart([1, 2, 3, 4])], [title])
    const root = document.catalog.lookup(name('StructTreeRoot'), PDFDict)
    const numbers = root.lookup(name('ParentTree'), PDFDict).lookup(name('Nums'), PDFArray)
    // Figma's 0 to 5, then the title
    expect(numbers.lookup(1, PDFArray).size()).toBe(7)
  })
})

describe('all or nothing', () => {
  it('no labels when a page has text without any', async () => {
    const good = { index: 0, bytes: await blank(), leftover: [] }
    const bad = { index: 1, bytes: await blank(), leftover: [0] }
    const title = layer(0, 'Title', [[['Title', 0, 10]]])
    const document = await merge([good, bad], [title])
    expect(read(document)).toBeNull()
    expect(document.catalog.has(name('MarkInfo'))).toBe(false)
    expect(read(await merge([good], [title]))).toEqual([['Title']])
  })

  it('no labels when nobody looked at the text', async () => {
    expect(read(await merge([{ index: 0, bytes: await blank() }]))).toBeNull()
    expect(read(await merge([figmaPart()]))).toHaveLength(1)
  })

  it('gives every drawn piece its own label, because some readers repeat a shared one', () => {
    const tags = new PageTags()
    tags.startBlock(0)
    tags.add('Span', tags.mark(), 'one ')
    tags.add('Span', tags.mark(), undefined) // letters that differ from the original, such as capitals
    expect(tags.blocks[0].pieces).toEqual([
      { role: 'Span', marks: [0], links: [], text: 'one ' },
      { role: 'Span', marks: [1], links: [] }
    ])
  })
})
