import { decodePDFRawStream, PDFDocument, PDFOperator, PDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { pdfLibFontkit } from '../src/ui/fontkitAdapter'
import { layoutPiece, shapedPieces, showGlyphs, splitPiece } from '../src/ui/shapedText'
import { scriptFont, ScriptFont, scriptFontBytes } from './fixtures/scriptFonts'

type Drawn = { labels: string[]; ops: string; read: string }

async function drawn(name: ScriptFont, text: string, subset = true): Promise<Drawn> {
  const document = await PDFDocument.create()
  document.registerFontkit(pdfLibFontkit())
  const page = document.addPage()
  const font = await document.embedFont(scriptFontBytes(name), { subset })
  const probe = scriptFont(name)
  const operators: PDFOperator[] = shapedPieces(text, text).flatMap((piece) =>
    showGlyphs(page, font, layoutPiece(probe, piece, {}), piece, probe.unitsPerEm, 10)
  )
  const ops = operators.map(String).join('\n')
  const labels = [...ops.matchAll(/ActualText <([0-9A-Fa-f]+)>/g)].map(([, hex]) =>
    Buffer.from(hex.slice(4), 'hex').swap16().toString('utf16le')
  )
  const file = await PDFDocument.load(await document.save({ useObjectStreams: false }))
  return { labels, ops, read: lettersIn(file, ops) }
}

/** What the codes on the page stand for, from left to right */
function lettersIn(file: PDFDocument, ops: string): string {
  const tables = file.context.enumerateIndirectObjects().flatMap(([, object]) => {
    if (!(object instanceof PDFRawStream)) return []
    const table = Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')
    return table.includes('beginbfchar') ? [table] : []
  })
  const letters = new Map(
    [...tables.join('\n').matchAll(/<([0-9A-F]{4})> <([0-9A-F]*)>/g)].map(([, code, hex]) => [
      code,
      Buffer.from(hex, 'hex').swap16().toString('utf16le')
    ])
  )
  return [...ops.matchAll(/<([0-9A-F]{4})>/g)].map(([, code]) => letters.get(code) ?? '?').join('')
}

const turned = (text: string): string => [...text].reverse().join('')

describe('text in joined scripts', () => {
  it('Hindi: every word carries its letters as they are typed', async () => {
    const { labels } = await drawn('Noto Sans Devanagari Regular', 'हर शिक्षक 1')
    expect(labels).toEqual(['हर ', 'शिक्षक ', '1'])
  })

  it('Arabic: one code for every letter and mark, so that turning the line around gives the text', async () => {
    const { labels, ops, read } = await drawn('Noto Sans Arabic Regular', 'معلّم')
    expect(labels).toEqual([])
    expect(ops).toContain('/ReversedChars BMC')
    expect(turned(read)).toBe('معلّم')
  })

  it('Arabic in a font that has to stay whole: every letter is labelled with its marks', async () => {
    const { labels } = await drawn('Noto Sans Arabic Regular', 'معلّم', false)
    expect(labels).toEqual(['م', 'لّ', 'ع', 'م'])
  })

  it('Hebrew: needs no labels, because every glyph is one letter', async () => {
    const { labels, ops } = await drawn('Noto Sans Hebrew Regular', 'שלום.')
    expect(labels).toEqual([])
    expect(ops).not.toBe('')
  })

  it('Thai: the ring of "am" and the tone mark both find a place above the letter', () => {
    const [piece] = shapedPieces('น้ำ', 'น้ำ')
    const layout = layoutPiece(scriptFont('Noto Sans Thai Regular'), piece, {})
    const missing = layout.glyphs.filter((glyph) => glyph.id === 0)
    expect(missing).toEqual([])
    expect(layout.positions.filter(({ xAdvance }) => xAdvance > 0)).toHaveLength(2)
  })

  it('hidden joiners stay in the text and are left out of the places in the run', () => {
    const [piece] = shapedPieces('می\u200cخ', 'میخ')
    expect(piece.text).toBe('می\u200cخ')
    expect(piece.places).toEqual([0, 1, 2, 2])
  })

  it('cuts out the letters another font has to draw, still from left to right', () => {
    const [piece] = shapedPieces('مع₹لم', 'مع₹لم').filter(({ text }) => text.includes('₹'))
    const parts = splitPiece(piece, new Set([0x20b9]))
    expect(parts.map((part) => [part.piece.text, part.fallback])).toContainEqual(['₹', true])
  })
})
