import { describe, expect, it } from 'vitest'

import { imageRoster } from '../src/lib/preflight'
import { DEFAULT_SETTINGS, ImageUsage, Preflight, Settings } from '../src/lib/types'

const SETTINGS: Settings = { ...DEFAULT_SETTINGS, multiplier: 1.5, maxEdge: 1920, minEdge: 640 }

function usage(hash: string, name: string, width: number, height = width): ImageUsage {
  return {
    nodeId: `node-${hash}`,
    imageHash: hash,
    name,
    width,
    height,
    scaleMode: 'FILL',
    visible: 1
  }
}

function sheet(images: ImageUsage[], edges: Record<string, number>): Preflight {
  return {
    frames: [{ id: 'f1', longEdge: 842, images }],
    imageEdges: edges,
    textRejects: []
  }
}

describe('imageRoster', () => {
  it('gives the original and the target: shown size × multiplier', () => {
    const roster = imageRoster(
      sheet([usage('h', '\ud45c\uc9c0 \ubc30\uacbd', 842)], { h: 3024 }),
      SETTINGS
    )
    expect(roster).toHaveLength(1)
    expect(roster[0]).toMatchObject({
      name: '\ud45c\uc9c0 \ubc30\uacbd',
      original: 3024,
      target: 1263,
      kept: false
    })
  })

  it('anything under the baseline passes through: logos and icons', () => {
    const roster = imageRoster(sheet([usage('logo', '\ub85c\uace0', 60)], { logo: 512 }), SETTINGS)
    expect(roster[0]).toMatchObject({ name: '\ub85c\uace0', original: 512, kept: true })
  })

  it('never enlarges an original smaller than its target', () => {
    const roster = imageRoster(
      sheet([usage('h', '\uc791\uc740 \uc0ac\uc9c4', 842)], { h: 900 }),
      SETTINGS
    )
    expect(roster[0]).toMatchObject({ target: 1263, kept: true })
  })

  it('a photo used in several places follows the largest', () => {
    const roster = imageRoster(
      sheet(
        [
          usage('h', '\uc791\uac8c \uc4f4 \uc790\ub9ac', 100),
          usage('h', '\ud06c\uac8c \uc4f4 \uc790\ub9ac', 800)
        ],
        { h: 4000 }
      ),
      SETTINGS
    )
    expect(roster).toHaveLength(1)
    expect(roster[0]).toMatchObject({ name: '\ud06c\uac8c \uc4f4 \uc790\ub9ac', target: 1200 })
  })

  it('the target rises with the multiplier', () => {
    const doc = sheet([usage('h', '\uc0ac\uc9c4', 1200)], { h: 6000 })
    expect(imageRoster(doc, { ...SETTINGS, multiplier: 1 })[0].target).toBe(1200)
    expect(imageRoster(doc, { ...SETTINGS, multiplier: 3, maxEdge: 3840 })[0].target).toBe(3600)
  })

  it('marks when the per-image maximum wins over the multiplier', () => {
    const doc = sheet([usage('h', '\uc0ac\uc9c4', 1600)], { h: 6000 })
    const capped = imageRoster(doc, { ...SETTINGS, maxEdge: 1920 })[0]
    expect(capped).toMatchObject({ target: 1920, capped: true })

    const free = imageRoster(doc, { ...SETTINGS, maxEdge: 3840 })[0]
    expect(free).toMatchObject({ target: 2400, capped: false })
  })

  it('original is null until its size is read, without claiming it is unchanged', () => {
    const roster = imageRoster(sheet([usage('h', '\uc77d\ub294 \uc911', 842)], {}), SETTINGS)
    expect(roster[0]).toMatchObject({ original: null, kept: false })
  })

  it('shrinking ones first, largest first, unchanged ones last', () => {
    const roster = imageRoster(
      sheet(
        [
          usage('a', '\uc791\uc740 \uc0ac\uc9c4', 842),
          usage('b', '\ud070 \uc0ac\uc9c4', 842),
          usage('c', '\ub85c\uace0', 60)
        ],
        {
          a: 2000,
          b: 4000,
          c: 512
        }
      ),
      SETTINGS
    )
    expect(roster.map((row) => row.name)).toEqual([
      '\ud070 \uc0ac\uc9c4',
      '\uc791\uc740 \uc0ac\uc9c4',
      '\ub85c\uace0'
    ])
  })
})

describe('what stays the same when settings change', () => {
  function twoFrames(): Preflight {
    return {
      frames: [
        { id: 'f1', longEdge: 1920, images: [usage('h', '20191111_222551_IMG_3026', 900)] },
        { id: 'f2', longEdge: 1920, images: [usage('h', 'Background', 1600)] }
      ],
      imageEdges: { h: 4096 },
      textRejects: []
    }
  }

  it('the name follows the largest placement, even with a higher maximum', () => {
    const low = imageRoster(twoFrames(), { ...SETTINGS, multiplier: 2, maxEdge: 3840 })
    const high = imageRoster(twoFrames(), { ...SETTINGS, multiplier: 2, maxEdge: 5120 })

    expect(low[0].name).toBe('Background')
    expect(high[0].name).toBe('Background')
    expect(low[0].name).toBe(high[0].name)
  })

  it('the target still follows the largest placement', () => {
    const roster = imageRoster(twoFrames(), { ...SETTINGS, multiplier: 2, maxEdge: 5120 })
    expect(roster[0].target).toBe(3200)
  })

  it('collects the layers of both frames', () => {
    const roster = imageRoster(twoFrames(), SETTINGS)
    expect(roster[0].nodeIds).toEqual(['node-h'])
  })
})

