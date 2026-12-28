import { describe, expect, it } from 'vitest'

import { freezeLayout } from '../src/main/text'

type Fake = {
  type: string
  parent: Fake | null
  layoutMode?: string
  layoutSizingHorizontal?: string
  layoutSizingVertical?: string
}

const page: Fake = { type: 'PAGE', parent: null }
const autoFrame = (parent: Fake): Fake => ({
  type: 'FRAME',
  parent,
  layoutMode: 'VERTICAL',
  layoutSizingHorizontal: 'FIXED',
  layoutSizingVertical: 'HUG'
})

describe('freezeLayout', () => {
  it('freezes the parent when it is an auto layout', () => {
    const frame = autoFrame(page)
    freezeLayout(frame as unknown as BaseNode)
    expect(frame.layoutMode).toBe('NONE')
    expect(frame.layoutSizingVertical).toBe('FIXED')
  })

  it('text in a group: freezes the auto layout above the group', () => {
    const section = autoFrame(page)
    const group: Fake = { type: 'GROUP', parent: section }
    freezeLayout(group as unknown as BaseNode)
    expect(section.layoutMode).toBe('NONE')
  })

  it('stops at a frame without auto layout', () => {
    const outer = autoFrame(page)
    const plain: Fake = { type: 'FRAME', parent: outer, layoutMode: 'NONE' }
    const group: Fake = { type: 'GROUP', parent: plain }
    freezeLayout(group as unknown as BaseNode)
    expect(outer.layoutMode).toBe('VERTICAL')
  })

  it('freezes a frame stretched by FILL as well', () => {
    const row = autoFrame(page)
    const cell: Fake = {
      ...autoFrame(row),
      layoutSizingHorizontal: 'FILL',
      layoutSizingVertical: 'FILL'
    }
    freezeLayout(cell as unknown as BaseNode)
    expect(cell.layoutMode).toBe('NONE')
    expect(cell.layoutSizingHorizontal).toBe('FIXED')
    expect(cell.layoutSizingVertical).toBe('FIXED')
  })

  it('does nothing when it reaches the page', () => {
    const group: Fake = { type: 'GROUP', parent: page }
    expect(() => freezeLayout(group as unknown as BaseNode)).not.toThrow()
  })
})
