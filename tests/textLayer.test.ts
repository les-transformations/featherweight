import { formatReason } from '../src/lib/i18n'
import { JSDOM } from 'jsdom'
import { PDFArray, PDFDict, PDFDocument, PDFFont, PDFName, StandardFonts } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'

import { TextRunSource, TextSegment } from '../src/lib/types'
import { FontProbe } from '../src/ui/fontkitAdapter'
import { drawTextLayer, FontProvider } from '../src/ui/textLayer'
import { probeOf, sourceOf } from './fixtures/listNumbers'

const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

function segment(family: string, style: string, start: number, end: number): TextSegment {
  return {
    start,
    end,
    fontName: { family, style },
    fontSize: 12,
    fills: [{ r: 0, g: 0, b: 0, a: 1 }],
    letterSpacing: { unit: 'PIXELS', value: 0 },
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    features: {},
    hyperlink: null,
    listType: 'NONE',
    indentation: 0
  }
}

const MIXED_SVG = `<svg xmlns="http://www.w3.org/2000/svg">
<text font-family="Test" font-size="12" font-weight="700"><tspan x="0" y="10">AB</tspan></text>
<text font-family="Test" font-size="12" font-weight="400"><tspan x="20" y="10">cd</tspan></text>
</svg>`

function mixedSource(): TextRunSource {
  return {
    nodeId: '1:1',
    characters: 'ABcd',
    svg: MIXED_SVG,
    offset: { x: 0, y: 0 },
    segments: [segment('Test', 'Bold', 0, 2), segment('Test', 'Regular', 2, 4)]
  }
}

type ProviderEntry = { font: PDFFont; missing?: number[] }

function providerWith(entries: Record<string, ProviderEntry>, requested: string[]): FontProvider {
  return {
    get: async (family: string, style: string) => {
      const key = `${family} ${style}`
      requested.push(key)
      const entry = entries[key]
      if (entry === undefined)
        return { ok: false, reason: { code: 'font.noFile', params: { family, style } } as const }
      const probe = {
        layout: () => ({ glyphs: [], positions: [] }),
        unitsPerEm: 1000
      } as unknown as FontProbe
      return { ok: true, font: entry.font, probe, covers: () => entry.missing ?? [] }
    }
  }
}

async function pageWithFonts(): Promise<{
  page: import('pdf-lib').PDFPage
  bold: PDFFont
  regular: PDFFont
}> {
  const document = await PDFDocument.create()
  const page = document.addPage([595, 842])
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  const regular = await document.embedFont(StandardFonts.Helvetica)
  return { page, bold, regular }
}

