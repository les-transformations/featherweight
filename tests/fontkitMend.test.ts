import * as fontkit from 'fontkit'
import { describe, expect, it } from 'vitest'

import { lettersOf } from '../src/ui/fontkitAdapter'
import { scriptFont, scriptFontBytes } from './fixtures/scriptFonts'

describe("fontkit's faults, mended", () => {
  it('a space at the end of the font file has a size of nothing (IBM Plex Mono)', () => {
    const { glyphs } = scriptFont('IBM Plex Mono Regular').layout('A B')
    expect(glyphs.map((glyph) => glyph.bbox.maxX > 0)).toEqual([true, false, true])
  })

  it('a mark without a place on its letter is passed over instead of ending the export', () => {
    const { glyphs, positions } = scriptFont('Noto Sans Arabic without anchors').layout('معلّم كَ')
    expect(glyphs.length).toBe(positions.length)
    expect(glyphs.every((glyph) => glyph.id > 0)).toBe(true)
  })

  it('remembers for every glyph the letters it was made from', () => {
    const layout = scriptFont('Noto Sans Arabic Regular').layout('مع')
    const letters = lettersOf(layout)?.flat() ?? []
    expect(String.fromCodePoint(...letters)).toBe('مع')
  })

  it('other fonts read the same as before', () => {
    const bytes = scriptFontBytes('Noto Sans Devanagari Regular')
    const plain = fontkit.create(bytes as Buffer) as fontkit.Font
    const ids = (font: fontkit.Font): number[] =>
      font.layout('हर शिक्षक').glyphs.map(({ id }) => id)
    expect(ids(scriptFont('Noto Sans Devanagari Regular'))).toEqual(ids(plain))
  })
})
