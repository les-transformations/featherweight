import { describe, expect, it } from 'vitest'

import { textInReadingOrder } from '../src/main/text'

type Fake = { type: string; name: string }
const text = (name: string, x: number, y: number, width = 50, height = 14, visible = true): Fake =>
  ({ type: 'TEXT', name, visible, absoluteBoundingBox: { x, y, width, height } }) as Fake
const frame = (layoutMode: string, ...children: Fake[]): Fake =>
  ({ type: 'FRAME', name: 'frame', visible: true, layoutMode, children }) as Fake
const order = (root: Fake): string[] =>
  textInReadingOrder(root as unknown as SceneNode).map((node) => node.name)

describe('reading order of the text layers on a page', () => {
  it('top to bottom, although Figma lists the front layer last', () => {
    const page = frame(
      'NONE',
      text('page 4', 540, 820),
      text('body', 40, 160),
      text('title', 40, 80)
    )
    expect(order(page)).toEqual(['title', 'body', 'page 4'])
  })

  it('finishes one column before the next', () => {
    const left = frame('VERTICAL', text('left 1', 20, 100), text('left 2', 20, 130))
    const right = frame('VERTICAL', text('right 1', 200, 100), text('right 2', 200, 130))
    expect(order(frame('HORIZONTAL', right, left))).toEqual([
      'left 1',
      'left 2',
      'right 1',
      'right 2'
    ])
  })

  it('reads rows across, also when they are slightly uneven', () => {
    const page = frame('NONE', text('04', 500, 98), text('About', 40, 100), text('Next', 40, 140))
    expect(order(page)).toEqual(['About', '04', 'Next'])
  })

  it('places a frame by the text in it, not by its own edges', () => {
    const everything = frame('NONE', text('body', 40, 200))
    expect(order(frame('NONE', everything, text('header', 40, 20)))).toEqual(['header', 'body'])
  })

  it('leaves out hidden text', () => {
    expect(order(frame('NONE', text('gone', 0, 0, 50, 14, false), text('here', 0, 20)))).toEqual([
      'here'
    ])
  })
})
