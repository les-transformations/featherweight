import { Settings } from './types'

export type CompressionProfile = {
  multiplier: number
  maxEdge: number
  minEdge: number
  quality: number
  reencodeOpaquePng: boolean
}

export const MIN_QUALITY = 0.6
export const MAX_QUALITY = 0.98
export const MIN_MULTIPLIER = 1
export const MIN_MAX_EDGE = 1024
export const MIN_MIN_EDGE = 640

export const PROFILE_LADDER: CompressionProfile[] = [
  { multiplier: 2, maxEdge: 4096, minEdge: 1024, quality: 0.92, reencodeOpaquePng: false },
  { multiplier: 2, maxEdge: 3072, minEdge: 1024, quality: 0.88, reencodeOpaquePng: true },
  { multiplier: 1.75, maxEdge: 2560, minEdge: 1024, quality: 0.84, reencodeOpaquePng: true },
  { multiplier: 1.5, maxEdge: 2048, minEdge: 1024, quality: 0.8, reencodeOpaquePng: true },
  { multiplier: 1.35, maxEdge: 1800, minEdge: 1024, quality: 0.76, reencodeOpaquePng: true },
  { multiplier: 1.2, maxEdge: 1600, minEdge: 800, quality: 0.72, reencodeOpaquePng: true },
  { multiplier: 1.1, maxEdge: 1280, minEdge: 640, quality: 0.66, reencodeOpaquePng: true },
  {
    multiplier: MIN_MULTIPLIER,
    maxEdge: MIN_MAX_EDGE,
    minEdge: MIN_MIN_EDGE,
    quality: MIN_QUALITY,
    reencodeOpaquePng: true
  }
]

export const BASELINE_INDEX = 3

export function canUseDirectFitResult(
  actualBytes: number,
  targetBytes: number,
  complete: boolean
): boolean {
  return complete || actualBytes <= targetBytes
}

export function applyProfile(settings: Settings, profile: CompressionProfile): Settings {
  return {
    ...settings,
    multiplier: profile.multiplier as Settings['multiplier'],
    maxEdge: profile.maxEdge as Settings['maxEdge'],
    minEdge: profile.minEdge as Settings['minEdge'],
    quality: profile.quality,
    reencodeOpaquePng: profile.reencodeOpaquePng
  }
}

export type Probe = {
  profile: CompressionProfile
  bytes: number
}

export type FitOutcome =
  | { kind: 'already-small'; predicted: number }
  | { kind: 'fits'; profile: CompressionProfile; predicted: number }
  | { kind: 'unreachable'; profile: CompressionProfile; predicted: number }

export function sharpnessOrder(a: CompressionProfile, b: CompressionProfile): number {
  return (
    b.multiplier - a.multiplier ||
    b.maxEdge - a.maxEdge ||
    Number(a.reencodeOpaquePng) - Number(b.reencodeOpaquePng) ||
    b.quality - a.quality
  )
}

export function sameProfile(a: CompressionProfile, b: CompressionProfile): boolean {
  return sharpnessOrder(a, b) === 0
}

export function sharperVariants(base: CompressionProfile): CompressionProfile[] {
  const qualities = [0.08, 0.04]
    .map((step) => Math.min(MAX_QUALITY, Math.round((base.quality + step) * 100) / 100))
    .filter((quality) => quality > base.quality + 0.005)
  return [...new Set(qualities)].sort((a, b) => b - a).map((quality) => ({ ...base, quality }))
}

export function fixedBytes(baselinePdfBytes: number, baselineImageBytes: number): number {
  return Math.max(0, baselinePdfBytes - baselineImageBytes)
}

export const FIGMA_JPEG_QUALITY = 0.76

export function predictSize(fixed: number, imageBytes: number, ratio = 1): number {
  return fixed + Math.max(0, imageBytes) * ratio
}

export function calibrationRatio(pdfImageBytes: number, baselineBytes: number): number {
  if (baselineBytes <= 0 || pdfImageBytes <= 0) return 1
  return Math.min(2, Math.max(0.05, pdfImageBytes / baselineBytes))
}

export function chooseProfile(
  probes: readonly Probe[],
  fixed: number,
  targetBytes: number,
  baselineImageBytes: number,
  ratio = 1
): FitOutcome {
  const baselinePredicted = predictSize(fixed, baselineImageBytes, ratio)
  const baseline = PROFILE_LADDER[BASELINE_INDEX]
  const sorted = [...probes].sort((a, b) => sharpnessOrder(a.profile, b.profile))

  if (baselinePredicted <= targetBytes) {
    for (const probe of sorted) {
      if (sharpnessOrder(probe.profile, baseline) >= 0) break
      const predicted = predictSize(fixed, probe.bytes, ratio)
      if (predicted <= targetBytes) return { kind: 'fits', profile: probe.profile, predicted }
    }
    return { kind: 'already-small', predicted: baselinePredicted }
  }

  for (const probe of sorted) {
    const predicted = predictSize(fixed, probe.bytes, ratio)
    if (predicted <= targetBytes) return { kind: 'fits', profile: probe.profile, predicted }
  }

  const smallest = sorted[sorted.length - 1]
  if (smallest === undefined) {
    return { kind: 'unreachable', profile: baseline, predicted: baselinePredicted }
  }
  return {
    kind: 'unreachable',
    profile: smallest.profile,
    predicted: predictSize(fixed, smallest.bytes, ratio)
  }
}

