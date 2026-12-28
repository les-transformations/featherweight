import { describe, expect, it } from 'vitest'

import { packFont, unpackFont } from '../src/ui/fontPack'

function fakeFont(size: number): Uint8Array {
  const out = new Uint8Array(size)
  for (let i = 0; i < size; i += 1) out[i] = (i * 7 + (i >> 5)) & 0xff
  return out
}

describe('fontPack', () => {
  it('round-trips to the same bytes, with a marker and a much smaller size', async () => {
    const raw = fakeFont(200_000)
    const packed = await packFont(raw)
    expect(Array.from(packed.subarray(0, 4))).toEqual([0x53, 0x46, 0x5a, 0x31])
    expect(packed.length).toBeLessThan(raw.length * 0.5)
    expect(await unpackFont(packed)).toEqual(raw)
  })

  it('returns old saves without the marker unchanged', async () => {
    const raw = new Uint8Array([0, 1, 0, 0, 5, 6, 7])
    expect(await unpackFont(raw)).toBe(raw)
  })

  it('does not compress twice', async () => {
    const packed = await packFont(fakeFont(1000))
    expect(await packFont(packed)).toBe(packed)
  })
})
