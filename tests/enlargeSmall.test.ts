import { beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_SETTINGS, ResizeRequestPayload } from '../src/lib/types'
import { settleResponse } from '../src/main/bridge'
import { forgetReplacements, shrinkImages } from '../src/main/images'

type Paint = Record<string, unknown>

const SIZES: Record<string, { width: number; height: number }> = {
  qr: { width: 33, height: 33 },
  smiley: { width: 16, height: 16 },
  icon: { width: 100, height: 100 }
}

const paint = (imageHash: string, more: Paint = {}): Paint => ({
  type: 'IMAGE',
  visible: true,
  imageHash,
  scaleMode: 'FILL',
  ...more
})

function box(size: number, fills: Paint[]): Paint {
  const absoluteTransform = [
    [1, 0, 0],
    [0, 1, 0]
  ]
  return {
    id: 'box',
    name: 'box',
    visible: true,
    width: size,
    height: size,
    absoluteTransform,
    fills
  }
}

let sent: ResizeRequestPayload[] = []

async function run(node: Paint, ok = true): Promise<void> {
  await shrinkImages(
    node as unknown as SceneNode,
    DEFAULT_SETTINGS,
    (request) => {
      sent.push(request)
      const { reqId, enlarge } = request
      const done = { ok, bytes: new Uint8Array([enlarge ?? 0]), mime: 'image/png', changed: true }
      queueMicrotask(() => settleResponse(reqId, { reqId, ...done }))
    },
    () => undefined,
    () => false
  )
}

beforeEach(() => {
  sent = []
  forgetReplacements()
  const image = (hash: string) => ({
    hash,
    getSizeAsync: async () => SIZES[hash],
    getBytesAsync: async () => new Uint8Array([1])
  })
  Object.assign(globalThis, {
    figma: {
      mixed: Symbol('mixed'),
      getImageByHash: image,
      createImage: (bytes: Uint8Array) => image(`x${bytes[0]}`),
      clientStorage: { getAsync: async () => undefined, setAsync: async () => undefined }
    }
  })
})

describe('shrinkImages: small pictures shown large', () => {
  it('swaps in a copy with every pixel drawn as a square', async () => {
    const node = box(112, [paint('qr')])
    await run(node)
    expect(sent.map((request) => request.enlarge)).toEqual([16])
    expect(node.fills).toEqual([paint('x16')])
  })

  it('keeps tiles the same size on the page', async () => {
    const node = box(200, [paint('smiley', { scaleMode: 'TILE', scalingFactor: 1 })])
    await run(node)
    expect(node.fills).toEqual([paint('x16', { scaleMode: 'TILE', scalingFactor: 1 / 16 })])
  })

  it('leaves a picture alone that has pixels to spare, or that could not be redrawn', async () => {
    const spare = box(40, [paint('icon')])
    await run(spare)
    expect(sent).toEqual([])
    expect(spare.fills).toEqual([paint('icon')])

    const failed = box(112, [paint('qr')])
    await run(failed, false)
    expect(failed.fills).toEqual([paint('qr')])
  })
})
