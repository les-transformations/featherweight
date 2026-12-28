import { TextRunSource, TextSegment } from '../../src/lib/types'
import { FontProbe } from '../../src/ui/fontkitAdapter'
import data from './listNumbers.json'

type Sample = (typeof data.cases)[number]

export const sampleNamed = (name: string): Sample => {
  const found = data.cases.find((sample) => sample.name === name)
  if (found === undefined) throw new Error(`no sample ${name}`)
  return found
}

/** A font that knows its letters' shapes, as fontkit gives them */
export function probeOf(name: string): FontProbe {
  const font = data.fonts[name as keyof typeof data.fonts]
  const letters = font.letters as Record<string, Array<Array<string | number>>>
  return {
    unitsPerEm: font.unitsPerEm,
    hasGlyphForCodePoint: (point: number) => String.fromCodePoint(point) in letters,
    layout: (text: string) => {
      const chars = [...text]
      return {
        glyphs: chars.map((char) => ({
          id: char.codePointAt(0) ?? 0,
          codePoints: [char.codePointAt(0) ?? 0],
          advanceWidth: 500,
          bbox: { minX: 0, maxX: 500 },
          path: {
            commands: (letters[char] ?? []).map(([command, ...args]) => ({ command, args }))
          }
        })),
        positions: chars.map(() => ({ xAdvance: 500, xOffset: 0, yOffset: 0 }))
      }
    }
  } as unknown as FontProbe
}

/** The layer as the plugin sees it. With `only`, a layer that holds just that item of the list */
export function sourceOf(name: string, only?: number): TextRunSource {
  const sample = sampleNamed(name)
  const [family, ...style] = sample.font.split(' ')
  const lines = sample.characters.split('\n')
  const kept = lines.map((_, index) => index).filter((i) => only === undefined || i === only)
  let at = 0
  const segments = kept.map((index): TextSegment => {
    const start = at
    at += lines[index].length + 1
    const [listType, indentation] = sample.items[index]
    return {
      start,
      end: at,
      fontName: { family, style: style.join(' ') },
      fontSize: sample.size,
      fills: [{ r: 0, g: 0, b: 0, a: 1 }],
      letterSpacing: { unit: 'PIXELS', value: 0 },
      textDecoration: 'NONE',
      textCase: 'ORIGINAL',
      features: {},
      hyperlink: null,
      listType: listType as TextSegment['listType'],
      indentation: Number(indentation)
    }
  })
  let line = -1
  return {
    nodeId: name,
    characters: kept.map((index) => lines[index]).join('\n'),
    svg: sample.svg.replace(/<tspan.*?<\/tspan>/gs, (tspan) => {
      line += 1
      return only === undefined || line === only ? tspan : ''
    }),
    outline: sample.outline,
    offset: { x: 0, y: 0 },
    segments
  }
}
