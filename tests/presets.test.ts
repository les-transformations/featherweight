import { describe, expect, it } from 'vitest'

import { applyPreset, imageModeOf, PRESET_IDS, PRESETS, presetOf } from '../src/lib/presets'
import { DEFAULT_SETTINGS } from '../src/lib/types'

describe('presetOf', () => {
  it('the default settings are the Balanced preset', () => {
    expect(presetOf(DEFAULT_SETTINGS)).toBe('balanced')
  })

  it('applying a preset is recognised as that preset', () => {
    for (const id of PRESET_IDS) {
      expect(presetOf(applyPreset(DEFAULT_SETTINGS, id))).toBe(id)
    }
  })

  it('custom when anything differs', () => {
    expect(presetOf({ ...DEFAULT_SETTINGS, quality: 0.55 })).toBe('custom')
    expect(presetOf({ ...DEFAULT_SETTINGS, maxEdge: 3840 })).toBe('custom')
  })
})

describe('applyPreset', () => {
  it('leaves settings outside the preset alone', () => {
    const custom = { ...DEFAULT_SETTINGS, reencodeOpaquePng: false, embedText: false }
    const applied = applyPreset(custom, 'sharp')

    expect(applied.quality).toBe(PRESETS.sharp.quality)
    expect(applied.reencodeOpaquePng).toBe(false)
    expect(applied.embedText).toBe(false)
  })
})

describe('imageModeOf', () => {
  it('fit when a target size is on, whatever the preset', () => {
    expect(imageModeOf({ ...DEFAULT_SETTINGS, fitToSize: true })).toBe('fit')
    expect(imageModeOf({ ...DEFAULT_SETTINGS, fitToSize: true, quality: 0.55 })).toBe('fit')
  })

  it('follows the preset as usual when off', () => {
    expect(imageModeOf(DEFAULT_SETTINGS)).toBe('balanced')
    expect(imageModeOf({ ...DEFAULT_SETTINGS, quality: 0.55 })).toBe('custom')
  })

  it('choosing a preset leaves target size mode', () => {
    const fit = { ...DEFAULT_SETTINGS, fitToSize: true }
    expect(applyPreset(fit, 'sharp').fitToSize).toBe(false)
    expect(imageModeOf(applyPreset(fit, 'sharp'))).toBe('sharp')
  })
})
