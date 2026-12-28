import { describe, expect, it } from 'vitest'

import { CROP_RULES } from '../src/lib/imageCrop'
import { Encoded, EncodedLookup, probeItemsFrom, tallyProbe } from '../src/lib/imageProbe'
import { applyProfile, PROFILE_LADDER } from '../src/lib/fitToSize'
import { KEEP_BYTES_FLOOR } from '../src/lib/imageTarget'
import { DEFAULT_SETTINGS } from '../src/lib/types'
import { CropRect, ImageProbeItem, ImageUsage } from '../src/lib/types'

const SETTINGS = { multiplier: 1.5 as const, maxEdge: 1920 as const, minEdge: 640 as const }
const source = { width: 3000, height: 4000 }
const sizes = { photo: source }
const seen = new Map([['photo', { longEdge: 4000, bytes: 3_000_000 }]])

const crop = (
  nodeId: string,
  box: number,
  fx: number,
  fy: number,
  tx: number,
  ty: number
): ImageUsage => ({
  nodeId,
  imageHash: 'photo',
  name: nodeId,
  width: box,
  height: box,
  scaleMode: 'CROP',
  visible: 1,
  fillIndex: 0,
  crop: { x: fx, y: fy },
  cropTransform: [
    [fx, 0, tx],
    [0, fy, ty]
  ]
})
const whole = (nodeId: string): ImageUsage => ({
  nodeId,
  imageHash: 'photo',
  name: nodeId,
  width: 150,
  height: 200,
  scaleMode: 'FILL',
  visible: 1,
  fillIndex: 0,
  paintRotation: 0,
  localSize: { width: 150, height: 200 }
})
const A = crop('A', 100, 0.1, 0.075, 0.45, 0.4625)

describe('probeItemsFrom: one per page, with its crop plan', () => {
  it('a page with only cropped uses gets a crop plan, one that shows the whole image gets W₀ only', () => {
    const [cropped] = probeItemsFrom([A], SETTINGS, sizes, seen)
    expect(cropped).toMatchObject({
      imageHash: 'photo',
      targetLongEdge: 1920,
      skip: false,
      originalBytes: 3_000_000
    })
    expect(cropped.pieces).toHaveLength(1)
    expect(cropped.densityGain).toBeGreaterThan(1)
    const [plain] = probeItemsFrom([A, whole('E')], SETTINGS, sizes, seen)
    expect(plain.pieces).toBeUndefined()
  })

  it('leaves out images the base pass did not see', () => {
    expect(probeItemsFrom([A], SETTINGS, sizes, new Map())).toEqual([])
  })
})

const rect: CropRect = { x0: 1349, y0: 1849, w: 302, h: 302 }
const item = (extra: Partial<ImageProbeItem> = {}): ImageProbeItem => ({
  imageHash: 'photo',
  targetLongEdge: 1920,
  skip: false,
  originalBytes: 3_000_000,
  ...extra
})
const lookup = (
  wholeBytes: Encoded | null,
  pieceBytes: Array<Encoded | null>,
  sizedOriginal: number | null = null
): EncodedLookup => {
  let at = 0
  return {
    whole: () => wholeBytes,
    piece: () => pieceBytes[at++] ?? null,
    original: () => sizedOriginal
  }
}