export function candidateIndices(
  baselineIndex: number,
  direction: 'sharper' | 'smaller'
): number[] {
  const out: number[] = []
  if (direction === 'sharper') {
    for (let index = 0; index < baselineIndex; index += 1) out.push(index)
  } else {
    for (let index = baselineIndex + 1; index < PROFILE_LADDER.length; index += 1) out.push(index)
  }
  return out
}

const MB = 1024 * 1024

export function mbToBytes(mb: number): number {
  return Math.round(mb * MB)
}

export const MIN_TARGET_MB = 0.5
export const MAX_TARGET_MB = 500

export function clampTargetMb(value: number): number {
  if (!Number.isFinite(value)) return 5
  const rounded = Math.round(value * 10) / 10
  return Math.min(MAX_TARGET_MB, Math.max(MIN_TARGET_MB, rounded))
}

export function probeOrder(
  baselineIndex: number,
  baselineFits: boolean,
  cropToVisible: boolean
): number[] {
  if (baselineFits) return candidateIndices(baselineIndex, 'sharper')
  const smaller = candidateIndices(baselineIndex, 'smaller')
  return cropToVisible ? [...candidateIndices(baselineIndex, 'sharper'), ...smaller] : smaller
}

export function describeProfile(profile: CompressionProfile): string {
  return `${profile.multiplier}x max${profile.maxEdge} min${profile.minEdge} q${Math.round(profile.quality * 100)}${profile.reencodeOpaquePng ? '' : ' keep-png'}`
}

export const MAX_FIT_RETRIES = 2

export function retryCandidates(chosen: CompressionProfile): CompressionProfile[] {
  const out: CompressionProfile[] = []
  const lower = Math.max(MIN_QUALITY, Math.round((chosen.quality - 0.04) * 100) / 100)
  if (lower < chosen.quality - 0.005) out.push({ ...chosen, quality: lower })
  const floor = out[out.length - 1] ?? chosen
  const below = PROFILE_LADDER.find((rung) => sharpnessOrder(rung, floor) > 0)
  if (below !== undefined && !out.some((candidate) => sameProfile(candidate, below)))
    out.push(below)
  return out.slice(0, MAX_FIT_RETRIES)
}

export function fitAttemptPlan(chosen: CompressionProfile): CompressionProfile[] {
  return [chosen, ...retryCandidates(chosen).filter((c) => !sameProfile(c, chosen))]
}

export type FitAttempt = { profile: CompressionProfile; actual: number }

export type FitDecision = {
  save: 'last' | 'best'
  profile: CompressionProfile
  outcome: 'fits' | 'already-small' | 'unreachable' | 'missed'
}

export function decideFit(
  targetBytes: number,
  baseline: FitAttempt,
  attempts: readonly FitAttempt[],
  retriesAvailable: boolean,
  predicted: 'fits' | 'already-small' | 'unreachable'
): FitDecision {
  const last = attempts[attempts.length - 1]
  if (last === undefined) {
    const fits = baseline.actual <= targetBytes
    return {
      save: 'last',
      profile: baseline.profile,
      outcome: fits
        ? predicted === 'fits'
          ? 'fits'
          : 'already-small'
        : predicted === 'unreachable'
          ? 'unreachable'
          : 'missed'
    }
  }
  if (last.actual <= targetBytes) return { save: 'last', profile: last.profile, outcome: 'fits' }
  const fitting = [
    ...attempts.filter((attempt) => attempt.actual <= targetBytes),
    ...(baseline.actual <= targetBytes ? [baseline] : [])
  ].sort((a, b) => sharpnessOrder(a.profile, b.profile))
  const best = fitting[0]
  if (best !== undefined) {
    return {
      save: 'best',
      profile: best.profile,
      outcome: sameProfile(best.profile, baseline.profile) ? 'already-small' : 'fits'
    }
  }
  return {
    save: 'last',
    profile: last.profile,
    outcome: retriesAvailable ? 'missed' : 'unreachable'
  }
}

export function savedSource(
  hasArrived: boolean,
  hasBest: boolean,
  saveBest: boolean,
  saveBaseline = false,
  hasBaseline = false
): 'arrived' | 'best' | 'baseline' | 'stash' {
  if (hasArrived) return 'arrived'
  if (saveBaseline && hasBaseline) return 'baseline'
  return saveBest && hasBest ? 'best' : 'stash'
}

export function resolveSave(
  decision: FitDecision,
  measureFailed: boolean,
  keptFits: boolean,
  failedProfile: CompressionProfile | null
): { saveBest: boolean; profile: CompressionProfile } {
  if (measureFailed && keptFits) return { saveBest: true, profile: decision.profile }
  if (measureFailed && failedProfile !== null) return { saveBest: false, profile: failedProfile }
  return { saveBest: decision.save === 'best', profile: decision.profile }
}
