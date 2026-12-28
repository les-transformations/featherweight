import { describe, expect, it } from 'vitest'

import { fallbackCouldHave, fallbackFontsFor, splitByCoverage } from '../src/lib/glyphFallback'

describe('glyphFallback', () => {
  it('only the missing letters go to the fallback font, in order', () => {
    const missing = new Set([0x2014, 0x2013])
    expect(splitByCoverage('2023 — 2024 (–)', missing)).toEqual([
      { text: '2023 ', fallback: false },
      { text: '—', fallback: true },
      { text: ' 2024 (', fallback: false },
      { text: '–', fallback: true },
      { text: ')', fallback: false }
    ])
  })

  it('one chunk when nothing is missing', () => {
    expect(splitByCoverage('\uadf8\ub300\ub85c', new Set())).toEqual([
      { text: '\uadf8\ub300\ub85c', fallback: false }
    ])
  })

  it('does not download fallback fonts for emoji or joined scripts, which they never have', () => {
    const points = (text: string): number[] => [...text].map((char) => char.codePointAt(0) ?? 0)
    expect(fallbackCouldHave(points('→✓₹'))).toBe(true)
    expect(fallbackCouldHave(points('→🎓'))).toBe(false)
    expect(fallbackCouldHave(points('शिक्षक'))).toBe(false)
    expect(fallbackCouldHave(points('฿'))).toBe(true)
  })

  it('falls back to Inter, then Pretendard, then Pretendard JP, in the same weight or Regular', () => {
    expect(fallbackFontsFor('Bold').map((ref) => ref.family)).toEqual([
      'Inter',
      'Pretendard Variable',
      'Pretendard JP'
    ])
    expect(fallbackFontsFor('Bold')[0]).toEqual({ family: 'Inter', style: 'Bold' })
    expect(fallbackFontsFor('Heavy')[0]).toEqual({ family: 'Inter', style: 'Regular' })
  })
})
