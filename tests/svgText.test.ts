import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

import {
  codePointsOf,
  parseColor,
  parseLetterSpacing,
  parseSvgText,
  normalizeText,
  parseWeight,
  stripLineBreaks
} from '../src/lib/svgText'

import {
  BOLD_HEADING,
  EXTRABOLD_HEADING,
  MULTI_LINE_WITH_BREAKS,
  SINGLE_LINE as REAL_SINGLE_LINE
} from './fixtures/figmaSvgText'

const parseXml = (svg: string): Document =>
  new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document

const SINGLE_LINE = `<svg width="200" height="30" xmlns="http://www.w3.org/2000/svg">
<text fill="#1A1A1A" xml:space="preserve" style="white-space: pre" font-family="Pretendard Variable" font-size="14" font-weight="600" letter-spacing="0em"><tspan x="0" y="13.5">\uae40\ucca0\uc218</tspan></text>
</svg>`

const MULTI_LINE = `<svg width="400" height="60" xmlns="http://www.w3.org/2000/svg">
<text fill="black" font-family="Pretendard Variable" font-size="12" font-weight="400" letter-spacing="0em"><tspan x="0" y="11.5">\uccab \uc904</tspan><tspan x="0" y="31.5">\ub458\uc9f8 \uc904</tspan></text>
</svg>`

const MIXED_STYLE = `<svg width="400" height="30" xmlns="http://www.w3.org/2000/svg">
<text fill="#000000" font-family="Pretendard Variable" font-size="12" font-weight="700"><tspan x="0" y="11.5">\uad75\uac8c</tspan></text>
<text fill="#888888" font-family="Pretendard Variable" font-size="12" font-weight="400"><tspan x="40" y="11.5">\ubcf4\ud1b5</tspan></text>
</svg>`

const LETTER_SPACING = `<svg width="400" height="30" xmlns="http://www.w3.org/2000/svg">
<text fill="#000" font-family="Pretendard Variable" font-size="20" font-weight="400" letter-spacing="-0.02em"><tspan x="12.5" y="19">\uac00\uc6b4\ub370</tspan></text>
</svg>`

describe('parseSvgText', () => {
  it('one line becomes one run', () => {
    const runs = parseSvgText(SINGLE_LINE, parseXml)
    expect(runs).toHaveLength(1)
    expect(runs[0].text).toBe('\uae40\ucca0\uc218')
    expect(runs[0].x).toBe(0)
    expect(runs[0].y).toBe(13.5)
    expect(runs[0].fontSize).toBe(14)
    expect(runs[0].fontWeight).toBe(600)
    expect(runs[0].fontFamily).toBe('Pretendard Variable')
  })

  it('a run per line with its own baseline y', () => {
    const runs = parseSvgText(MULTI_LINE, parseXml)
    expect(runs.map((run) => run.text)).toEqual(['\uccab \uc904', '\ub458\uc9f8 \uc904'])
    expect(runs.map((run) => run.y)).toEqual([11.5, 31.5])
  })

  it('several text elements keep their own style', () => {
    const runs = parseSvgText(MIXED_STYLE, parseXml)
    expect(runs).toHaveLength(2)
    expect(runs[0].fontWeight).toBe(700)
    expect(runs[1].fontWeight).toBe(400)
    expect(runs[1].x).toBe(40)
    expect(runs[1].fill.r).toBeCloseTo(0x88 / 255, 5)
  })

  it('converts letter spacing to px', () => {
    const runs = parseSvgText(LETTER_SPACING, parseXml)
    expect(runs[0].letterSpacing).toBeCloseTo(-0.4, 5) // -0.02em × 20px
    expect(runs[0].x).toBe(12.5)
  })

  it('reads the text element itself without a tspan', () => {
    const runs = parseSvgText(
      '<svg xmlns="http://www.w3.org/2000/svg"><text x="3" y="10" font-size="11">\uc9c1\uc811</text></svg>',
      parseXml
    )
    expect(runs).toHaveLength(1)
    expect(runs[0].text).toBe('\uc9c1\uc811')
    expect(runs[0].y).toBe(10)
  })

  it('a tspan without x inherits it from the text', () => {
    const runs = parseSvgText(
      '<svg xmlns="http://www.w3.org/2000/svg"><text x="7" font-size="11"><tspan y="10">\uc774\uc5b4\uc9d0</tspan></text></svg>',
      parseXml
    )
    expect(runs[0].x).toBe(7)
  })

  it('drops empty tspans', () => {
    const runs = parseSvgText(
      '<svg xmlns="http://www.w3.org/2000/svg"><text><tspan x="0" y="1"></tspan><tspan x="0" y="2">\uc788\uc74c</tspan></text></svg>',
      parseXml
    )
    expect(runs).toHaveLength(1)
  })

  it('empty for an SVG without text', () => {
    const runs = parseSvgText('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', parseXml)
    expect(runs).toEqual([])
  })

  it('empty for an unexpected structure, so the node stays outlined', () => {
    expect(
      parseSvgText('not xml at all', () => {
        throw new Error('parse error')
      })
    ).toEqual([])
  })
})

describe('parseWeight', () => {
  it('reads numbers and keywords', () => {
    expect(parseWeight('600')).toBe(600)
    expect(parseWeight('bold')).toBe(700)
    expect(parseWeight('normal')).toBe(400)
    expect(parseWeight('weird')).toBe(400)
  })
})

