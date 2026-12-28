import { describe, expect, it } from 'vitest'

import { isIgnorable, splitIgnorable, stripIgnorable } from '../src/lib/ignorable'
import { codePointsOf, normalizeText } from '../src/lib/svgText'

describe('ignorable: zero-width characters', () => {
  it('ignores word joiners, zero-width spaces, soft hyphens, BOM and variation selectors, not normal letters', () => {
    for (const code of [0x2060, 0x200b, 0x200d, 0x00ad, 0xfeff, 0xfe0f]) {
      expect(isIgnorable(code)).toBe(true)
    }
    for (const code of ['\uac00'.codePointAt(0) ?? 0, 0x20, 0x2013, 0x2028]) {
      expect(isIgnorable(code)).toBe(false)
    }
  })

  it('removes word joiners used for line breaks, with the same visible result', () => {
    expect(
      stripIgnorable('10\u2060\ub144\u2060\ucc28 \uc5d4\u2060\uc9c0\u2060\ub2c8\u2060\uc5b4')
    ).toBe('10\ub144\ucc28 \uc5d4\uc9c0\ub2c8\uc5b4')
  })

  it('neither run text nor the coverage check sees word joiners', () => {
    expect(normalizeText('\uacbd\u2060\ub825\u2060\uc758')).toBe('\uacbd\ub825\uc758')
    const points = codePointsOf([
      {
        text: '\uacbd\u2060\ub825',
        x: 0,
        y: 0,
        fontFamily: 'SUIT',
        fontWeight: 400,
        italic: false,
        fontSize: 10,
        letterSpacing: 0,
        fill: { r: 0, g: 0, b: 0 },
        opacity: 1
      }
    ])
    expect(points).not.toContain(0x2060)
  })
})

describe('splitIgnorable: keeps their positions', () => {
  it('counts joiners before each letter, the last slot for those at the end', () => {
    expect(splitIgnorable('\uc2a4\u2060\ud0c0\u2060\u2060\ud2b8')).toEqual({
      text: '\uc2a4\ud0c0\ud2b8',
      gaps: [0, 1, 2, 0]
    })
    expect(splitIgnorable('\u2060\uac00\u2060')).toEqual({ text: '\uac00', gaps: [1, 1] })
    expect(splitIgnorable('abc')).toEqual({ text: 'abc', gaps: [0, 0, 0, 0] })
  })
})
