import { describe, expect, it } from 'vitest'

import { kernAdjustments } from '../src/lib/kerning'

describe('kernAdjustments', () => {
  it('positive when the real advance is narrower, nothing after the last glyph', () => {
    expect(kernAdjustments([700, 650], [640, 650], 1000)).toEqual([60])
  })

  it('converts font units to 1/1000 of text space (upm 2048)', () => {
    expect(kernAdjustments([1024, 1024, 1024], [922, 1024, 1024], 2048)).toEqual([50, 0])
  })

  it('empty for a single glyph', () => {
    expect(kernAdjustments([500], [500], 1000)).toEqual([])
  })
})
