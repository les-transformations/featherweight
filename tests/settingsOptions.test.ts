import { describe, expect, it } from 'vitest'

import { atMost, MAX_EDGES, MIN_EDGES, nearest, snapSettings } from '../src/lib/settingsOptions'
import { DEFAULT_SETTINGS } from '../src/lib/types'

describe('nearest', () => {
  it('the nearest option, the smaller one on a tie', () => {
    expect(nearest(MAX_EDGES, 2048)).toBe(1920)
    expect(nearest(MAX_EDGES, 4096)).toBe(3840)
    expect(nearest(MAX_EDGES, 1600)).toBe(1280)
    expect(nearest([1, 1.5, 2] as const, 1.25)).toBe(1)
  })
})

describe('snapSettings', () => {
  it("moves limits saved by 1.4 (2048, 4096, 1600) to today's buttons", () => {
    expect(snapSettings({ ...DEFAULT_SETTINGS, maxEdge: 2048 as never }).maxEdge).toBe(1920)
    expect(snapSettings({ ...DEFAULT_SETTINGS, maxEdge: 4096 as never }).maxEdge).toBe(3840)
    expect(snapSettings({ ...DEFAULT_SETTINGS, maxEdge: 1600 as never }).maxEdge).toBe(1280)
  })

  it('fills missing settings with defaults and keeps the rest', () => {
    const snapped = snapSettings({ version: 2, fitTargetMb: 3.5 })
    expect(snapped.fitTargetMb).toBe(3.5)
    expect(snapped.maxEdge).toBe(DEFAULT_SETTINGS.maxEdge)
    expect(snapped.embedText).toBe(true)
  })

  it("leaves today's options alone", () => {
    expect(snapSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS)
  })
})

describe('atMost', () => {
  it('the largest rung not above the value', () => {
    expect(atMost(MIN_EDGES, 1280)).toBe(1280)
    expect(atMost(MIN_EDGES, 1500)).toBe(1280)
  })

  it('the first rung when all are larger', () => {
    expect(atMost(MIN_EDGES, 1)).toBe(480)
  })

  it('resolves all three combinations that could cross', () => {
    for (const [, max] of [
      [1600, 1280],
      [2048, 1280],
      [2048, 1920]
    ]) {
      expect(atMost(MIN_EDGES, max)).toBeLessThanOrEqual(max)
    }
  })
})

describe('snapSettings: saved values where the two ladders cross', () => {
  it('lowers the minimum when it is above the maximum', () => {
    const snapped = snapSettings({ minEdge: 1600, maxEdge: 1280 } as never)
    expect(snapped.minEdge).toBeLessThanOrEqual(snapped.maxEdge)
    expect(snapped.minEdge).toBe(1280)
  })

  it('unchanged when they do not cross', () => {
    const snapped = snapSettings({ minEdge: 640, maxEdge: 1920 } as never)
    expect(snapped.minEdge).toBe(640)
    expect(snapped.maxEdge).toBe(1920)
  })
})
