import { describe, expect, it } from 'vitest'

import {
  BASELINE_INDEX,
  calibrationRatio,
  canUseDirectFitResult,
  candidateIndices,
  chooseProfile,
  clampTargetMb,
  describeProfile,
  fixedBytes,
  probeOrder,
  retryCandidates,
  MAX_FIT_RETRIES,
  decideFit,
  FIGMA_JPEG_QUALITY,
  fitAttemptPlan,
  resolveSave,
  savedSource,
  MAX_QUALITY,
  MIN_MIN_EDGE,
  MAX_TARGET_MB,
  mbToBytes,
  MIN_MAX_EDGE,
  MIN_MULTIPLIER,
  MIN_QUALITY,
  MIN_TARGET_MB,
  predictSize,
  Probe,
  PROFILE_LADDER,
  sharperVariants,
  sharpnessOrder
} from '../src/lib/fitToSize'

const MB = 1024 * 1024

describe('direct fit result safety', () => {
  it('accepts complete results so actual-size retries can decide', () => {
    expect(canUseDirectFitResult(6 * MB, 5 * MB, true)).toBe(true)
  })

  it('accepts partial replacement only when the finished PDF actually fits', () => {
    expect(canUseDirectFitResult(5 * MB, 5 * MB, false)).toBe(true)
    expect(canUseDirectFitResult(5 * MB + 1, 5 * MB, false)).toBe(false)
  })
})

const probe = (index: number, imageBytes: number, quality?: number): Probe => ({
  profile: quality === undefined ? PROFILE_LADDER[index] : { ...PROFILE_LADDER[index], quality },
  bytes: imageBytes
})

describe('PROFILE_LADDER', () => {
  it('runs from best to smallest: quality and resolution only go down', () => {
    for (let i = 1; i < PROFILE_LADDER.length; i += 1) {
      const prev = PROFILE_LADDER[i - 1]
      const cur = PROFILE_LADDER[i]
      expect(cur.quality).toBeLessThanOrEqual(prev.quality)
      expect(cur.maxEdge).toBeLessThanOrEqual(prev.maxEdge)
      expect(cur.multiplier).toBeLessThanOrEqual(prev.multiplier)
    }
  })

  it('the last entry reaches the quality floor and stops there', () => {
    const last = PROFILE_LADDER[PROFILE_LADDER.length - 1]
    expect(last.quality).toBe(MIN_QUALITY)
    expect(last.multiplier).toBe(MIN_MULTIPLIER)
    expect(last.maxEdge).toBe(MIN_MAX_EDGE)
  })

  it('no entry goes below the quality floor (AC4)', () => {
    for (const profile of PROFILE_LADDER) {
      expect(profile.quality).toBeGreaterThanOrEqual(MIN_QUALITY)
      expect(profile.multiplier).toBeGreaterThanOrEqual(MIN_MULTIPLIER)
      expect(profile.maxEdge).toBeGreaterThanOrEqual(MIN_MAX_EDGE)
    }
  })
})

describe('fixedBytes', () => {
  it('PDF size minus images leaves text, fonts and structure', () => {
    expect(fixedBytes(8 * MB, 6 * MB)).toBe(2 * MB)
  })

  it('never negative, even when images measure larger', () => {
    expect(fixedBytes(1 * MB, 3 * MB)).toBe(0)
  })
})

