import { DEFAULT_SETTINGS, Settings } from './types'

export const MULTIPLIERS: ReadonlyArray<Settings['multiplier']> = [
  1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4
]
export const MAX_EDGES: ReadonlyArray<Settings['maxEdge']> = [1280, 1920, 2560, 3840, 5120, 7680]
export const MIN_EDGES: ReadonlyArray<Settings['minEdge']> = [480, 640, 800, 1024, 1280, 1600, 2048]

export function atMost<T extends number>(options: ReadonlyArray<T>, value: number): T {
  let best = options[0]
  for (const option of options) {
    if (option <= value && option > best) best = option
  }
  return best
}

export function nearest<T extends number>(options: ReadonlyArray<T>, value: number): T {
  let best = options[0]
  for (const option of options) {
    if (Math.abs(option - value) < Math.abs(best - value)) best = option
  }
  return best
}

export function snapSettings(stored: Partial<Settings>): Settings {
  const merged: Settings = { ...DEFAULT_SETTINGS, ...stored }
  const maxEdge = nearest(MAX_EDGES, Number(merged.maxEdge))
  const minEdge = nearest(MIN_EDGES, Number(merged.minEdge))
  return {
    ...merged,
    multiplier: nearest(MULTIPLIERS, Number(merged.multiplier)),
    maxEdge,
    minEdge: minEdge > maxEdge ? atMost(MIN_EDGES, maxEdge) : minEdge
  }
}