describe('drawTextLayer', () => {
  it('a node with mixed styles draws each run in its own font', async () => {
    const { page, bold, regular } = await pageWithFonts()
    const requested: string[] = []
    const provider = providerWith(
      { 'Test Bold': { font: bold }, 'Test Regular': { font: regular } },
      requested
    )
    const registered = vi.spyOn(page.node, 'newFontDictionary')
    const pushed = vi.spyOn(page, 'pushOperators')

    const result = await drawTextLayer(page, [mixedSource()], provider, parseXml)

    expect(result.drawn).toBe(1)
    expect(result.fallbacks).toEqual([])
    expect(requested).toEqual(['Test Bold', 'Test Regular'])
    expect(registered.mock.calls.map((call) => call[1])).toEqual([bold.ref, regular.ref])
    expect(pushed).toHaveBeenCalledTimes(2)
  })

  it('does not draw a node when any run lacks its font', async () => {
    const { page, bold } = await pageWithFonts()
    const requested: string[] = []
    const provider = providerWith({ 'Test Bold': { font: bold } }, requested)
    const draw = vi.spyOn(page, 'pushOperators')

    const result = await drawTextLayer(page, [mixedSource()], provider, parseXml)

    expect(result.drawn).toBe(0)
    expect(result.fallbacks).toHaveLength(1)
    expect(formatReason(result.fallbacks[0].reason)).toContain('Test Regular')
    expect(draw).not.toHaveBeenCalled()
  })

  it('does not draw a node when any run lacks a glyph', async () => {
    const { page, bold, regular } = await pageWithFonts()
    const provider = providerWith(
      {
        'Test Bold': { font: bold },
        'Test Regular': { font: regular, missing: ['c'.codePointAt(0) ?? 0] }
      },
      []
    )
    const draw = vi.spyOn(page, 'pushOperators')

    const result = await drawTextLayer(page, [mixedSource()], provider, parseXml)

    expect(result.drawn).toBe(0)
    expect(result.fallbacks[0].reason.code).toBe('font.missingGlyphs')
    expect(draw).not.toHaveBeenCalled()
  })

  it('snaps baselines to whole pixels like Figma, or they float up to 0.5pt', async () => {
    const { page, bold, regular } = await pageWithFonts()
    const provider = providerWith(
      { 'Test Bold': { font: bold }, 'Test Regular': { font: regular } },
      []
    )
    const pushed = vi.spyOn(page, 'pushOperators')
    const source: TextRunSource = {
      ...mixedSource(),
      offset: { x: 0, y: 69.7955 },
      svg: MIXED_SVG.replace(/y="10"/g, 'y="38.75"')
    }

    await drawTextLayer(page, [source], provider, parseXml)

    const matrices = pushed.mock.calls
      .flat()
      .map((op) => String(op))
      .filter((text) => text.endsWith(' Tm'))
    expect(matrices.length).toBeGreaterThan(0)
    for (const matrix of matrices) {
      const y = Number(matrix.split(' ')[5])
      expect(y).toBe(842 - 109)
    }
  })

  it('carries on with the next node after a failure', async () => {
    const { page, bold, regular } = await pageWithFonts()
    const provider = providerWith(
      { 'Test Bold': { font: bold }, 'Test Regular': { font: regular } },
      []
    )
    const broken: TextRunSource = { ...mixedSource(), nodeId: '9:9', svg: '<svg/>' }

    const result = await drawTextLayer(page, [broken, mixedSource()], provider, parseXml)

    expect(result.drawn).toBe(1)
    expect(result.fallbacks).toHaveLength(1)
    expect(result.fallbacks[0].nodeId).toBe('9:9')
  })
})