describe("used area and cut area: the list shows the export's own plan", () => {
  const sizes = {
    crop: { width: 3000, height: 4000 },
    band: { width: 3000, height: 4000 },
    whole: { width: 3000, height: 4000 }
  }
  const cropped: ImageUsage = {
    ...usage('crop', 'crop', 100),
    scaleMode: 'CROP',
    fillIndex: 0,
    crop: { x: 0.1, y: 0.075 },
    cropTransform: [
      [0.1, 0, 0.45],
      [0, 0.075, 0.4625]
    ]
  }
  const band: ImageUsage = {
    ...usage('band', 'band', 300, 100),
    fillIndex: 0,
    localSize: { width: 300, height: 100 }
  }
  const whole: ImageUsage = {
    ...usage('whole', 'whole', 150, 200),
    fillIndex: 0,
    localSize: { width: 150, height: 200 }
  }
  const unknown: ImageUsage = {
    ...usage('unknown', 'unknown', 300, 100),
    fillIndex: 0,
    localSize: { width: 300, height: 100 }
  }
  function sheetOf(images: ImageUsage[], settings = SETTINGS) {
    const preflight = {
      frames: [{ id: 'f', longEdge: 842, images }],
      imageEdges: { crop: 4000, band: 4000, whole: 4000, unknown: 4000, photo: 4000 },
      imageSizes: { ...sizes, photo: sizes.crop }
    } as unknown as Preflight
    return Object.fromEntries(imageRoster(preflight, settings).map((row) => [row.imageHash, row]))
  }

  it('partial uses show their area and piece, whole uses have no piece', () => {
    const rows = sheetOf([cropped, band, whole, unknown])
    expect(rows.crop.partial).toBe(true)
    expect(rows.crop.used).toBeCloseTo(0.0075, 6)
    expect(rows.crop.crop).toEqual({
      target: 302,
      cut: 1 - (302 * 302) / 12_000_000,
      width: 302,
      height: 302
    })
    expect(rows.crop.pixels).toBe(12_000_000)
    expect(rows.crop.storedPixels).toBe(302 * 302)

    expect(rows.band.partial).toBe(true)
    expect(rows.band.used).toBeCloseTo(0.25, 6)
    expect(rows.band.crop?.target).toBe(640)
    expect(rows.band.crop?.cut).toBeCloseTo(1 - (3000 * 1002) / 12_000_000, 6)
    expect(rows.band.crop?.width).toBe(640)
    expect(rows.band.storedPixels).toBe(640 * (rows.band.crop?.height ?? 0))

    expect(rows.whole.partial).toBe(false)
    expect(rows.whole.used).toBe(1)
    expect(rows.whole.crop).toBeNull()
    expect(rows.whole.storedPixels).toBe(480 * 640)

    expect(rows.unknown).toMatchObject({
      partial: false,
      used: null,
      crop: null,
      pixels: null,
      storedPixels: null
    })
  })

  it('no piece when any use shows the whole image, because W₀ has to stay', () => {
    const small: ImageUsage = {
      ...usage('photo', 'whole', 60, 80),
      nodeId: 'b',
      fillIndex: 0,
      localSize: { width: 60, height: 80 }
    }
    const rows = sheetOf([{ ...cropped, imageHash: 'photo', nodeId: 'a' }, small])
    expect(rows.photo.partial).toBe(false)
    expect(rows.photo.crop).toBeNull()
    expect(rows.photo.used).toBeCloseTo(0.0075, 6)
    expect(rows.photo.target).toBe(1920)
    expect(rows.photo.storedPixels).toBe(1440 * 1920)
  })

  it('without cropping there are no pieces, and partial still explains why', () => {
    const rows = sheetOf([band], { ...SETTINGS, cropToVisible: false })
    expect(rows.band.partial).toBe(true)
    expect(rows.band.crop).toBeNull()
    expect(rows.band.storedPixels).toBe(480 * 640)
  })

  it('a CROP smaller than its box is not cropped, but its used area counts the overlap', () => {
    const loose: ImageUsage = {
      ...cropped,
      cropTransform: [
        [1, 0, 0.5],
        [0, 1, 0.5]
      ]
    }
    const rows = sheetOf([loose])
    expect(rows.crop.crop).toBeNull()
    expect(rows.crop.partial).toBe(false)
    expect(rows.crop.used).toBeCloseTo(0.25, 6)
  })

  it('overflow beyond the frame counts window × visible part, while the piece follows the window', () => {
    const rows = sheetOf([
      { ...band, visible: 0.5 },
      { ...whole, visible: 0.19 }
    ])
    expect(rows.band.used).toBeCloseTo(0.125, 6)
    expect(rows.band.crop?.target).toBe(640)
    expect(rows.whole.used).toBeCloseTo(0.19, 6)
    expect(rows.whole.crop).toBeNull()
  })
})