describe('tallyProbe: adds up by the same rules as the export', () => {
  it('counts pieces when small enough, otherwise W₀', () => {
    const w: Encoded = { bytes: 500_000, mime: 'image/jpeg' }
    const small = tallyProbe(
      [item({ pieces: [{ targetLongEdge: 640, crop: rect }], densityGain: 1 })],
      lookup(w, [{ bytes: 300_000, mime: 'image/jpeg' }])
    )
    expect(small).toEqual({
      totalBytes: 300_000,
      failed: 0,
      cropped: 1,
      recovered: 0
    })
    const tooClose = tallyProbe(
      [item({ pieces: [{ targetLongEdge: 640, crop: rect }], densityGain: 1 })],
      lookup(w, [
        { bytes: 500_000 * (1 - CROP_RULES.minSavingSameDensity) + 1, mime: 'image/jpeg' }
      ])
    )
    expect(tooClose).toMatchObject({ totalBytes: 500_000, cropped: 0 })
  })

  it('W₀ when any piece was not measured, marked as recovered', () => {
    const w: Encoded = { bytes: 500_000, mime: 'image/jpeg' }
    const tally = tallyProbe(
      [
        item({
          pieces: [
            { targetLongEdge: 640, crop: rect },
            { targetLongEdge: 640, crop: rect }
          ],
          densityGain: 1
        })
      ],
      lookup(w, [{ bytes: 1000, mime: 'image/jpeg' }, null])
    )
    expect(tally).toEqual({
      totalBytes: 500_000,
      failed: 0,
      cropped: 0,
      recovered: 1
    })
  })

  it('counts the original for items left alone, not cached or not smaller as W₀', () => {
    const pieces = [{ targetLongEdge: 640, crop: rect }]
    expect(
      tallyProbe(
        [item({ skip: true, pieces })],
        lookup({ bytes: 1, mime: 'image/jpeg' }, [{ bytes: 1, mime: 'image/jpeg' }])
      )
    ).toMatchObject({ totalBytes: 3_000_000, cropped: 0 })
    expect(
      tallyProbe(
        [item({ originalBytes: KEEP_BYTES_FLOOR, pieces })],
        lookup({ bytes: 1, mime: 'image/jpeg' }, [])
      )
    ).toMatchObject({ totalBytes: KEEP_BYTES_FLOOR })
    expect(tallyProbe([item({ pieces })], lookup(null, []))).toMatchObject({
      totalBytes: 3_000_000,
      failed: 1
    })
    expect(
      tallyProbe([item({ pieces })], lookup({ bytes: 3_000_000, mime: 'image/jpeg' }, []))
    ).toMatchObject({ totalBytes: 3_000_000, cropped: 0 })
  })

  it('an original left in place counts at its size in the PDF, or its file size when unmeasured', () => {
    expect(tallyProbe([item({ skip: true })], lookup(null, [], 1_100_000))).toMatchObject({
      totalBytes: 1_100_000,
      failed: 0
    })
    expect(tallyProbe([item({ skip: true })], lookup(null, [], null))).toMatchObject({
      totalBytes: 3_000_000,
      failed: 0
    })
    expect(
      tallyProbe([item({ skip: true, originalBytes: KEEP_BYTES_FLOOR })], lookup(null, [], 1))
    ).toMatchObject({ totalBytes: KEEP_BYTES_FLOOR })
    const notSmaller: Encoded = { bytes: 3_000_000, mime: 'image/jpeg', sized: 2_000_000 }
    expect(tallyProbe([item()], lookup(notSmaller, [], 1_100_000))).toMatchObject({
      totalBytes: 1_100_000
    })
    expect(tallyProbe([item()], lookup(notSmaller, [], null))).toMatchObject({
      totalBytes: 3_000_000
    })
  })

  it("decides by our bytes and adds up Figma's re-encoded sizes", () => {
    const whole: Encoded = { bytes: 2_900_000, mime: 'image/jpeg', sized: 1_500_000 }
    expect(tallyProbe([item()], lookup(whole, [], 1_100_000))).toMatchObject({
      totalBytes: 1_500_000
    })
    const w: Encoded = { bytes: 500_000, mime: 'image/jpeg', sized: 480_000 }
    const piece: Encoded = { bytes: 300_000, mime: 'image/jpeg', sized: 250_000 }
    expect(
      tallyProbe(
        [item({ pieces: [{ targetLongEdge: 640, crop: rect }], densityGain: 1 })],
        lookup(w, [piece])
      )
    ).toMatchObject({ totalBytes: 250_000, cropped: 1 })
    expect(tallyProbe([item()], lookup({ bytes: 700_000, mime: 'image/png' }, []))).toMatchObject({
      totalBytes: 700_000
    })
  })

  it('per page when one original is used differently: one in pieces, one W₀', () => {
    const w: Encoded = { bytes: 500_000, mime: 'image/jpeg' }
    const tally = tallyProbe(
      [item({ pieces: [{ targetLongEdge: 640, crop: rect }], densityGain: 1 }), item()],
      lookup(w, [{ bytes: 200_000, mime: 'image/jpeg' }])
    )
    expect(tally).toEqual({
      totalBytes: 700_000,
      failed: 0,
      cropped: 1,
      recovered: 0
    })
  })

  it('a piece kept as PNG is not part of the JPEG share', () => {
    const w: Encoded = { bytes: 500_000, mime: 'image/png' }
    const tally = tallyProbe(
      [item({ pieces: [{ targetLongEdge: 640, crop: rect }], densityGain: 1 })],
      lookup(w, [{ bytes: 100_000, mime: 'image/png' }])
    )
    expect(tally).toMatchObject({ totalBytes: 100_000, cropped: 1 })
  })
})