describe('chooseProfile', () => {
  const fixed = 1 * MB

  it('stays put when the base is under target and there is nothing to measure (AC5)', () => {
    const outcome = chooseProfile([], fixed, 10 * MB, 2 * MB)
    expect(outcome.kind).toBe('already-small')
    expect(outcome.predicted).toBe(3 * MB)
  })

  it('base within target: takes the best sharper candidate that fits', () => {
    const outcome = chooseProfile(
      [probe(2, 5 * MB), probe(0, 11 * MB), probe(1, 8 * MB)],
      fixed,
      10 * MB,
      2 * MB
    )
    expect(outcome).toEqual({ kind: 'fits', profile: PROFILE_LADDER[1], predicted: 9 * MB })
  })

  it('keeps the base when every sharper candidate is over target', () => {
    const outcome = chooseProfile([probe(0, 30 * MB), probe(2, 12 * MB)], fixed, 10 * MB, 2 * MB)
    expect(outcome).toEqual({ kind: 'already-small', predicted: 3 * MB })
  })

  it('picks the best quality that meets the target (AC2)', () => {
    const probes: Probe[] = [probe(5, 2 * MB), probe(4, 5 * MB), probe(6, 1 * MB)]
    const outcome = chooseProfile(probes, fixed, 7 * MB, 8 * MB)

    expect(outcome.kind).toBe('fits')
    if (outcome.kind === 'fits') {
      expect(outcome.profile).toBe(PROFILE_LADDER[4])
      expect(outcome.predicted).toBe(6 * MB)
    }
  })

  it('the order of probes does not matter', () => {
    const shuffled: Probe[] = [probe(6, 1 * MB), probe(4, 5 * MB), probe(5, 2 * MB)]
    const outcome = chooseProfile(shuffled, fixed, 7 * MB, 8 * MB)
    if (outcome.kind === 'fits') expect(outcome.profile).toBe(PROFILE_LADDER[4])
  })

  it('gives the smallest result and its floor when nothing meets the target (AC4)', () => {
    const probes: Probe[] = [probe(4, 5 * MB), probe(7, 3 * MB)]
    const outcome = chooseProfile(probes, fixed, 1 * MB, 8 * MB)

    expect(outcome.kind).toBe('unreachable')
    if (outcome.kind === 'unreachable') {
      expect(outcome.profile).toBe(PROFILE_LADDER[7])
      expect(outcome.predicted).toBe(4 * MB)
    }
  })

  it('impossible when the fixed part alone is over target', () => {
    const probes: Probe[] = [probe(7, 0.2 * MB)]
    const outcome = chooseProfile(probes, 5 * MB, 3 * MB, 0.5 * MB)

    expect(outcome.kind).toBe('unreachable')
    expect(outcome.predicted).toBeGreaterThan(5 * MB)
  })

  it('no candidates: judges the base as impossible', () => {
    const outcome = chooseProfile([], fixed, 1 * MB, 8 * MB)
    expect(outcome.kind).toBe('unreachable')
  })
})

describe('candidateIndices', () => {
  it('measures only stronger compression when over target', () => {
    const indices = candidateIndices(BASELINE_INDEX, 'smaller')
    expect(indices[0]).toBe(BASELINE_INDEX + 1)
    expect(indices).not.toContain(BASELINE_INDEX)
    expect(indices[indices.length - 1]).toBe(PROFILE_LADDER.length - 1)
  })

  it('nothing to measure when the base is the end of the ladder', () => {
    expect(candidateIndices(PROFILE_LADDER.length - 1, 'smaller')).toEqual([])
  })

  it('base within target: tries sharper ones best first, up to Sharp', () => {
    expect(candidateIndices(BASELINE_INDEX, 'sharper')).toEqual([0, 1, 2])
    expect(candidateIndices(0, 'sharper')).toEqual([])
  })
})

describe('target value conversion', () => {
  it('MB ↔ bytes', () => {
    expect(mbToBytes(5)).toBe(5 * MB)
    expect(predictSize(1 * MB, 2 * MB)).toBe(3 * MB)
  })

  it('clamps values out of range', () => {
    expect(clampTargetMb(0.1)).toBe(MIN_TARGET_MB)
    expect(clampTargetMb(9999)).toBe(MAX_TARGET_MB)
  })

  it('rounds to one decimal', () => {
    expect(clampTargetMb(4.87)).toBe(4.9)
  })

  it('defaults to 5 when not a number', () => {
    expect(clampTargetMb(Number.NaN)).toBe(5)
  })
})

describe('sharpnessOrder', () => {
  it('follows the ladder: earlier entries are sharper', () => {
    for (let i = 1; i < PROFILE_LADDER.length; i += 1) {
      expect(sharpnessOrder(PROFILE_LADDER[i - 1], PROFILE_LADDER[i])).toBeLessThan(0)
    }
  })

  it('a quality-only variant sits between its own rung and the one above', () => {
    const variant = { ...PROFILE_LADDER[1], quality: 0.96 }
    expect(sharpnessOrder(variant, PROFILE_LADDER[1])).toBeLessThan(0)
    expect(sharpnessOrder(PROFILE_LADDER[0], variant)).toBeLessThan(0)
  })
})