describe('drawTextLayer: list markers', () => {
  const LIST_SVG = `<svg xmlns="http://www.w3.org/2000/svg">
<text font-family="Test" font-size="12"><tspan x="18" y="10">AB</tspan><tspan x="18" y="24">cd</tspan><tspan x="18" y="38">EF</tspan></text>
</svg>`

  function listSource(listType: 'UNORDERED' | 'ORDERED'): TextRunSource {
    return {
      nodeId: '1:2',
      characters: 'ABcd\nEF',
      svg: LIST_SVG,
      offset: { x: 0, y: 0 },
      segments: [{ ...segment('Test', 'Regular', 0, 7), listType, indentation: 1 }]
    }
  }

  it('draws one marker per paragraph, not on wrapped lines', async () => {
    const { page, regular } = await pageWithFonts()
    const provider = providerWith({ 'Test Regular': { font: regular } }, [])
    const pushed = vi.spyOn(page, 'pushOperators')

    const result = await drawTextLayer(page, [listSource('UNORDERED')], provider, parseXml, {
      links: false,
      glyphFallback: false
    })

    expect(result.drawn).toBe(1)
    expect(result.fallbacks).toEqual([])
    expect(pushed).toHaveBeenCalledTimes(5)
  })

  it('draws the numbers Figma shows, in front of each item', async () => {
    const { page, regular } = await pageWithFonts()
    const provider: FontProvider = {
      get: async () => ({ ok: true, font: regular, probe: probeOf('Inter Bold'), covers: () => [] })
    }
    const groups: string[] = []
    vi.spyOn(page, 'pushOperators').mockImplementation(function (this: unknown, ...ops) {
      groups.push(ops.map(String).join(' '))
      return undefined as never
    })
    const options = { links: false, glyphFallback: false }
    const seventh = sourceOf('inter-bold-long', 6)
    const result = await drawTextLayer(page, [seventh], provider, parseXml, options)

    expect(result.fallbacks).toEqual([])
    const text = (group: string): string =>
      [...group.matchAll(/<([0-9A-Fa-f]+)>/g)].map(([, hex]) => hex).join('')
    expect(groups.map(text)).toEqual(['0037002E', '0049']) // "7." and "I"
    // Figma leaves the letter spacing of the text (-0.02 em here) out of the number
    expect(groups.map((group) => group.includes(' Tc'))).toEqual([false, true])
  })

  it('a list whose numbers can not be read stays outlined as a whole', async () => {
    const { page, regular } = await pageWithFonts()
    const provider = providerWith({ 'Test Regular': { font: regular } }, [])
    const pushed = vi.spyOn(page, 'pushOperators')

    const result = await drawTextLayer(page, [listSource('ORDERED')], provider, parseXml)

    expect(result.fallbacks).toEqual([{ nodeId: '1:2', reason: { code: 'reject.listNumber' } }])
    expect(pushed).not.toHaveBeenCalled()
  })

  it('measures the ink with the fallback font when the marker uses it', async () => {
    const { page, regular, bold } = await pageWithFonts()
    const main = {
      layout: () => ({ glyphs: [], positions: [] }),
      unitsPerEm: 1000
    } as unknown as FontProbe
    const spare = {
      layout: () => ({
        glyphs: [{ id: 7, codePoints: [0x2022], bbox: { minX: 100, maxX: 400 } }],
        positions: [{ xAdvance: 500, xOffset: 0, yOffset: 0 }]
      }),
      unitsPerEm: 1000
    } as unknown as FontProbe
    const provider: FontProvider = {
      get: async (family: string) =>
        family === 'Test'
          ? { ok: true, font: regular, probe: main, covers: () => [0x2022] }
          : { ok: true, font: bold, probe: spare, covers: () => [] }
    }
    const groups: string[] = []
    vi.spyOn(page, 'pushOperators').mockImplementation(function (this: unknown, ...ops) {
      groups.push(ops.map(String).join(' '))
      return undefined as never
    })

    await drawTextLayer(page, [listSource('UNORDERED')], provider, parseXml, {
      links: false,
      glyphFallback: true
    })

    const x = Number((groups[0].match(/1 0 0 1 ([-\d.]+) /) ?? ['', '0'])[1])
    expect(x).toBeCloseTo(9 - 3.0, 2)
  })

  it('a list in right-to-left text stays outlined as a whole', async () => {
    const { page, regular } = await pageWithFonts()
    const provider = providerWith({ 'Test Regular': { font: regular } }, [])
    const pushed = vi.spyOn(page, 'pushOperators')

    const rtl = { ...listSource('UNORDERED'), characters: 'مرحبا\nبالعالم' }
    const result = await drawTextLayer(page, [rtl], provider, parseXml, {
      links: false,
      glyphFallback: false
    })

    expect(result.drawn).toBe(0)
    expect(result.fallbacks).toEqual([{ nodeId: '1:2', reason: { code: 'reject.list' } }])
    expect(pushed).not.toHaveBeenCalled()
  })

  it('draws nothing extra when it is not a list', async () => {
    const { page, regular } = await pageWithFonts()
    const provider = providerWith({ 'Test Regular': { font: regular } }, [])
    const pushed = vi.spyOn(page, 'pushOperators')

    await drawTextLayer(
      page,
      [{ ...listSource('UNORDERED'), segments: [segment('Test', 'Regular', 0, 7)] }],
      provider,
      parseXml,
      { links: false, glyphFallback: false }
    )

    expect(pushed).toHaveBeenCalledTimes(3)
  })
})

