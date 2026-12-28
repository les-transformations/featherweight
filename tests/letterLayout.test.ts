import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { encodeGlyph, toUnicode } from '../src/ui/glyphCodes'
import { pdfLibFontkit } from '../src/ui/fontkitAdapter'
import { layoutLetters, lettersPerGlyph } from '../src/ui/letterLayout'
import { scriptFont, ScriptFont, scriptFontBytes } from './fixtures/scriptFonts'

const lettersOfLine = (name: ScriptFont, text: string): string[] | undefined =>
  lettersPerGlyph(layoutLetters(scriptFont(name), text, {}), [...text])?.map((own) => own.join(''))

/** The letters of every code, as readers of the PDF find them */
async function lettersInFile(name: ScriptFont, lines: readonly string[]): Promise<string[]> {
  const document = await PDFDocument.create()
  document.registerFontkit(pdfLibFontkit())
  document.addPage()
  const font = await document.embedFont(scriptFontBytes(name), { subset: true })
  const codes = lines.map((text) => {
    const layout = layoutLetters(scriptFont(name), text, {})
    const letters = lettersPerGlyph(layout, [...text]) ?? []
    return layout.glyphs.map((glyph, at) => encodeGlyph(font, glyph, letters[at].join('')))
  })
  const file = await PDFDocument.load(await document.save({ useObjectStreams: false }))
  const tables = file.context.enumerateIndirectObjects().flatMap(([, object]) => {
    if (!(object instanceof PDFRawStream)) return []
    const text = Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')
    return text.includes('beginbfchar') ? [text] : []
  })
  const table = new Map(
    [...tables.join('\n').matchAll(/<([0-9A-F]{4})> <([0-9A-F]*)>/g)].map(([, code, letters]) => [
      code,
      Buffer.from(letters, 'hex').swap16().toString('utf16le')
    ])
  )
  return codes.map((line) => line.map((code) => table.get(code) ?? '?').join(''))
}

describe('glyphs of a whole line', () => {
  it('Inter: a colon between digits and capitals in brackets have their own shapes, as in Figma', () => {
    const probe = scriptFont('Inter Regular')
    const alone = (char: string): number => probe.layout(char).glyphs[0].id
    const ids = (text: string): number[] =>
      layoutLetters(probe, text, {}).glyphs.map((glyph) => glyph.id)
    expect(ids('6:00')[1]).not.toBe(alone(':'))
    expect(ids('(AB)')[0]).not.toBe(alone('('))
    expect(ids('10x20')[2]).not.toBe(alone('x'))
    expect(ids('x: (')).toEqual([...'x: ('].map(alone))
  })

  it('a joined "fi" stands for both letters', () => {
    expect(lettersOfLine('Lora Regular', 'fi AV')).toEqual(['fi', ' ', 'A', 'V'])
  })

  it('Noto Sans: "ụ" stays one letter instead of a "u" and a dot', () => {
    expect(scriptFont('Noto Sans Regular').layout('ụ').glyphs).toHaveLength(2)
    expect(lettersOfLine('Noto Sans Regular', 'tục')).toEqual(['t', 'ụ', 'c'])
  })

  it('keeps the parts when the whole letter would move the letters after it', () => {
    expect(lettersOfLine('Montserrat Regular', 'aĿa')).toEqual(['a', 'Ŀ', '', 'a'])
  })
})

describe('letters of a shape', () => {
  it('are kept apart when one shape stands for several letters', async () => {
    const lines = ['10x20', '10×20']
    await expect(lettersInFile('Inter Regular', lines)).resolves.toEqual(lines)
  })

  it('are right in Vietnamese', async () => {
    const lines = ['tục', 'tuc']
    await expect(lettersInFile('Noto Sans Regular', lines)).resolves.toEqual(lines)
  })

  it('shapes without letters come last, in groups of at most a hundred', () => {
    const entries = Array.from({ length: 150 }, (_, at): [number, string] => [
      at + 1,
      at === 0 ? '' : 'a'
    ])
    const table = toUnicode(entries)
    expect([...table.matchAll(/(\d+) beginbfchar/g)].map(([, count]) => count)).toEqual([
      '100',
      '50'
    ])
    expect(table.indexOf('<0001> <>')).toBeGreaterThan(table.lastIndexOf('<0061>'))
  })
})