describe('sharperVariants', () => {
  it('quality only, +0.08 and +0.04, sharpest first', () => {
    expect(sharperVariants(PROFILE_LADDER[3]).map((v) => v.quality)).toEqual([0.88, 0.84])
    expect(sharperVariants(PROFILE_LADDER[3]).every((v) => v.maxEdge === 2048)).toBe(true)
  })

  it('never above the 0.98 ceiling, and equal values merge', () => {
    expect(sharperVariants(PROFILE_LADDER[0]).map((v) => v.quality)).toEqual([0.98, 0.96])
    expect(sharperVariants({ ...PROFILE_LADDER[0], quality: 0.96 }).map((v) => v.quality)).toEqual([
      0.98
    ])
    expect(sharperVariants({ ...PROFILE_LADDER[0], quality: MAX_QUALITY })).toEqual([])
  })
})

describe('chooseProfile: variants between rungs', () => {
  const fixed = 1 * MB

  it('picks a sharper variant than the fitting rung when it is within target', () => {
    const outcome = chooseProfile(
      [probe(0, 13 * MB), probe(1, 2.5 * MB), probe(1, 5 * MB, 0.96), probe(1, 3.5 * MB, 0.92)],
      fixed,
      9.5 * MB,
      2 * MB
    )
    expect(outcome).toEqual({
      kind: 'fits',
      profile: { ...PROFILE_LADDER[1], quality: 0.96 },
      predicted: 6 * MB
    })
  })

  it('keeps the rung when every variant is over', () => {
    const outcome = chooseProfile(
      [probe(0, 13 * MB), probe(1, 2.5 * MB), probe(1, 12 * MB, 0.96)],
      fixed,
      9.5 * MB,
      2 * MB
    )
    expect(outcome).toEqual({ kind: 'fits', profile: PROFILE_LADDER[1], predicted: 3.5 * MB })
  })
})

describe('calibration: actual size in the PDF against the base pass at Figma quality', () => {
  it('ratio = actual in PDF / base pass, 1 when unmeasured, clamped when absurd', () => {
    expect(calibrationRatio(9 * MB, 18 * MB)).toBeCloseTo(0.5)
    expect(calibrationRatio(10 * MB, 18 * MB)).toBeCloseTo(10 / 18)
    expect(predictSize(1 * MB, 2 * MB, 0.5)).toBe(2 * MB)
    expect(calibrationRatio(0, 18 * MB)).toBe(1)
    expect(calibrationRatio(9 * MB, 0)).toBe(1)
    expect(calibrationRatio(9 * MB, 9 * MB)).toBe(1)
    expect(calibrationRatio(1 * MB, 100 * MB)).toBe(0.05)
    expect(calibrationRatio(100 * MB, 1 * MB)).toBe(2)
  })

  it('applies the ratio evenly, because the measured value is already Figma quality', () => {
    expect(predictSize(1 * MB, 20 * MB, 0.5)).toBe(11 * MB)
    expect(predictSize(1 * MB, 20 * MB, 0.5)).toBe(11 * MB)
    const outcome = chooseProfile([probe(4, 18 * MB)], 1 * MB, 10 * MB, 30 * MB, 0.5)
    expect(outcome).toEqual({ kind: 'fits', profile: PROFILE_LADDER[4], predicted: 10 * MB })
    expect(chooseProfile([probe(4, 18 * MB)], 1 * MB, 10 * MB, 30 * MB).kind).toBe('unreachable')
  })

  it('no separate JPEG share, which once turned a predicted 5.8MB into 8.0MB', () => {
    const heavyJpeg: Probe = {
      profile: PROFILE_LADDER[4],
      bytes: 18 * MB
    }
    expect(predictSize(1 * MB, heavyJpeg.bytes, 0.2)).toBeCloseTo(4.6 * MB)
    expect(FIGMA_JPEG_QUALITY).toBe(0.76)
  })
})

