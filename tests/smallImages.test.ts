import { describe, expect, it } from 'vitest'

import { enlargeFactor, showsPixels } from '../src/lib/smallImages'

const at = (width: number, height = width) => ({ width, height })

describe('enlargeFactor', () => {
  it('only small pictures, in whole squares of a JPEG', () => {
    expect(enlargeFactor(at(16))).toBe(16)
    expect(enlargeFactor(at(33))).toBe(16)
    expect(enlargeFactor(at(40, 57))).toBe(16)
    expect(enlargeFactor(at(100))).toBe(8)
    expect(enlargeFactor(at(129))).toBe(1)
    expect(enlargeFactor(at(0))).toBe(1)
  })
})

describe('showsPixels', () => {
  it('a QR code of 33 pixels shown at 112 does, a sharp logo shown small does not', () => {
    expect(showsPixels({ ...at(112), scaleMode: 'FILL' }, at(33))).toBe(true)
    expect(showsPixels({ ...at(40), scaleMode: 'FILL' }, at(120))).toBe(false)
  })

  it('follows how the picture fills its box', () => {
    expect(showsPixels({ ...at(161, 30), scaleMode: 'FILL' }, at(40, 57))).toBe(true)
    expect(showsPixels({ ...at(161, 30), scaleMode: 'FIT' }, at(40, 57))).toBe(false)
    const crop = { x: 0.25, y: 0.25 }
    expect(showsPixels({ ...at(40), scaleMode: 'CROP', crop }, at(100))).toBe(true)
  })

  it('tiles by the size of one tile, not of the box', () => {
    expect(showsPixels({ ...at(500), scaleMode: 'TILE', tileScale: 1 }, at(16))).toBe(true)
    expect(showsPixels({ ...at(500), scaleMode: 'TILE', tileScale: 0.5 }, at(16))).toBe(false)
  })
})
