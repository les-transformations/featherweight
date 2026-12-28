import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_SETTINGS } from '../src/lib/types'

const handlers = new Map<string, (...args: unknown[]) => void>()
const sent: Array<[string, unknown]> = []

vi.mock('@create-figma-plugin/utilities', () => ({
  emit: (name: string, value: unknown) => sent.push([name, value]),
  on: (name: string, handler: (...args: unknown[]) => void) => handlers.set(name, handler),
  showUI: () => undefined
}))

type Fake = Record<string, unknown> & { id: string; children: Fake[]; removed: boolean }

const figmaEvents = new Map<string, (event?: unknown) => void>()
let canvas: Fake
let selection: Fake[]

function node(id: string, type: string, children: Fake[] = [], x = 0): Fake {
  const made: Fake = {
    id,
    name: `Page ${id}`,
    type,
    visible: true,
    removed: false,
    parent: null,
    children,
    width: 595,
    height: 842,
    fills: [],
    clipsContent: true,
    absoluteTransform: [
      [1, 0, x],
      [0, 1, 0]
    ],
    getPluginData: () => '',
    exportAsync: async () => new Uint8Array([1]),
    clone: () => {
      throw new Error('Figma ran out of memory')
    }
  }
  for (const child of children) child.parent = made
  return made
}

const last = (name: string): unknown =>
  [...sent].reverse().find(([sentName]) => sentName === name)?.[1]
const ask = (name: string, ...args: unknown[]): void => handlers.get(name)?.(...args)
const ids = (): string[] => (last('pages') as Array<{ id: string }>).map((page) => page.id)

beforeEach(async () => {
  vi.resetModules()
  handlers.clear()
  figmaEvents.clear()
  sent.length = 0
  selection = []
  canvas = {
    ...node('canvas', 'PAGE', [node('b', 'FRAME', [], 700), node('a', 'FRAME', [], 0)]),
    on: (name: string, handler: (event?: unknown) => void) => figmaEvents.set(name, handler),
    off: () => undefined,
    findAllWithCriteria: () => []
  }
  for (const child of canvas.children) child.parent = canvas
  Object.defineProperty(canvas, 'selection', { get: () => selection })
  const root = node('root', 'DOCUMENT', [canvas])
  Object.assign(globalThis, {
    figma: {
      editorType: 'figma',
      root,
      currentPage: canvas,
      on: (name: string, handler: () => void) => figmaEvents.set(name, handler),
      notify: () => undefined,
      closePlugin: vi.fn(),
      getImageByHash: () => null,
      getNodeByIdAsync: async (id: string) =>
        canvas.children.find((child) => child.id === id && !child.removed) ?? null,
      clientStorage: {
        getAsync: async () => undefined,
        setAsync: async () => undefined,
        deleteAsync: async () => undefined,
        keysAsync: async () => []
      }
    }
  })
  const { default: main } = await import('../src/main')
  await main()
  ask('ui:ready')
})

describe('the page list on the Figma side', () => {
  it('starts empty, and only says what there is to bring in', () => {
    expect(last('pages')).toBeUndefined()
    expect(last('pages:available')).toEqual({
      all: { total: 2, fresh: 2 },
      selection: { total: 0, fresh: 0 }
    })
  })

  it('stays as it is when the selection in Figma changes', async () => {
    selection = [canvas.children[0]]
    figmaEvents.get('selectionchange')?.()
    await vi.waitFor(() =>
      expect(last('pages:available')).toMatchObject({ selection: { total: 1, fresh: 1 } })
    )
    ask('pages:add', 'selection')
    expect(ids()).toEqual(['b'])

    selection = []
    figmaEvents.get('selectionchange')?.()
    await vi.waitFor(() =>
      expect(last('pages:available')).toMatchObject({ selection: { total: 0, fresh: 0 } })
    )
    expect(ids()).toEqual(['b'])
    expect(last('pages:available')).toMatchObject({ all: { total: 2, fresh: 1 } })
  })

  it('looks through every page it gets, and sends their pictures when asked', async () => {
    ask('pages:add', 'all')
    await vi.waitFor(() => expect(sent.filter(([name]) => name === 'pages:scan')).toHaveLength(2))
    ask('frames:thumbs:request', ['a', 'gone'])
    await vi.waitFor(() =>
      expect(last('frames:thumbs')).toEqual([{ id: 'a', thumb: new Uint8Array([1]) }])
    )
  })

  it('takes a page off when the user does, or deletes it in Figma', async () => {
    ask('pages:add', 'all')
    ask('pages:remove', ['b'])
    expect(ids()).toEqual(['a'])

    const [, page] = canvas.children
    page.removed = true
    figmaEvents.get('nodechange')?.({
      nodeChanges: [{ type: 'DELETE', id: 'a', node: { id: 'a', removed: true } }]
    })
    await vi.waitFor(() => expect(ids()).toEqual([]))
  })

  it('stops the whole export at a page that fails, and says which', async () => {
    ask('pages:add', 'all')
    ask('export', {
      order: ['a', 'b'],
      settings: DEFAULT_SETTINGS,
      fileName: 'Handbook',
      details: { title: 'Handbook', author: '', subject: '', keywords: '' }
    })
    await vi.waitFor(() => expect(last('error')).toBeDefined())
    expect(last('error')).toEqual({
      message:
        'Page 1, Page a, could not be exported, so no file was saved. Try again, or go back and untick that page.',
      detail: 'Figma ran out of memory'
    })
    expect(last('done')).toBeUndefined()
    expect(sent.filter(([name]) => name === 'progress')).toHaveLength(1)
  })

  it('Done closes the plugin', () => {
    ask('close')
    expect(figma.closePlugin).toHaveBeenCalled()
  })
})
