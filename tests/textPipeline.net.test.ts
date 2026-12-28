import { writeFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { PDFDocument } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'

import { catalogEntry } from '../src/lib/fontCatalog'
import { FontRef, TextRunSource, TextSegment } from '../src/lib/types'
import { drawTextLayer, FontCache } from '../src/ui/textLayer'
import {
  BOLD_HEADING,
  EXTRABOLD_HEADING,
  MULTI_LINE_WITH_BREAKS,
  SINGLE_LINE
} from './fixtures/figmaSvgText'

const enabled = process.env.CATALOG_NET === '1'

const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

async function lookupFromCatalog(ref: FontRef): Promise<Uint8Array | undefined> {
  const entry = catalogEntry(ref)
  if (entry === undefined) return undefined
  const response = await fetch(entry.url)
  if (!response.ok) return undefined
  return new Uint8Array(await response.arrayBuffer())
}

function segment(style: string, start: number, end: number): TextSegment {
  return {
    start,
    end,
    fontName: { family: 'Pretendard Variable', style },
    fontSize: 9,
    fills: [{ r: 0, g: 0, b: 0, a: 1 }],
    letterSpacing: { unit: 'PERCENT', value: -1.5 },
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    features: {},
    hyperlink: null,
    listType: 'NONE',
    indentation: 0
  }
}

function sources(): TextRunSource[] {
  return [
    {
      nodeId: 's1',
      characters: '1  /  5',
      svg: SINGLE_LINE,
      offset: { x: 40, y: 40 },
      segments: [segment('Regular', 0, 7)]
    },
    {
      nodeId: 's2',
      characters: '\uad75\uc740 \uc81c\ubaa9 \ud655\uc778',
      svg: BOLD_HEADING,
      offset: { x: 40, y: 80 },
      segments: [segment('Bold', 0, 7)]
    },
    {
      nodeId: 's3',
      characters: '[ \uc544\uc8fc \uad75\uac8c AB ]',
      svg: EXTRABOLD_HEADING,
      offset: { x: 40, y: 120 },
      segments: [segment('ExtraBold', 0, 10)]
    },
    {
      nodeId: 's4',
      characters:
        '\uc5c5\ubb34 \ud6a8\uc728\ud654  2030\uc138\ub300 \ube44\uc911\n\uc778\ub825 \ucda9\uc6d0\n\n2\uc778 \uac1c\ubc1c\uc790 TF',
      svg: MULTI_LINE_WITH_BREAKS,
      offset: { x: 40, y: 200 },
      segments: [segment('Regular', 0, 30)]
    }
  ]
}

describe.runIf(enabled)('text pipeline with real files', () => {
  let bytes: Uint8Array
  let drawn: number
  let fallbacks: Array<{ nodeId: string; reason: unknown }>

  beforeAll(async () => {
    const document = await PDFDocument.create()
    const page = document.addPage([595, 842])
    const cache = new FontCache(document, [], lookupFromCatalog)

    const result = await drawTextLayer(page, sources(), cache, parseXml)
    drawn = result.drawn
    fallbacks = result.fallbacks

    bytes = await document.save({ useObjectStreams: true })

    const out = process.env.PIPELINE_PDF_OUT
    if (out !== undefined && out !== '') writeFileSync(out, bytes)
  }, 120_000)

  it('draws all four fixtures without a fallback', () => {
    expect(fallbacks).toEqual([])
    expect(drawn).toBe(4)
  })

  it('stays light because fonts are subset (3 originals ≈ 7.7MB)', () => {
    expect(bytes.length).toBeLessThan(300_000)
  })

  it('the finished PDF opens again', async () => {
    const reopened = await PDFDocument.load(bytes)
    expect(reopened.getPageCount()).toBe(1)
  })
})

describe.runIf(!enabled)('text pipeline with real files (skipped)', () => {
  it('needs CATALOG_NET=1 to run the real check', () => {
    expect(sources()).toHaveLength(4)
  })
})
