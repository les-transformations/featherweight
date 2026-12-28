import { beforeEach, describe, expect, it } from 'vitest'

import {
  cropWindow,
  enclosingRect,
  fillWindow,
  PaintWindow,
  pieceTransform
} from '../src/lib/cropWindow'
import {
  DEFAULT_SETTINGS,
  Settings,
  ResizeRequestPayload,
  ResizeManyRequestPayload
} from '../src/lib/types'
import { settleResponse } from '../src/main/bridge'
import { forgetReplacements, ImageStats, imageUsagesOf, shrinkImages } from '../src/main/images'
import { windowOf } from '../src/lib/imageCrop'
import { rememberSize } from '../src/main/imageSize'

const SETTINGS: Settings = { ...DEFAULT_SETTINGS, multiplier: 1.5, maxEdge: 1920, minEdge: 640 }
const SOURCE = { width: 3000, height: 4000 }
const IDENTITY = [
  [1, 0, 0],
  [0, 1, 0]
]

type Paint = Record<string, unknown>
type FakeNode = {
  id: string
  type: string
  name: string
  visible: boolean
  width: number
  height: number
  absoluteTransform: number[][]
  fills: Paint[]
  children: FakeNode[]
}

const crop = (t: number[][]): Paint => ({
  type: 'IMAGE',
  visible: true,
  imageHash: 'photo',
  scaleMode: 'CROP',
  imageTransform: t,
  opacity: 1,
  blendMode: 'NORMAL'
})
const fill = (): Paint => ({
  type: 'IMAGE',
  visible: true,
  imageHash: 'photo',
  scaleMode: 'FILL',
  rotation: 0,
  opacity: 1,
  blendMode: 'NORMAL'
})

function rect(id: string, width: number, height: number, paint: Paint): FakeNode {
  return {
    id,
    type: 'RECTANGLE',
    name: id,
    visible: true,
    width,
    height,
    absoluteTransform: IDENTITY,
    fills: [paint],
    children: []
  }
}
const T_A = [
  [0.1, 0, 0.45],
  [0, 0.075, 0.4625]
]
const T_B = [
  [0.25, 0, 0.375],
  [0, 0.1875, 0.40625]
]
const T_D = [
  [0.05, 0, 0.2],
  [0, 0.0375, 0.70625]
]

function frameA(): FakeNode {
  return {
    id: 'frame',
    type: 'FRAME',
    name: 'frame',
    visible: true,
    width: 900,
    height: 460,
    absoluteTransform: IDENTITY,
    fills: [],
    children: [rect('A', 100, 100, crop(T_A))]
  }
}

function frame(withWhole: boolean): FakeNode {
  const children = [
    rect('A', 100, 100, crop(T_A)),
    rect('B', 300, 300, crop(T_B)),
    rect('D', 200, 200, crop(T_D)),
    rect('C', 300, 100, fill())
  ]
  if (withWhole) children.push(rect('E', 150, 200, fill()))
  return {
    id: 'frame',
    type: 'FRAME',
    name: 'frame',
    visible: true,
    width: 900,
    height: 460,
    absoluteTransform: IDENTITY,
    fills: [],
    children
  }
}

let created: string[] = []
let sent = 0
let sentMany = 0
let manyBytes = [30_000, 110_000, 7_000, 160_000]
let manyOk = true
let failure: 'create' | 'read' | null = null

beforeEach(() => {
  created = []
  sent = 0
  sentMany = 0
  manyBytes = [30_000, 110_000, 7_000, 160_000]
  manyOk = true
  failure = null
  forgetReplacements()
  rememberSize('photo', SOURCE)
  Object.assign(globalThis, {
    figma: {
      mixed: Symbol('mixed'),
      getImageByHash: (hash: string) => ({
        hash,
        getBytesAsync: async () => new Uint8Array(3_000_000),
        getSizeAsync: async () => SOURCE
      }),
      createImage: (bytes: Uint8Array) => {
        const isPiece = created.length > 0
        if (isPiece && failure === 'create') throw new Error('piece creation failed')
        const hash = `new-${created.length + 1}`
        created.push(hash)
        return {
          hash,
          getBytesAsync: async () => {
            if (isPiece && failure === 'read') throw new Error('piece read failed')
            return bytes
          }
        }
      },
      clientStorage: { getAsync: async () => undefined, setAsync: async () => undefined }
    }
  })
})

