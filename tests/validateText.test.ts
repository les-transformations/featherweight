import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'

const { probes } = vi.hoisted(() => ({ probes: new Map<string, unknown>() }))
vi.mock('../src/ui/fontSource', () => ({
  checkCoverage: async () => ({ ok: true }),
  missingCodePoints: () => [],
  probeFont: async (ref: { family: string; style: string }) =>
    probes.get(`${ref.family} ${ref.style}`)
}))

import { TextRunSource, TextSegment } from '../src/lib/types'
import { validateSources } from '../src/ui/validateText'
import { probeOf, sourceOf } from './fixtures/listNumbers'

const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

function fakeProbe(advance: number) {
  return {
    unitsPerEm: 1000,
    layout: (text: string) => {
      const chars = [...text]
      return {
        glyphs: chars.map(() => ({ bbox: { minX: 0, maxX: advance } })),
        positions: chars.map(() => ({ xAdvance: advance, xOffset: 0 }))
      }
    }
  }
}

function segment(family: string, style: string): TextSegment {
  return {
    start: 0,
    end: 5,
    fontName: { family, style },
    fontSize: 10,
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

const svg = (family: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="${family}" font-size="10" font-weight="400"><tspan x="0" y="10">ABCDE</tspan></text></svg>`

function source(nodeId: string, family: string, inkWidth?: number): TextRunSource {
  return {
    nodeId,
    characters: 'ABCDE',
    svg: svg(family),
    offset: { x: 0, y: 0 },
    segments: [segment(family, 'Regular')],
    ...(inkWidth === undefined ? {} : { inkWidth })
  }
}

describe('validateSources: comparing font versions', () => {
  it("passes when our font is as wide as Figma's text", async () => {
    probes.set('Same Regular', fakeProbe(600))
    const outcome = await validateSources([source('a', 'Same', 30)], [], undefined, parseXml)
    expect(outcome.eligible).toEqual(['a'])
  })

  it('beyond the tolerance, every node with that font is outlined, with the difference as the reason', async () => {
    probes.set('Other Regular', fakeProbe(600))
    const outcome = await validateSources(
      [source('a', 'Other', 33), source('b', 'Other'), source('c', 'Same', 30)],
      [],
      undefined,
      parseXml
    )
    expect(outcome.eligible).toEqual(['c'])
    expect(outcome.rejected.map((item) => item.nodeId)).toEqual(['a', 'b'])
    expect(outcome.rejected[0].reason).toEqual({
      code: 'font.metricsDiffer',
      params: { family: 'Other', style: 'Regular', percent: 9.1 }
    })
  })

  it('does not check when no node knows its width', async () => {
    probes.set('Unknown Regular', fakeProbe(600))
    const outcome = await validateSources([source('a', 'Unknown')], [], undefined, parseXml)
    expect(outcome.eligible).toEqual(['a'])
  })
})

describe('validateSources — underlines', () => {
  const underlinedSource = (characters: string): TextRunSource => ({
    ...source('a', 'Lined'),
    characters,
    segments: [{ ...segment('Lined', 'Regular'), textDecoration: 'UNDERLINE' }]
  })
  const post = { underlinePosition: -100, underlineThickness: 50 }
  const validate = (characters: string) =>
    validateSources([underlinedSource(characters)], [], undefined, parseXml)

  it('passes when the underlined letters are found and the font has an underline', async () => {
    probes.set('Lined Regular', { ...fakeProbe(600), post })
    expect((await validate('ABCDE')).eligible).toEqual(['a'])
  })

  it('keeps the layer outlined when its underline could not be put back', async () => {
    probes.set('Lined Regular', { ...fakeProbe(600), post })
    const upperCased = await validate('abcde') // Figma applied upper case, the run says ABCDE
    expect(upperCased.rejected).toEqual([{ nodeId: 'a', reason: { code: 'reject.decorated' } }])

    probes.set('Lined Regular', fakeProbe(600)) // no post table
    expect((await validate('ABCDE')).rejected).toHaveLength(1)
  })
})

describe('validateSources: list numbers', () => {
  it('passes only when every number can be read, before the text is taken out of the page', async () => {
    probes.set('Inter Bold', probeOf('Inter Bold'))
    const list = sourceOf('inter-bold-long')
    const unread = { ...list, nodeId: 'unread', outline: undefined }
    const outcome = await validateSources([list, unread], [], undefined, parseXml)
    expect(outcome.eligible).toEqual(['inter-bold-long'])
    expect(outcome.rejected).toEqual([{ nodeId: 'unread', reason: { code: 'reject.listNumber' } }])
  })
})
