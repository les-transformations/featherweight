import { describe, expect, it } from 'vitest'

import { EMPTY_CLIP } from '../src/lib/clipRect'
import { clipFor, collectImageUsages } from '../src/main/images'

const IDENTITY = [
  [1, 0, 0],
  [0, 1, 0]
]

function rect(x: number, y: number, width: number, height: number) {
  return { x, y, width, height }
}

function image(x: number, y: number, width: number, height: number): SceneNode {
  return {
    id: `img-${x}-${y}`,
    type: 'RECTANGLE',
    name: 'photo',
    visible: true,
    width,
    height,
    absoluteTransform: IDENTITY,
    absoluteBoundingBox: rect(x, y, width, height),
    fills: [{ type: 'IMAGE', visible: true, imageHash: 'h', scaleMode: 'FILL' }]
  } as unknown as SceneNode
}

function frame(
  x: number,
  y: number,
  width: number,
  height: number,
  clipsContent: boolean,
  children: SceneNode[]
): SceneNode {
  return {
    id: `frame-${x}-${y}`,
    type: 'FRAME',
    name: 'frame',
    visible: true,
    clipsContent,
    width,
    height,
    absoluteTransform: IDENTITY,
    absoluteBoundingBox: rect(x, y, width, height),
    fills: [],
    children
  } as unknown as SceneNode
}

const page = rect(0, 0, 400, 400)

describe('clipFor', () => {
  it("a clip frame that misses its parent's clip is an empty clip, not null", () => {
    expect(clipFor(frame(1000, 0, 200, 200, true, []), page)).toBe(EMPTY_CLIP)
  })

  it('a clip frame under an empty clip is empty too', () => {
    expect(clipFor(frame(1000, 0, 50, 50, true, []), EMPTY_CLIP)).toBe(EMPTY_CLIP)
  })

  it("a frame with clipsContent off passes the parent's clip on", () => {
    expect(clipFor(frame(1000, 0, 200, 200, false, []), page)).toBe(page)
    expect(clipFor(frame(1000, 0, 200, 200, false, []), EMPTY_CLIP)).toBe(EMPTY_CLIP)
  })

  it('narrows to the overlap', () => {
    expect(clipFor(frame(300, 300, 200, 200, true, []), page)).toEqual(rect(300, 300, 100, 100))
  })
})

describe('visible in collectImageUsages', () => {
  it('0 for an image in a clip frame fully outside its parent', () => {
    const root = frame(0, 0, 400, 400, true, [
      frame(1000, 0, 200, 200, true, [image(1000, 0, 100, 100)])
    ])
    expect(collectImageUsages(root).map((usage) => usage.visible)).toEqual([0])
  })

  it('still 0 with more clip frames below', () => {
    const root = frame(0, 0, 400, 400, true, [
      frame(1000, 0, 200, 200, true, [frame(1000, 0, 100, 100, true, [image(1000, 0, 50, 50)])])
    ])
    expect(collectImageUsages(root).map((usage) => usage.visible)).toEqual([0])
  })

  it('an image in a half-covered clip frame counts the covered part', () => {
    const root = frame(0, 0, 400, 400, true, [
      frame(300, 300, 200, 200, true, [image(300, 300, 200, 100)])
    ])
    expect(collectImageUsages(root).map((usage) => usage.visible)).toEqual([0.5])
  })
})
