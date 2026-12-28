import { describe, expect, it } from 'vitest'

import { extractText } from '../src/main/text'

Object.assign(globalThis, { figma: { mixed: Symbol('mixed') } })

type Paragraph = {
  text: string
  type: 'ORDERED' | 'UNORDERED' | 'NONE' | null
  indentation: number
}

/** A text node as Figma presents it; type null is a paragraph the plugin API has no name for */
function fakeNode(paragraphs: Paragraph[], bold: [number, number]): TextNode {
  const characters = paragraphs.map(({ text }) => text).join('\n')
  const paragraphAt = (index: number): Paragraph => {
    let end = 0
    for (const paragraph of paragraphs) {
      end += paragraph.text.length + 1
      if (index < end) return paragraph
    }
    throw new Error('out of range')
  }
  const segment = (start: number, end: number, style: string) => ({
    start,
    end,
    characters: characters.slice(start, end),
    fontName: { family: 'Inter', style },
    fontSize: 12,
    fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }],
    letterSpacing: { unit: 'PIXELS', value: 0 },
    textDecoration: 'NONE',
    textCase: 'ORIGINAL',
    hyperlink: null,
    openTypeFeatures: {},
    indentation: 0
  })
  return {
    id: '1:1',
    name: 'text',
    characters,
    absoluteTransform: [
      [1, 0, 0],
      [0, 1, 0]
    ],
    absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 },
    absoluteRenderBounds: null,
    exportAsync: async ({ svgOutlineText }: { svgOutlineText: boolean }) =>
      svgOutlineText ? '<svg>shapes</svg>' : '<svg>text</svg>',
    getStyledTextSegments: (fields: string[]) => {
      if (fields.includes('listOptions') && paragraphs.some(({ type }) => type === null)) {
        throw new Error('in getStyledTextSegments: Unknown list option')
      }
      return [
        segment(0, bold[0], 'Regular'),
        segment(bold[0], bold[1], 'Bold'),
        segment(bold[1], characters.length, 'Regular')
      ].filter(({ start, end }) => end > start)
    },
    getRangeListOptions: (start: number) => {
      const { type } = paragraphAt(start)
      if (type === null) throw new Error('in getRangeListOptions: Unknown list option')
      return { type }
    },
    getRangeIndentation: (start: number) => paragraphAt(start).indentation
  } as unknown as TextNode
}

const extract = (node: TextNode) => extractText(node, node)

describe('extractText — a paragraph type the plugin API has no name for', () => {
  it('reads the list type paragraph by paragraph and treats the unnamed one as plain text', async () => {
    const result = await extract(
      fakeNode(
        [
          { text: 'Title', type: null, indentation: 0 },
          { text: 'one', type: 'UNORDERED', indentation: 1 },
          { text: 'end', type: 'NONE', indentation: 0 }
        ],
        [0, 5]
      )
    )
    if ('failed' in result) throw new Error('should have been extracted')
    expect(
      result.source.segments.map(({ start, end, fontName, listType }) => [
        start,
        end,
        fontName.style,
        listType
      ])
    ).toEqual([
      [0, 5, 'Bold', 'NONE'],
      // The line break, which takes the font before it
      [5, 6, 'Bold', 'NONE'],
      [6, 10, 'Regular', 'UNORDERED'],
      [10, 13, 'Regular', 'NONE']
    ])
  })

  it('leaves the layer outlined when the unnamed paragraph is indented and may have a marker', async () => {
    const result = await extract(fakeNode([{ text: 'item', type: null, indentation: 1 }], [0, 0]))
    expect(result).toEqual({ failed: { code: 'reject.paragraphType' } })
  })
})

describe('extractText: numbered lists', () => {
  const layer = (type: 'ORDERED' | 'UNORDERED') =>
    extract(
      fakeNode(
        [
          { text: 'one', type, indentation: 1 },
          { text: 'odd', type: null, indentation: 0 }
        ],
        [0, 0]
      )
    )

  it('takes the shapes along, because only those show the number', async () => {
    const result = await layer('ORDERED')
    if ('failed' in result) throw new Error('should have been extracted')
    expect(result.source.svg).toBe('<svg>text</svg>')
    expect(result.source.outline).toBe('<svg>shapes</svg>')
  })

  it('leaves them out for bullets', async () => {
    const result = await layer('UNORDERED')
    if ('failed' in result) throw new Error('should have been extracted')
    expect(result.source.outline).toBeUndefined()
  })
})

describe('extractText: small caps', () => {
  it('become the font features that draw them', async () => {
    const featuresFor = async (textCase: string): Promise<unknown> => {
      const node = fakeNode([{ text: 'one', type: 'NONE', indentation: 0 }], [0, 0])
      const read = node.getStyledTextSegments.bind(node) as (fields: string[]) => object[]
      const result = await extract({
        ...node,
        getStyledTextSegments: (fields: string[]) =>
          read(fields).map((own) => ({ ...own, textCase, openTypeFeatures: { ONUM: true } }))
      } as unknown as TextNode)
      return 'failed' in result ? result : result.source.segments[0].features
    }
    await expect(featuresFor('ORIGINAL')).resolves.toEqual({ onum: true })
    await expect(featuresFor('SMALL_CAPS')).resolves.toEqual({ onum: true, smcp: true })
    await expect(featuresFor('SMALL_CAPS_FORCED')).resolves.toEqual({
      onum: true,
      smcp: true,
      c2sc: true
    })
  })
})