const send = (payload: { reqId: string }): void => {
  sent += 1
  settleResponse(payload.reqId, {
    ok: true,
    bytes: new Uint8Array(500_000),
    mime: 'image/jpeg',
    width: 1440,
    height: 1920,
    changed: true
  })
}
const sendMany = (payload: { reqId: string; jobs: Array<{ targetLongEdge: number }> }): void => {
  sentMany += 1
  if (!manyOk) {
    settleResponse(payload.reqId, { ok: false, reason: 'nope' })
    return
  }
  settleResponse(payload.reqId, {
    ok: true,
    results: payload.jobs.map((job, at) => ({
      bytes: new Uint8Array(manyBytes[at]),
      mime: 'image/jpeg',
      width: job.targetLongEdge,
      height: job.targetLongEdge
    }))
  })
}
const run = (root: FakeNode) =>
  shrinkImages(
    root as unknown as SceneNode,
    SETTINGS,
    send,
    () => undefined,
    () => false,
    undefined,
    sendMany
  )

const fillOf = (root: FakeNode, id: string) =>
  (root.children.find((c) => c.id === id) as FakeNode).fills[0]

const counts = (stats: ImageStats) => ({
  ...stats,
  processed: stats.processed.length,
  cropped: stats.cropped.length,
  recovered: stats.recovered.length
})

describe('image request identity for candidate reuse', () => {
  it.each([false, true])(
    'carries hashes independently of original retention (%s)',
    async (keep) => {
      const full: ResizeRequestPayload[] = []
      const crops: ResizeManyRequestPayload[] = []
      await shrinkImages(
        frameA() as unknown as SceneNode,
        SETTINGS,
        (payload) => {
          full.push(payload)
          send(payload)
        },
        () => undefined,
        () => false,
        keep ? () => undefined : undefined,
        (payload) => {
          crops.push(payload)
          sendMany(payload)
        }
      )
      expect(full).toHaveLength(1)
      expect(full[0]).toMatchObject({ imageHash: 'photo', keepOriginal: keep })
      expect(crops).toHaveLength(1)
      expect(crops[0].imageHash).toBe('photo')
    }
  )
})

