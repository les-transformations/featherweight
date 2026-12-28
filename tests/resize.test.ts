import { describe, expect, it } from 'vitest'

import { hasAlphaPixels } from '../src/ui/resize'

function opaque(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4).fill(255)
}

function setAlpha(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  alpha: number
): void {
  data[(y * width + x) * 4 + 3] = alpha
}

describe('hasAlphaPixels', () => {
  it('false when everything is opaque', () => {
    expect(hasAlphaPixels(opaque(32, 32))).toBe(false)
  })

  it('finds one transparent pixel between 16px samples: 32×32 with only (1,1) clear', () => {
    const data = opaque(32, 32)
    setAlpha(data, 32, 1, 1, 0)
    expect(hasAlphaPixels(data)).toBe(true)
  })

  it('semi-transparent (254) counts as alpha', () => {
    const data = opaque(40, 24)
    setAlpha(data, 40, 39, 23, 254)
    expect(hasAlphaPixels(data)).toBe(true)
  })

  it('no alpha in empty data', () => {
    expect(hasAlphaPixels(new Uint8ClampedArray(0))).toBe(false)
  })
})