describe('minimum edge in PROFILE_LADDER', () => {
  it('the bottom rung goes down to 640', () => {
    const last = PROFILE_LADDER[PROFILE_LADDER.length - 1]
    expect(last.minEdge).toBe(MIN_MIN_EDGE)
    expect(last.minEdge).toBe(640)
  })

  it('the minimum only drops further down', () => {
    for (let i = 1; i < PROFILE_LADDER.length; i += 1) {
      expect(PROFILE_LADDER[i].minEdge).toBeLessThanOrEqual(PROFILE_LADDER[i - 1].minEdge)
    }
  })

  it('no rung has a minimum above its maximum', () => {
    for (const profile of PROFILE_LADDER) {
      expect(profile.minEdge).toBeLessThanOrEqual(profile.maxEdge)
    }
  })
})

describe('probeOrder: with cropping on, tries sharper rungs even when the base is over target', () => {
  it('sharper only within target, stronger only when over, and sharper first with cropping on', () => {
    expect(probeOrder(BASELINE_INDEX, true, false)).toEqual([0, 1, 2])
    expect(probeOrder(BASELINE_INDEX, true, true)).toEqual([0, 1, 2])
    expect(probeOrder(BASELINE_INDEX, false, false)).toEqual([4, 5, 6, 7])
    expect(probeOrder(BASELINE_INDEX, false, true)).toEqual([0, 1, 2, 4, 5, 6, 7])
  })

  it('same plan, different choice: base 1,000KB whole, one rung up 980KB in pieces, target 990KB picks the upper rung', () => {
    const KB = 1000
    const probes: Probe[] = [
      { profile: PROFILE_LADDER[2], bytes: 980 * KB },
      { profile: PROFILE_LADDER[4], bytes: 900 * KB }
    ]
    const outcome = chooseProfile(probes, 0, 990 * KB, 1000 * KB)
    expect(outcome.kind).toBe('fits')
    if (outcome.kind === 'fits') expect(sharpnessOrder(outcome.profile, PROFILE_LADDER[2])).toBe(0)
  })
})

describe('describeProfile: the automatic settings written to the console', () => {
  it('scale, max, min and quality on one line, with a mark only on the top rung that keeps PNG', () => {
    expect(describeProfile({ ...PROFILE_LADDER[6], quality: 0.74 })).toBe('1.1x max1280 min640 q74')
    expect(describeProfile(PROFILE_LADDER[0])).toBe('2x max4096 min1024 q92 keep-png')
  })
})

describe('retryCandidates: what to try next when the real size is over target', () => {
  it('quality −0.04 at the same resolution first, then the rung below, two at most', () => {
    const rung5 = PROFILE_LADDER[5]
    const next = retryCandidates(rung5)
    expect(next).toHaveLength(Math.min(2, MAX_FIT_RETRIES))
    expect(next[0]).toEqual({ ...rung5, quality: 0.68 })
    expect(next[1]).toEqual(PROFILE_LADDER[6])
  })

  it('after a quality-only variant: one step lower at the same resolution, then a less sharp rung, never the same twice', () => {
    const variant = { ...PROFILE_LADDER[5], quality: 0.76 }
    expect(retryCandidates(variant)).toEqual([
      { ...PROFILE_LADDER[5], quality: 0.72 },
      PROFILE_LADDER[6]
    ])
    const plan = fitAttemptPlan(variant)
    expect(plan).toHaveLength(1 + MAX_FIT_RETRIES)
    for (let i = 0; i < plan.length; i += 1)
      for (let j = i + 1; j < plan.length; j += 1)
        expect(sharpnessOrder(plan[i], plan[j])).toBeLessThan(0)
  })

  it('nothing left to try at the bottom rung', () => {
    expect(retryCandidates(PROFILE_LADDER[PROFILE_LADDER.length - 1])).toEqual([])
  })
})

