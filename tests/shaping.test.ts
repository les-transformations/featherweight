import { describe, expect, it } from 'vitest'

import { needsShaping } from '../src/lib/shaping'

describe('needsShaping', () => {
  it('Arabic, Hebrew, Thai and Devanagari have to be laid out whole', () => {
    for (const s of ['مرحبا', 'שלום', 'สวัสดี', 'नमस्ते']) expect(needsShaping(s)).toBe(true)
  })

  it('Latin, Hangul, kana, Chinese and Cyrillic can be drawn letter by letter', () => {
    for (const s of ['Hello', '\uc548\ub155', 'こんにちは', '漢字', 'Привет', '1 → 5']) {
      expect(needsShaping(s)).toBe(false)
    }
  })
})
