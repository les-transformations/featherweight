import { describe, expect, it } from 'vitest'

import { hasRtl, mirrored, visualPieces } from '../src/lib/bidi'

const shown = (text: string, base?: 'ltr' | 'rtl'): string[] =>
  visualPieces(text, base).map((piece) => piece.text)

describe('the order of right-to-left text on the page', () => {
  it('leaves other text alone', () => {
    expect(hasRtl('Résumé 12 हिन्दी')).toBe(false)
    expect(visualPieces('Plain text')).toEqual([{ text: 'Plain text', at: 0, rtl: false }])
  })

  it('puts the start of an Arabic line on the right, with numbers and names the usual way round', () => {
    expect(shown('يبدأ PgCTL في 14 يناير', 'rtl')).toEqual([
      ' يناير',
      '14',
      ' في ',
      'PgCTL',
      'يبدأ '
    ])
  })

  it('keeps an English line in order around an Arabic word', () => {
    const pieces = visualPieces('The word سلام means peace', 'ltr')
    expect(pieces.map(({ rtl }) => rtl)).toEqual([false, true, false])
    expect(pieces.map(({ at }) => at)).toEqual([0, 9, 13])
  })

  it('turns brackets around', () => {
    expect(mirrored('(שלום)')).toBe(')שלום(')
  })
})