describe('parseLetterSpacing', () => {
  it('em is multiplied by the font size', () => {
    expect(parseLetterSpacing('0.05em', 20, 0)).toBeCloseTo(1, 5)
  })

  it('px as it is', () => {
    expect(parseLetterSpacing('2px', 20, 0)).toBe(2)
    expect(parseLetterSpacing('2', 20, 0)).toBe(2)
  })

  it('the inherited value when missing', () => {
    expect(parseLetterSpacing(null, 20, 3)).toBe(3)
  })
})

describe('parseColor', () => {
  it('#rrggbb', () => {
    expect(parseColor('#FF8000')).toEqual({ r: 1, g: 128 / 255, b: 0 })
  })

  it('#rgb shorthand', () => {
    expect(parseColor('#f80')).toEqual({ r: 1, g: 136 / 255, b: 0 })
  })

  it('rgb()', () => {
    expect(parseColor('rgb(255, 0, 0)')).toEqual({ r: 1, g: 0, b: 0 })
  })

  it('null for none', () => {
    expect(parseColor('none')).toBeNull()
  })

  it('null for an unknown value', () => {
    expect(parseColor('hotpink')).toBeNull()
  })
})

describe('codePointsOf', () => {
  it('collects code points without duplicates', () => {
    const runs = parseSvgText(MULTI_LINE, parseXml)
    const points = codePointsOf(runs)
    expect(points).toContain('\uccab'.codePointAt(0))
    expect(new Set(points).size).toBe(points.length)
  })
})

describe('real SVG (S3 fixtures)', () => {
  it('one line: reads position and letter spacing as they are', () => {
    const runs = parseSvgText(REAL_SINGLE_LINE, parseXml)
    expect(runs).toHaveLength(1)
    expect(runs[0].text).toBe('1  /  5')
    expect(runs[0].x).toBeCloseTo(0.121718, 6)
    expect(runs[0].y).toBeCloseTo(7.13281, 5)
    expect(runs[0].fontSize).toBe(6)
    expect(runs[0].letterSpacing).toBeCloseTo(-0.06, 5) // -0.01em × 6px
  })

  it('reads fill="black" as black', () => {
    const runs = parseSvgText(REAL_SINGLE_LINE, parseXml)
    expect(runs[0].fill).toEqual({ r: 0, g: 0, b: 0 })
  })

  it('font-weight="bold" → 700', () => {
    expect(parseSvgText(BOLD_HEADING, parseXml)[0].fontWeight).toBe(700)
  })

  it('font-weight="800" → 800', () => {
    expect(parseSvgText(EXTRABOLD_HEADING, parseXml)[0].fontWeight).toBe(800)
  })

  it('400 without a font-weight', () => {
    expect(parseSvgText(REAL_SINGLE_LINE, parseXml)[0].fontWeight).toBe(400)
  })

  it('removes line breaks left inside a tspan', () => {
    const runs = parseSvgText(MULTI_LINE_WITH_BREAKS, parseXml)
    for (const run of runs) {
      expect(run.text).not.toMatch(/[\r\n\u2028\u2029]/)
    }
  })

  it('a tspan with only a line break disappears', () => {
    const runs = parseSvgText(MULTI_LINE_WITH_BREAKS, parseXml)
    expect(runs).toHaveLength(4)
    expect(runs.map((run) => run.y)).toEqual([7.48828, 17.4883, 27.4883, 47.4883])
  })

  it('each line has its own baseline y, because we do not lay out text', () => {
    const runs = parseSvgText(MULTI_LINE_WITH_BREAKS, parseXml)
    expect(new Set(runs.map((run) => run.y)).size).toBe(runs.length)
    expect(runs.every((run) => run.x === 0)).toBe(true)
  })
})

describe('normalizeText', () => {
  it('composes decomposed Hangul, because fonts lack the separate letters', () => {
    const decomposed = '\uac1c\ubc1c'.normalize('NFD')
    expect(decomposed.length).toBe(5)
    expect(normalizeText(decomposed)).toBe('\uac1c\ubc1c')
    expect(normalizeText(decomposed).length).toBe(2)
  })

  it('removes line breaks too', () => {
    expect(normalizeText('\uac1c\ubc1c\n'.normalize('NFD'))).toBe('\uac1c\ubc1c')
  })

  it('unchanged when already composed', () => {
    expect(normalizeText('\uac1c\ubc1c')).toBe('\uac1c\ubc1c')
  })
})

describe('stripLineBreaks', () => {
  it('removes LF, CR, U+2028 and U+2029', () => {
    expect(stripLineBreaks('\uac00\n\ub098\r\ub2e4\u2028\ub77c\u2029\ub9c8')).toBe(
      '\uac00\ub098\ub2e4\ub77c\ub9c8'
    )
  })

  it('keeps ordinary spaces', () => {
    expect(stripLineBreaks('1  /  5')).toBe('1  /  5')
  })
})

describe('parseSvgText: wrapping <g opacity>', () => {
  it('layer opacity on <g opacity> multiplies into the run, for every level', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g opacity="0.5"><g opacity="0.5"><text fill="black" fill-opacity="0.8" font-family="A" font-size="12" font-weight="400"><tspan x="0" y="10">\uac00</tspan></text></g></g></svg>`
    const runs = parseSvgText(svg, parseXml)
    expect(runs).toHaveLength(1)
    expect(runs[0].opacity).toBeCloseTo(0.2)
  })

  it('stays 1 when the wrapper has no opacity', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g><text fill="black" font-family="A" font-size="12" font-weight="400"><tspan x="0" y="10">\uac00</tspan></text></g></svg>`
    expect(parseSvgText(svg, parseXml)[0].opacity).toBe(1)
  })
})