describe('a sharper profile fits once cropping is part of the prediction', () => {
  it('counting W₀ stays at the base, counting pieces brings the rung above within target', async () => {
    const { chooseProfile, PROFILE_LADDER, BASELINE_INDEX } = await import('../src/lib/fitToSize')
    const fixed = 1_000_000
    const target = 1_700_000
    const sharper = PROFILE_LADDER[BASELINE_INDEX - 1]
    const baseline = PROFILE_LADDER[BASELINE_INDEX]
    const pieces = [{ targetLongEdge: 640, crop: rect }]
    const w: Encoded = { bytes: 900_000, mime: 'image/jpeg' }
    const withCrops = tallyProbe(
      [item({ pieces, densityGain: 1 })],
      lookup(w, [{ bytes: 300_000, mime: 'image/jpeg' }])
    )
    const wholeOnly = tallyProbe([item()], lookup(w, []))
    const baselineBytes = 600_000

    const chosenWith = chooseProfile(
      [{ profile: sharper, bytes: withCrops.totalBytes }],
      fixed,
      target,
      baselineBytes
    )
    const chosenWithout = chooseProfile(
      [{ profile: sharper, bytes: wholeOnly.totalBytes }],
      fixed,
      target,
      baselineBytes
    )

    expect(chosenWith).toMatchObject({ kind: 'fits', profile: sharper, predicted: fixed + 300_000 })
    expect(chosenWithout).toMatchObject({ kind: 'already-small' })
    expect(baseline).toBeDefined()
  })
})

describe('turning cropping off', () => {
  it('no crop plan in the prediction when cropToVisible is off, like the export', () => {
    const [item] = probeItemsFrom([A], SETTINGS, sizes, seen, false)
    expect(item.pieces).toBeUndefined()
    expect(item.densityGain).toBeUndefined()
  })
})

describe('crop limits differ per rung, so the search must not skip sharper ones', () => {
  it('4096² original with six 25% windows: whole at the base (2048), cropped one rung up (2560)', () => {
    const square = { big: { width: 4096, height: 4096 } }
    const seenBig = new Map([['big', { longEdge: 4096, bytes: 5_000_000 }]])
    const usages: ImageUsage[] = []
    for (const [i, x] of [0.05, 0.37, 0.69].entries()) {
      for (const [j, y] of [0.05, 0.65].entries()) {
        usages.push({ ...crop(`n${i}${j}`, 400, 0.25, 0.25, x, y), imageHash: 'big' })
      }
    }
    const at = (index: number) =>
      probeItemsFrom(usages, applyProfile(DEFAULT_SETTINGS, PROFILE_LADDER[index]), square, seenBig)
    const baseline = at(3)
    const sharper = at(2)
    expect(baseline).toHaveLength(1)
    expect(baseline[0].pieces).toBeUndefined()
    expect(sharper[0].pieces).toHaveLength(6)
  })
})

describe('the same crop plan can be chosen on one rung and not another (saving threshold)', () => {
  const item = (target: number, pieceTarget: number): ImageProbeItem => ({
    imageHash: 'photo',
    targetLongEdge: target,
    skip: false,
    originalBytes: 3_000_000,
    pieces: [{ crop: { x0: 0, y0: 0, w: 1000, h: 1000 }, targetLongEdge: pieceTarget }],
    densityGain: 1.2
  })
  const lookup = (wholeBytes: number, pieceBytes: number): EncodedLookup => ({
    whole: () => ({ bytes: wholeBytes, mime: 'image/jpeg' }),
    piece: () => ({ bytes: pieceBytes, mime: 'image/jpeg' }),
    original: () => null
  })

  it('base: whole 1,000,000 against pieces 970,000 (3%) stays whole; one rung up 1,200,000 against 980,000 (18%) crops', () => {
    expect(tallyProbe([item(2048, 1024)], lookup(1_000_000, 970_000))).toMatchObject({
      totalBytes: 1_000_000,
      cropped: 0
    })
    expect(tallyProbe([item(2560, 1050)], lookup(1_200_000, 980_000))).toMatchObject({
      totalBytes: 980_000,
      cropped: 1
    })
  })
})
