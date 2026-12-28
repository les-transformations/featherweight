import { describe, expect, it } from 'vitest'

import { fontStops, neededFonts } from '../src/lib/fontStops'
import { FontUsage, StoredFont } from '../src/lib/types'

function usage(family: string, style: string, nodeIds = [`${family}-${style}`]): FontUsage {
  return { family, style, weight: 400, italic: false, nodeCount: 1, charCount: 10, nodeIds }
}

function stored(family: string, style: string, axes: string[] = []): StoredFont {
  return {
    family,
    style,
    weight: 400,
    italic: false,
    byteLength: 1000,
    numGlyphs: 10,
    codePoints: 10,
    fileName: `${family}.ttf`,
    facts: { tables: ['glyf'], axes, weightClass: 400, italic: false }
  }
}

const NONE = new Set<string>()
const TIMES = usage('Times New Roman', 'Regular')
const NOTO = usage('Noto Sans Arabic', 'Medium')

describe('fontStops', () => {
  it('lets free Google fonts through and stops for any other font', () => {
    const stops = fontStops([TIMES, NOTO, usage('Inter', 'Bold')], [], NONE, NONE)
    expect(stops).toEqual([
      { family: 'Times New Roman', fonts: [TIMES], why: 'missing', outlined: false }
    ])
  })

  it('says so when Google has the font, but not this style', () => {
    const casual = usage('Recursive', 'Mono Casual Bold')
    expect(fontStops([casual], [], NONE, NONE)[0].why).toBe('style')
  })

  it('a family is one entry, whatever the number of styles', () => {
    const bold = usage('Times New Roman', 'Bold')
    expect(fontStops([TIMES, bold], [], NONE, NONE)[0].fonts).toEqual([TIMES, bold])
  })

  it('is satisfied by a file that works, not by one that does not', () => {
    expect(fontStops([TIMES], [stored('Times New Roman', 'Regular')], NONE, NONE)).toEqual([])
    const variable = stored('Times New Roman', 'Regular', ['wght'])
    expect(fontStops([TIMES], [variable], NONE, NONE)[0].why).toBe('unusable')
  })

  it('stops for a free font whose download failed', () => {
    const failed = new Set(['Noto Sans Arabic\u0000Medium'])
    expect(fontStops([NOTO], [], failed, NONE)[0]).toMatchObject({ why: 'failed', outlined: false })
  })

  it('remembers which families the user let go', () => {
    const stops = fontStops([TIMES], [], NONE, new Set(['Times New Roman']))
    expect(stops[0].outlined).toBe(true)
  })
})

describe('neededFonts', () => {
  it('leaves out fonts whose text stays a drawing anyway', () => {
    const rotated = usage('Nexa', 'Bold', ['r'])
    const both = usage('Gilroy', 'Bold', ['r', 'plain'])
    const rejects = [{ nodeId: 'r', name: '', reason: { code: 'reject.rotated' as const } }]
    expect(neededFonts([rotated, both], rejects)).toEqual([both])
  })
})
