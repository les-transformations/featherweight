import { beforeEach, describe, expect, it } from 'vitest'

import { canvasOf, Pages } from '../src/main/pages'
import { ExportableNode, framesOnCanvas, scanPage } from '../src/main/selection'

type Fake = {
  id: string
  name: string
  type: string
  visible: boolean
  removed: boolean
  parent: Fake | null
  children: Fake[]
  width: number
  height: number
  absoluteTransform: number[][]
  absoluteBoundingBox: null
  absoluteRenderBounds: null
  fills: unknown[]
  getPluginData: () => string
}

function node(id: string, type = 'FRAME', children: Fake[] = [], at = { x: 0, y: 0 }): Fake {
  const made: Fake = {
    id,
    name: id,
    type,
    visible: true,
    removed: false,
    parent: null,
    children,
    width: 595,
    height: 842,
    absoluteTransform: [
      [1, 0, at.x],
      [0, 1, at.y]
    ],
    absoluteBoundingBox: null,
    absoluteRenderBounds: null,
    fills: [],
    getPluginData: () => ''
  }
  for (const child of children) child.parent = made
  return made
}

const asPage = (fake: Fake): ExportableNode => fake as unknown as ExportableNode

let canvas: Fake
let cover: Fake
let inSection: Fake
let button: Fake

beforeEach(() => {
  button = node('button', 'RECTANGLE')
  cover = node('cover', 'FRAME', [button])
  inSection = node('in-section', 'FRAME', [], { x: 5000, y: 10 })
  const hidden = { ...node('hidden'), visible: false }
  canvas = node('canvas', 'PAGE', [
    cover,
    node('loose', 'INSTANCE'),
    hidden,
    node('section', 'SECTION', [inSection, node('note', 'TEXT')])
  ])
  const root = node('root', 'DOCUMENT', [node('other', 'PAGE'), canvas])
  Object.assign(globalThis, { figma: { editorType: 'figma', currentPage: canvas, root } })
})

describe('framesOnCanvas', () => {
  it('takes frames, also in sections, and leaves out hidden frames and loose parts', () => {
    expect(framesOnCanvas().map((found) => found.id)).toEqual(['cover', 'in-section'])
  })
})

describe('Pages', () => {
  it('takes a page once', () => {
    const pages = new Pages()
    expect(pages.add([asPage(cover), asPage(inSection)])).toBe(true)
    expect(pages.add([asPage(cover)])).toBe(false)
    expect(pages.items().map((item) => item.id)).toEqual(['cover', 'in-section'])
  })

  it('gives the place on the whole canvas, and which Figma page it is on', () => {
    const pages = new Pages()
    pages.add([asPage(inSection)])
    expect(pages.items()[0]).toMatchObject({ x: 5000, y: 10, canvas: 1, version: 1 })
    expect(canvasOf(asPage(inSection))?.id).toBe('canvas')
  })

  it('finds the page a change belongs to, also after the layer is gone', async () => {
    const pages = new Pages()
    pages.add([asPage(cover), asPage(inSection)])
    const page = pages.nextToScan()
    const found = await scanPage(asPage(cover), () => false)
    if (page === undefined || found === null) throw new Error('nothing to scan')
    pages.settle(page, page.version, found)

    const changed = button as unknown as SceneNode
    expect(pages.touchedBy({ id: 'button', node: changed })).toEqual(['cover'])
    const gone = { id: 'button', type: 'RECTANGLE', removed: true } as unknown as RemovedNode
    expect(pages.touchedBy({ id: 'button', node: gone })).toEqual(['cover'])
    expect(pages.touchedBy({ id: 'unknown', node: { ...gone, id: 'unknown' } })).toEqual([])
  })

  it('looks through a page again only after it changed', async () => {
    const pages = new Pages()
    pages.add([asPage(cover)])
    const page = pages.nextToScan()
    const found = await scanPage(asPage(cover), () => false)
    if (page === undefined || found === null) throw new Error('nothing to scan')
    pages.settle(page, page.version, found)
    expect(pages.nextToScan()).toBeUndefined()

    pages.markChanged(new Set(['cover']))
    expect(pages.nextToScan()?.node.id).toBe('cover')
    expect(pages.items()[0].version).toBe(2)
  })

  it('drops a page that was deleted in Figma', () => {
    const pages = new Pages()
    pages.add([asPage(cover), asPage(inSection)])
    cover.removed = true
    expect(pages.dropDeleted()).toBe(true)
    expect(pages.dropDeleted()).toBe(false)
    expect(pages.items().map((item) => item.id)).toEqual(['in-section'])
  })
})

describe('scanPage: fonts', () => {
  it('leaves out a font that is only on spaces', async () => {
    const segment = (family: string, characters: string): object => ({
      characters,
      fontName: { family, style: 'Regular' },
      fontSize: 12
    })
    const text = {
      ...node('text', 'TEXT'),
      characters: 'Hello ',
      strokes: [],
      effects: [],
      fills: [{ type: 'SOLID' }],
      textDecoration: 'NONE',
      getStyledTextSegments: () => [segment('Inter', 'Hello'), segment('Helvetica', ' ')]
    }
    const empty = { ...text, id: 'empty', characters: ' \u200b\n' }
    const page = node('page', 'FRAME', [text, empty] as unknown as Fake[])
    const found = await scanPage(asPage(page), () => false)
    expect(found?.scan.fonts.map((font) => font.family)).toEqual(['Inter'])
    expect(found?.scan.textCount).toBe(1)
  })
})