describe('drawTextLayer — several colours in one layer', () => {
  // "Mail [us] now": the link sits mid-line, and Figma emits it after both plain pieces
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">
<text fill="#475569" font-family="Test" font-size="12"><tspan x="0" y="10">Mail </tspan><tspan x="40" y="10"> now</tspan></text>
<text fill="#3B82F6" font-family="Test" font-size="12"><tspan x="28" y="10">us</tspan></text>
</svg>`
  const url = 'mailto:us@example.com'
  const source: TextRunSource = {
    nodeId: '1:1',
    characters: 'Mail us now',
    svg,
    offset: { x: 0, y: 0 },
    segments: [
      segment('Test', 'Regular', 0, 5),
      { ...segment('Test', 'Regular', 5, 7), hyperlink: { type: 'URL', value: url } },
      segment('Test', 'Regular', 7, 11)
    ]
  }

  it('paints each run with its own colour', async () => {
    const { page, regular } = await pageWithFonts()
    const pushed = vi.spyOn(page, 'pushOperators')
    await drawTextLayer(
      page,
      [source],
      providerWith({ 'Test Regular': { font: regular } }, []),
      parseXml
    )

    const colours = pushed.mock.calls.map((operators) =>
      operators.map(String).find((operator) => operator.endsWith(' rg'))
    )
    const rg = (hex: string): string =>
      [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255).join(' ')
    expect(colours).toHaveLength(3)
    // In reading order, although Figma emits the link last
    expect(colours[0]?.startsWith(rg('475569').slice(0, 6))).toBe(true)
    expect(colours[1]?.startsWith(rg('3B82F6').slice(0, 6))).toBe(true)
    expect(colours[2]?.startsWith(rg('475569').slice(0, 6))).toBe(true)
  })

  it('keeps a link that Figma emits out of reading order', async () => {
    const { page, regular } = await pageWithFonts()
    await drawTextLayer(
      page,
      [source],
      providerWith({ 'Test Regular': { font: regular } }, []),
      parseXml
    )

    const annots = page.node.Annots()
    expect(annots?.size()).toBe(1)
    const link = annots?.lookup(0, PDFDict)
    expect(String(link?.lookup(PDFName.of('A'), PDFDict).get(PDFName.of('URI')))).toBe(`(${url})`)
    const rect = link?.lookup(PDFName.of('Rect'), PDFArray).asRectangle()
    expect(rect?.x).toBeCloseTo(28, 3)
  })
})

describe('drawTextLayer — underlines', () => {
  const underlinedLink = (end: string): TextRunSource => ({
    nodeId: '1:1',
    characters: `Mail us${end}`,
    svg: `<svg xmlns="http://www.w3.org/2000/svg">
<text fill="black" font-family="Inter" font-size="28.16" letter-spacing="-1"><tspan x="0" y="100">Mail </tspan>${end === '' ? '' : `<tspan x="90" y="100">${end}</tspan>`}</text>
<text fill="#3B82F6" font-family="Inter" font-size="28.16" letter-spacing="-1"><tspan x="60" y="100">us</tspan></text>
</svg>`,
    offset: { x: 0, y: 0 },
    segments: [
      segment('Inter', 'Regular', 0, 5),
      { ...segment('Inter', 'Regular', 5, 7), textDecoration: 'UNDERLINE' },
      ...(end === '' ? [] : [segment('Inter', 'Regular', 7, 7 + end.length)])
    ]
  })

  async function bars(source: TextRunSource): Promise<number[][]> {
    const { page, regular } = await pageWithFonts()
    const pushed = vi.spyOn(page, 'pushOperators')
    await drawTextLayer(
      page,
      [source],
      providerWith({ 'Inter Regular': { font: regular } }, []),
      parseXml
    )
    return pushed.mock.calls
      .flat()
      .map(String)
      .filter((operator) => operator.endsWith(' re'))
      .map((operator) => operator.split(' ').slice(0, 4).map(Number))
  }

  it('draws one line under the underlined words only, 560/2816 em below the baseline', async () => {
    const [bar, ...rest] = await bars(underlinedLink(' now'))
    expect(rest).toEqual([])
    const [x, y, , height] = bar
    expect(x).toBeCloseTo(60, 3)
    expect(height).toBeCloseTo(1.92, 3)
    expect(y + height).toBeCloseTo(842 - 100 - 5.6, 3)
  })

  it('leaves out the letter spacing after the last letter of a line, and only there', async () => {
    const [[, , inside]] = await bars(underlinedLink(' now'))
    const [[, , atEnd]] = await bars(underlinedLink(''))
    expect(atEnd - inside).toBeCloseTo(1, 3)
  })
})