describe('shrinkImages: crops to the visible window', () => {
  it('a FILL stretched only in width still uses the framing of its local box', () => {
    const node = rect('scaled', 100, 100, fill())
    node.absoluteTransform = [
      [2, 0, 0],
      [0, 1, 0]
    ]
    const [usage] = imageUsagesOf(node as unknown as SceneNode)
    expect([usage.width, usage.height]).toEqual([200, 100])
    expect((windowOf(usage, { width: 1000, height: 1000 }) as PaintWindow).bbox).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1
    })
  })

  it.each(['create', 'read'] as const)(
    'keeps the reduced copy and its statistics when piece %s throws, counted as recovery',
    async (kind) => {
      failure = kind
      const root = frame(false)
      const stats = await run(root)
      expect(root.children.map((node) => node.fills[0].imageHash)).toEqual(Array(4).fill('new-1'))
      expect(fillOf(root, 'A').imageTransform).toEqual(T_A)
      expect(counts(stats)).toMatchObject({
        processed: 1,
        cropped: 0,
        recovered: 1,
        bytesAfter: 500_000
      })
      expect(stats.warnings).toHaveLength(0)
    }
  )

  it('W₀ when the pieces save almost nothing', async () => {
    manyBytes = [30_000, 110_000, 7_000, 333_000]
    const root = frame(false)
    const stats = await run(root)
    expect(created).toEqual(['new-1'])
    expect(fillOf(root, 'A')).toMatchObject({ imageHash: 'new-1', imageTransform: T_A })
    expect(counts(stats)).toMatchObject({ cropped: 0, recovered: 0, bytesAfter: 500_000 })
  })

  it('pieces when density rises a lot, even for a small saving', async () => {
    const root = frameA()
    manyBytes = [490_000]
    const stats = await run(root)
    expect(fillOf(root, 'A')).toMatchObject({ scaleMode: 'CROP', imageHash: 'new-2' })
    expect(counts(stats)).toMatchObject({ cropped: 1, bytesAfter: 490_000 })
  })

  it('places each piece as CROP + T′ when together they are smaller than W₀', async () => {
    const root = frame(false)
    const stats = await run(root)

    expect(sent).toBe(1)
    expect(sentMany).toBe(1)
    expect(created).toEqual(['new-1', 'new-2', 'new-3', 'new-4', 'new-5'])
    expect(counts(stats)).toMatchObject({
      processed: 1,
      cropped: 1,
      bytesBefore: 3_000_000,
      bytesAfter: 307_000
    })

    const a = fillOf(root, 'A')
    expect(a.scaleMode).toBe('CROP')
    expect(a.imageHash).toBe('new-2')
    const window = cropWindow(T_A as never) as PaintWindow
    expect(a.imageTransform).toEqual(
      pieceTransform(window, SOURCE, enclosingRect(window.bbox, SOURCE)).map((row) => [...row])
    )
    const c = fillOf(root, 'C')
    expect(c.scaleMode).toBe('CROP')
    expect(c.imageHash).toBe('new-5')
    const band = fillWindow({ width: 300, height: 100 }, SOURCE) as PaintWindow
    expect(c.imageTransform).toEqual(
      pieceTransform(band, SOURCE, enclosingRect(band.bbox, SOURCE)).map((row) => [...row])
    )
    expect((c as { opacity: number }).opacity).toBe(1)
  })

  it('the same uses in the next frame get the same pieces without the UI or createImage', async () => {
    const first = frame(false)
    const second = frame(false)
    await run(first)
    const stats = await run(second)
    expect(sent).toBe(1)
    expect(sentMany).toBe(1)
    expect(created).toHaveLength(5)
    expect(fillOf(second, 'A').imageHash).toBe('new-2')
    expect(counts(stats)).toMatchObject({ processed: 1, cropped: 1, bytesAfter: 307_000 })
  })

  it('W₀ when the pieces are not smaller, and no pieces are made', async () => {
    manyBytes = [200_000, 200_000, 50_000, 160_000] // 610,000 ≥ 500,000
    const root = frame(false)
    const stats = await run(root)
    expect(sentMany).toBe(1)
    expect(created).toEqual(['new-1'])
    expect(fillOf(root, 'A')).toMatchObject({
      scaleMode: 'CROP',
      imageHash: 'new-1',
      imageTransform: T_A
    })
    expect(fillOf(root, 'C')).toMatchObject({ scaleMode: 'FILL', imageHash: 'new-1' })
    expect(counts(stats)).toMatchObject({ processed: 1, cropped: 0, bytesAfter: 500_000 })
  })

  it('does not ask for pieces when a use shows the whole image', async () => {
    const root = frame(true)
    const stats = await run(root)
    expect(sentMany).toBe(0)
    expect(created).toEqual(['new-1'])
    expect(fillOf(root, 'E')).toMatchObject({ scaleMode: 'FILL', imageHash: 'new-1' })
    expect(counts(stats)).toMatchObject({ processed: 1, cropped: 0 })
  })

  it('falls back to W₀ when encoding a piece fails, counted as recovery', async () => {
    manyOk = false
    const root = frame(false)
    const stats = await run(root)
    expect(created).toEqual(['new-1'])
    expect(fillOf(root, 'B')).toMatchObject({ scaleMode: 'CROP', imageHash: 'new-1' })
    expect(counts(stats)).toMatchObject({
      processed: 1,
      cropped: 0,
      recovered: 1,
      bytesAfter: 500_000,
      warnings: []
    })
  })

  it('unchanged without sendMany (old callers)', async () => {
    const root = frame(false)
    const stats = await shrinkImages(
      root as unknown as SceneNode,
      SETTINGS,
      send,
      () => undefined,
      () => false
    )
    expect(created).toEqual(['new-1'])
    expect(counts(stats)).toMatchObject({ processed: 1, cropped: 0 })
  })
})

describe('turning cropping off', () => {
  it('W₀ without asking for pieces when cropToVisible is off', async () => {
    const root = frame(false)
    const stats = await shrinkImages(
      root as unknown as SceneNode,
      { ...SETTINGS, cropToVisible: false },
      send,
      () => undefined,
      () => false,
      undefined,
      sendMany
    )
    expect(sentMany).toBe(0)
    expect(created).toEqual(['new-1'])
    expect(fillOf(root, 'A')).toMatchObject({ scaleMode: 'CROP', imageHash: 'new-1' })
    expect(counts(stats)).toMatchObject({ processed: 1, cropped: 0 })
  })

  it('on by default when an old save lacks the setting', async () => {
    const { snapSettings } = await import('../src/lib/settingsOptions')
    expect(snapSettings({}).cropToVisible).toBe(true)
    expect(snapSettings({ cropToVisible: false }).cropToVisible).toBe(false)
  })
})
