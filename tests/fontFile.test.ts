import { describe, expect, it } from 'vitest'

import {
  embeddingForbidden,
  FontFacts,
  parseFontVersion,
  screenFontFile,
  weightMismatch
} from '../src/lib/fontFile'

const TTF: FontFacts = { tables: ['glyf', 'loca', 'cmap', 'head', 'OS/2'], axes: [] }

describe('screenFontFile', () => {
  it('accepts a static TTF', () => {
    expect(screenFontFile(TTF)).toEqual({ ok: true })
  })

  it('accepts OTF (CFF) too, since 2.3', () => {
    const otf: FontFacts = { tables: ['CFF ', 'cmap', 'head'], axes: [] }
    expect(screenFontFile(otf).ok).toBe(true)
  })

  it("does not trip over the trailing space in the CFF table name ('CFF ')", () => {
    expect(screenFontFile({ tables: ['CFF2'], axes: [] }).ok).toBe(true)
    expect(screenFontFile({ tables: ['CFF '], axes: [] }).ok).toBe(true)
  })

  it('rejects variable fonts, which would embed the wrong weight', () => {
    const variable: FontFacts = { ...TTF, axes: ['wght'] }
    const verdict = screenFontFile(variable)
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) expect(verdict.reason.code).toBe('fontFile.variable')
  })

  it('unusable without glyf or CFF', () => {
    const verdict = screenFontFile({ tables: ['cmap', 'head'], axes: [] })
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) expect(verdict.reason.code).toBe('fontFile.noOutlines')
  })

  it('rejects a variable CFF font too', () => {
    const verdict = screenFontFile({ tables: ['CFF2'], axes: ['wght'] })
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) expect(verdict.reason.code).toBe('fontFile.variable')
  })
})

describe('weightMismatch', () => {
  const facts = (weightClass: number, italic: boolean): FontFacts => ({
    ...TTF,
    weightClass,
    italic
  })

  it('says nothing when it matches', () => {
    expect(weightMismatch(facts(700, false), { weight: 700, italic: false })).toEqual({
      differs: false
    })
  })

  it('reports a Regular file in a Bold slot', () => {
    const result = weightMismatch(facts(400, false), { weight: 700, italic: false })
    expect(result.differs).toBe(true)
    if (result.differs) expect(result.fileWeight).toBe(400)
  })

  it('reports a different slant', () => {
    expect(weightMismatch(facts(400, true), { weight: 400, italic: false }).differs).toBe(true)
  })

  it('treats old GDI values (Thin 250, ExtraLight 250/275) as the same', () => {
    expect(weightMismatch(facts(250, false), { weight: 100, italic: false }).differs).toBe(false)
    expect(weightMismatch(facts(250, false), { weight: 200, italic: false }).differs).toBe(false)
    expect(weightMismatch(facts(275, false), { weight: 200, italic: false }).differs).toBe(false)
  })

  it('does not complain when the file states no weight', () => {
    expect(weightMismatch(TTF, { weight: 700, italic: false })).toEqual({ differs: false })
  })
})

describe('parseFontVersion', () => {
  it('keeps only the number from the name table version', () => {
    expect(parseFontVersion('Version 3.019;git-0a5106e0b')).toBe('3.019')
    expect(parseFontVersion('4.001;git-66647c0bb')).toBe('4.001')
    expect(parseFontVersion('Version 1.3.9')).toBe('1.3.9')
  })

  it('undefined without a number', () => {
    expect(parseFontVersion('Version')).toBeUndefined()
    expect(parseFontVersion(undefined)).toBeUndefined()
  })
})

describe('screenFontFile: embedding permission flag (OS/2 fsType)', () => {
  it('rejects Restricted-only and bitmap-only files', () => {
    const restricted = screenFontFile({ ...TTF, embedding: 'restricted' })
    expect(restricted.ok).toBe(false)
    if (!restricted.ok) expect(restricted.reason.code).toBe('fontFile.restricted')
    const bitmap = screenFontFile({ ...TTF, embedding: 'bitmap-only' })
    expect(bitmap.ok).toBe(false)
    if (!bitmap.ok) expect(bitmap.reason.code).toBe('fontFile.bitmapOnly')
  })

  it('accepts Preview & Print, Editable and Installable', () => {
    for (const embedding of ['preview', 'editable', 'installable'] as const) {
      expect(screenFontFile({ ...TTF, embedding })).toEqual({ ok: true })
    }
  })

  it('does not block when the flag is unknown (old entries)', () => {
    expect(screenFontFile(TTF)).toEqual({ ok: true })
    expect(embeddingForbidden(TTF)).toBeNull()
  })

  it('the variable font check comes first', () => {
    const verdict = screenFontFile({ ...TTF, axes: ['wght'], embedding: 'restricted' })
    if (!verdict.ok) expect(verdict.reason.code).toBe('fontFile.variable')
  })
})
