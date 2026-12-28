import { beforeEach, describe, expect, it, vi } from 'vitest'

import { restoreDetachedText } from '../src/main/text'

type Axes = [[number, number], [number, number]]
type Point = { x: number; y: number }
type Size = { width: number; height: number }
type Box = Point & Size

type Fake = {
  type: string
  visible: boolean
  parent: Fake | null
  children?: Fake[]
  layoutMode?: string
  absoluteBoundingBox?: Box
}

type FakeText = Fake & {
  x: number
  y: number
  width: number
  height: number
  textAutoResize: string
  absoluteBoundingBox: Box
}

const turned = (degrees: number): Axes => {
  const angle = (degrees * Math.PI) / 180
  return [
    [Math.cos(angle), Math.sin(angle)],
    [-Math.sin(angle), Math.cos(angle)]
  ]
}
const STRAIGHT = turned(0)
const FLIPPED: Axes = [
  [-1, 0],
  [0, 1]
]

function scene(
  rootAt: Point,
  axes: Axes,
  at: Point,
  size: Size,
  auto: string,
  natural: Size = size
): { root: Fake; text: FakeText } {
  const root: Fake = {
    type: 'FRAME',
    visible: true,
    parent: null,
    layoutMode: 'NONE',
    absoluteBoundingBox: { ...rootAt, width: 640, height: 420 }
  }
  const holder: Fake = { type: 'FRAME', visible: true, parent: root, layoutMode: 'NONE' }
  const origin = { x: rootAt.x + 200, y: rootAt.y + 150 }
  const [[a, c], [b, d]] = axes
  const place = (x: number, y: number): Point => ({
    x: origin.x + a * x + c * y,
    y: origin.y + b * x + d * y
  })

  let mode = auto
  const text = {
    type: 'TEXT',
    visible: true,
    parent: holder,
    characters: '\ub77c\ubca8 \ud14d\uc2a4\ud2b8',
    x: at.x,
    y: at.y,
    width: size.width,
    height: size.height,
    get textAutoResize() {
      return mode
    },
    set textAutoResize(value: string) {
      mode = value
      if (value === 'WIDTH_AND_HEIGHT') {
        text.width = natural.width
        text.height = natural.height
      }
    },
    resize(width: number, height: number) {
      text.width = width
      text.height = height
    },
    getRangeAllFontNames: () => [{ family: 'Inter', style: 'Regular' }],
    get relativeTransform() {
      return [
        [1, 0, text.x],
        [0, 1, text.y]
      ]
    },
    get absoluteTransform() {
      const corner = place(text.x, text.y)
      return [
        [a, c, corner.x],
        [b, d, corner.y]
      ]
    },
    get absoluteBoundingBox(): Box {
      const corners = [
        place(text.x, text.y),
        place(text.x + text.width, text.y),
        place(text.x, text.y + text.height),
        place(text.x + text.width, text.y + text.height)
      ]
      const xs = corners.map((corner) => corner.x)
      const ys = corners.map((corner) => corner.y)
      const left = Math.min(...xs)
      const top = Math.min(...ys)
      return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
    }
  }
  holder.children = [text]
  root.children = [holder]
  return { root, text }
}

function placeIn(root: Fake, text: FakeText): Box {
  const box = text.absoluteBoundingBox
  const base = root.absoluteBoundingBox as Box
  return { x: box.x - base.x, y: box.y - base.y, width: box.width, height: box.height }
}

function expectSamePlace(have: Box, want: Box): void {
  expect(have.x).toBeCloseTo(want.x, 6)
  expect(have.y).toBeCloseTo(want.y, 6)
  expect(have.width).toBeCloseTo(want.width, 6)
  expect(have.height).toBeCloseTo(want.height, 6)
}

const restore = (clone: Fake, original: Fake): Promise<void> =>
  restoreDetachedText(clone as unknown as SceneNode, original as unknown as SceneNode)

const HOME = { x: 0, y: 0 }
const PARKED = { x: 100_000, y: 0 }
const LABEL = { width: 60, height: 12 }
const STRETCHED = { width: 60, height: 18 }

let loadFontAsync = vi.fn(async () => {})

beforeEach(() => {
  loadFontAsync = vi.fn(async () => {})
  Object.assign(globalThis, { figma: { loadFontAsync } })
})

function detached(axes: Axes): { original: Fake; source: FakeText; clone: Fake; text: FakeText } {
  const before = scene(HOME, axes, { x: 30, y: 43 }, LABEL, 'WIDTH_AND_HEIGHT')
  const after = scene(PARKED, axes, { x: 28, y: 40 }, STRETCHED, 'NONE', LABEL)
  return { original: before.root, source: before.text, clone: after.root, text: after.text }
}

describe('restoreDetachedText', () => {
  it('restores the size mode and position lost by detaching', async () => {
    const { original, source, clone, text } = detached(STRAIGHT)
    await restore(clone, original)
    expect(text.textAutoResize).toBe('WIDTH_AND_HEIGHT')
    expectSamePlace(placeIn(clone, text), placeIn(original, source))
  })

  it('in place under a parent rotated 90°', async () => {
    const { original, source, clone, text } = detached(turned(90))
    await restore(clone, original)
    expectSamePlace(placeIn(clone, text), placeIn(original, source))
  })

  it('in place under a parent rotated 20°', async () => {
    const { original, source, clone, text } = detached(turned(20))
    await restore(clone, original)
    expectSamePlace(placeIn(clone, text), placeIn(original, source))
  })

  it('in place under a mirrored parent', async () => {
    const { original, source, clone, text } = detached(FLIPPED)
    await restore(clone, original)
    expectSamePlace(placeIn(clone, text), placeIn(original, source))
  })

  it('ignores rounding at far coordinates: 0.02pt at x=400,000', async () => {
    const before = scene(HOME, STRAIGHT, { x: 30, y: 40 }, LABEL, 'NONE')
    const after = scene({ x: 400_000, y: 0 }, STRAIGHT, { x: 30.02, y: 40 }, LABEL, 'NONE')
    await restore(after.root, before.root)
    expect(loadFontAsync).not.toHaveBeenCalled()
    expect(after.text.x).toBe(30.02)
  })

  it('restores text that really moved, even far away', async () => {
    const before = scene(HOME, STRAIGHT, { x: 30, y: 43 }, LABEL, 'WIDTH_AND_HEIGHT')
    const after = scene({ x: 400_000, y: 0 }, STRAIGHT, { x: 30, y: 40 }, STRETCHED, 'NONE', LABEL)
    await restore(after.root, before.root)
    expectSamePlace(placeIn(after.root, after.text), placeIn(before.root, before.text))
  })

  it('leaves text alone when its font cannot load', async () => {
    loadFontAsync.mockRejectedValue(new Error('font missing'))
    const { original, clone, text } = detached(STRAIGHT)
    await restore(clone, original)
    expect(text.textAutoResize).toBe('NONE')
    expect(text.y).toBe(40)
  })

  it('does nothing when the text count differs from the original', async () => {
    const { original, clone, text } = detached(STRAIGHT)
    original.children = []
    await restore(clone, original)
    expect(loadFontAsync).not.toHaveBeenCalled()
    expect(text.y).toBe(40)
  })
})