describe('decideFit: real bytes decide the saved PDF and its status', () => {
  const target = 5_242_880
  const baseline = PROFILE_LADDER[3]
  const sharper = PROFILE_LADDER[2]

  it('base within target but everything sharper is over: restores and saves the base (already-small)', () => {
    const plan = fitAttemptPlan(sharper)
    const actuals = [6_300_000, 6_200_000, 6_000_000]
    const attempts = plan.map((profile, i) => ({ profile, actual: actuals[i] }))
    const decision = decideFit(
      target,
      { profile: baseline, actual: 4_900_000 },
      attempts,
      true,
      'fits'
    )
    expect(decision).toEqual({ save: 'best', profile: baseline, outcome: 'already-small' })
  })

  it('the last attempt when it is within target (fits)', () => {
    const attempts = [
      { profile: sharper, actual: 6_300_000 },
      { profile: { ...sharper, quality: 0.8 }, actual: 5_100_000 }
    ]
    const decision = decideFit(
      target,
      { profile: baseline, actual: 4_900_000 },
      attempts,
      true,
      'fits'
    )
    expect(decision).toEqual({ save: 'last', profile: attempts[1].profile, outcome: 'fits' })
  })

  it('fits when the final measurement is within target, even if predicted unreachable', () => {
    const smallest = PROFILE_LADDER[PROFILE_LADDER.length - 1]
    const decision = decideFit(
      target,
      { profile: baseline, actual: 6_000_000 },
      [{ profile: smallest, actual: 5_000_000 }],
      false,
      'unreachable'
    )
    expect(decision.outcome).toBe('fits')
    expect(decision.save).toBe('last')
  })

  it('nothing fits: missed after retries, unreachable at the bottom of the ladder', () => {
    const smallest = PROFILE_LADDER[PROFILE_LADDER.length - 1]
    expect(
      decideFit(
        target,
        { profile: baseline, actual: 6_000_000 },
        [{ profile: smallest, actual: 5_500_000 }],
        false,
        'unreachable'
      ).outcome
    ).toBe('unreachable')
    expect(
      decideFit(
        target,
        { profile: baseline, actual: 6_000_000 },
        [
          { profile: PROFILE_LADDER[5], actual: 5_500_000 },
          { profile: PROFILE_LADDER[6], actual: 5_300_000 }
        ],
        true,
        'fits'
      ).outcome
    ).toBe('missed')
  })

  it('judges by the base measurement without a final pass', () => {
    expect(
      decideFit(target, { profile: baseline, actual: 4_900_000 }, [], false, 'already-small')
        .outcome
    ).toBe('already-small')
    expect(
      decideFit(target, { profile: baseline, actual: 4_900_000 }, [], false, 'fits').outcome
    ).toBe('fits')
    expect(
      decideFit(target, { profile: baseline, actual: 6_000_000 }, [], false, 'unreachable').outcome
    ).toBe('unreachable')
    expect(
      decideFit(target, { profile: baseline, actual: 6_000_000 }, [], false, 'fits').outcome
    ).toBe('missed')
  })

  it('which slot the UI saves: the new one, the one main kept, or the last measured', () => {
    expect(savedSource(true, true, true)).toBe('arrived')
    expect(savedSource(false, true, true)).toBe('best')
    expect(savedSource(false, false, true)).toBe('stash')
    expect(savedSource(false, true, false)).toBe('stash')
    expect(savedSource(false, false, false, true, true)).toBe('baseline')
    expect(savedSource(false, false, false, true, false)).toBe('stash')
  })
})

describe('resolveSave: when merging or measuring the last pass failed', () => {
  const target = 5_242_880
  const baseline = PROFILE_LADDER[3]
  const sharper = PROFILE_LADDER[2]

  it('saves the kept base and its settings when the first final candidate cannot be measured', () => {
    const decision = decideFit(target, { profile: baseline, actual: 4_900_000 }, [], true, 'fits')
    expect(resolveSave(decision, true, true, sharper)).toEqual({
      saveBest: true,
      profile: baseline
    })
  })

  it('without a kept copy, saves the re-merged candidate and its settings', () => {
    const decision = decideFit(target, { profile: baseline, actual: 6_000_000 }, [], true, 'fits')
    expect(resolveSave(decision, true, false, sharper)).toEqual({
      saveBest: false,
      profile: sharper
    })
  })

  it('decideFit unchanged when measuring worked', () => {
    const decision = decideFit(
      target,
      { profile: baseline, actual: 4_900_000 },
      [{ profile: sharper, actual: 6_300_000 }],
      true,
      'fits'
    )
    expect(resolveSave(decision, false, true, null)).toEqual({ saveBest: true, profile: baseline })
  })
})
