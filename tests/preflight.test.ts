import { describe, expect, it } from 'vitest'

import { forecastImages, groupReasons, unifyMissingGlyphs, uniformSize } from '../src/lib/preflight'
import { DEFAULT_SETTINGS, FrameItem, ImageUsage, Preflight } from '../src/lib/types'

function usage(
  hash: string,
  width: number,
  height: number,
  scaleMode: ImageUsage['scaleMode'] = 'FILL'
): ImageUsage {
  return {
    nodeId: `node-${hash}`,
    imageHash: hash,
    name: hash,
    width,
    height,
    scaleMode,
    visible: 1
  }
}

function frame(id: string, longEdge: number, images: ImageUsage[]): Preflight['frames'][number] {
  return { id, longEdge, images }
}

describe('forecastImages', () => {
  it('shrinks only originals over the frame budget, not small logos', () => {
    const preflight: Preflight = {
      frames: [frame('f1', 842, [usage('big', 595, 397), usage('logo', 120, 40)])],
      imageEdges: { big: 3000, logo: 400 },
      textRejects: []
    }
    expect(forecastImages(preflight, DEFAULT_SETTINGS)).toMatchObject({
      total: 2,
      shrink: 1,
      tiny: 1
    })
  })

  it('counts an image once across frames', () => {
    const preflight: Preflight = {
      frames: [
        frame('f1', 842, [usage('big', 595, 397)]),
        frame('f2', 842, [usage('big', 300, 200)])
      ],
      imageEdges: { big: 3000 },
      textRejects: []
    }
    expect(forecastImages(preflight, DEFAULT_SETTINGS)).toMatchObject({
      total: 1,
      shrink: 1,
      tiny: 0
    })
  })

  it('does not count images of unknown size as shrunk', () => {
    const preflight: Preflight = {
      frames: [frame('f1', 842, [usage('mystery', 595, 397)])],
      imageEdges: {},
      textRejects: []
    }
    expect(forecastImages(preflight, DEFAULT_SETTINGS)).toEqual({
      total: 1,
      shrink: 0,
      tiny: 0,
      unsized: 1
    })
  })

  it('TILE is not shrunk but counts as an image', () => {
    const preflight: Preflight = {
      frames: [frame('f1', 842, [usage('pattern', 595, 397, 'TILE')])],
      imageEdges: { pattern: 3000 },
      textRejects: []
    }
    expect(forecastImages(preflight, DEFAULT_SETTINGS)).toMatchObject({
      total: 1,
      shrink: 0,
      tiny: 0
    })
  })

  it('raising the minimum leaves smaller images alone in every frame', () => {
    const preflight: Preflight = {
      frames: [frame('f1', 300, [usage('photo', 300, 200)])],
      imageEdges: { photo: 1500 },
      textRejects: []
    }
    expect(forecastImages(preflight, DEFAULT_SETTINGS).shrink).toBe(1)
    expect(forecastImages(preflight, { ...DEFAULT_SETTINGS, minEdge: 1600 })).toEqual({
      total: 1,
      shrink: 0,
      tiny: 1,
      unsized: 0
    })
  })

  it('all 0 without images', () => {
    const preflight: Preflight = { frames: [frame('f1', 842, [])], imageEdges: {}, textRejects: [] }
    expect(forecastImages(preflight, DEFAULT_SETTINGS)).toMatchObject({
      total: 0,
      shrink: 0,
      tiny: 0
    })
  })
})

describe('uniformSize', () => {
  const item = (id: string, width: number, height: number): FrameItem => ({
    id,
    name: id,
    layerIndex: 0,
    width,
    height,
    x: 0,
    y: 0,
    imageCount: 0,
    textCount: 0
  })

  it('the size when all are equal', () => {
    expect(uniformSize([item('a', 595, 842), item('b', 595, 842)])).toEqual({
      width: 595,
      height: 842
    })
  })

  it('null when any differs', () => {
    expect(uniformSize([item('a', 595, 842), item('b', 1920, 1080)])).toBeNull()
  })

  it('null when empty', () => {
    expect(uniformSize([])).toBeNull()
  })
})

describe('unifyMissingGlyphs', () => {
  it('gathers "letters missing from the font" into one reason', () => {
    const unified = unifyMissingGlyphs([
      { nodeId: 'a', reason: { code: 'font.missingGlyphs', params: { count: 1, sample: '–' } } },
      { nodeId: 'b', reason: { code: 'reject.stroked' } },
      { nodeId: 'c', reason: { code: 'font.missingGlyphs', params: { count: 1, sample: '—' } } }
    ])
    expect(unified[0].reason).toEqual({
      code: 'font.missingGlyphs',
      params: { count: 2, sample: '–—' }
    })
    expect(unified[2].reason).toBe(unified[0].reason)
    expect(unified[1].reason).toEqual({ code: 'reject.stroked' })
  })

  it('adds the counts when a sample was cut', () => {
    const unified = unifyMissingGlyphs([
      {
        nodeId: 'a',
        reason: { code: 'font.missingGlyphs', params: { count: 9, sample: 'abcdef' } }
      },
      { nodeId: 'b', reason: { code: 'font.missingGlyphs', params: { count: 1, sample: 'g' } } }
    ])
    expect(unified[0].reason.params).toEqual({ count: 10, sample: 'abcdef' })
  })

  it('unchanged without any', () => {
    const items = [{ nodeId: 'a', reason: { code: 'reject.stroked' as const } }]
    expect(unifyMissingGlyphs(items)).toEqual(items)
  })
})

describe('groupReasons', () => {
  it('groups equal reasons, most first, and collects node ids', () => {
    const groups = groupReasons([
      { reason: 'stroke', id: 'a' },
      { reason: 'gradient', id: 'b' },
      { reason: 'stroke', id: 'c' }
    ])
    expect(groups).toEqual([
      { reason: 'stroke', count: 2, ids: ['a', 'c'] },
      { reason: 'gradient', count: 1, ids: ['b'] }
    ])
  })

  it('empty when empty', () => {
    expect(groupReasons([])).toEqual([])
  })
})
