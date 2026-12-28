import { describe, expect, it } from 'vitest'

import { borrowedScript, forFont, needsShaping, scriptStarts } from '../src/lib/shaping'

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

describe('forFont', () => {
  it('puts the doubling mark before the vowel, whichever was typed first', () => {
    expect(forFont('مُحَمَّد')).toBe(forFont('مُحَمَّد'.normalize('NFC')))
    expect([...forFont('م\u064e\u0651')]).toEqual(['م', '\u0651', '\u064e'])
  })

  it('takes the Thai "am" apart, with its ring below the tone mark', () => {
    expect([...forFont('น้ำ')]).toEqual(['น', '\u0e4d', '\u0e49', '\u0e32'])
  })

  it('leaves everything else as it was typed', () => {
    for (const text of ['हर शिक्षक', 'Hello', 'שלום']) expect(forFont(text)).toBe(text)
  })
})

describe('scripts in one line', () => {
  it('starts a new stretch where the script changes, not at spaces or numbers', () => {
    expect(scriptStarts('हर 12 शिक्षक')).toEqual([0])
    expect(scriptStarts('हर ஒவ்')).toEqual([0, 3])
  })

  it('a number takes the script of the letters around it', () => {
    expect(borrowedScript('العام 12', 6, 8)).toBe('arab')
    expect(borrowedScript('12 العام', 0, 2)).toBe('arab')
    expect(borrowedScript('العام', 0, 5)).toBeUndefined()
  })
})
