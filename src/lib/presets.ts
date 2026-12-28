import { Settings } from './types'

export type PresetId = 'sharp' | 'balanced' | 'small'

type PresetValues = Pick<Settings, 'quality' | 'multiplier' | 'maxEdge' | 'minEdge'>

export const PRESETS: Record<PresetId, PresetValues> = {
  sharp: { quality: 0.9, multiplier: 2, maxEdge: 3840, minEdge: 640 },
  balanced: { quality: 0.8, multiplier: 1.5, maxEdge: 1920, minEdge: 640 },
  small: { quality: 0.7, multiplier: 1, maxEdge: 1280, minEdge: 640 }
}

export const PRESET_IDS: PresetId[] = ['sharp', 'balanced', 'small']

export function presetOf(settings: Settings): PresetId | 'custom' {
  for (const id of PRESET_IDS) {
    const preset = PRESETS[id]
    if (
      settings.quality === preset.quality &&
      settings.multiplier === preset.multiplier &&
      settings.maxEdge === preset.maxEdge &&
      settings.minEdge === preset.minEdge
    ) {
      return id
    }
  }
  return 'custom'
}

export function applyPreset(settings: Settings, id: PresetId): Settings {
  return { ...settings, ...PRESETS[id], fitToSize: false }
}

export type ImageModeId = PresetId | 'fit' | 'custom'

export const IMAGE_MODE_IDS: Array<PresetId | 'fit'> = [...PRESET_IDS, 'fit']

export function imageModeOf(settings: Settings): ImageModeId {
  return settings.fitToSize ? 'fit' : presetOf(settings)
}
