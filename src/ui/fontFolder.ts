import { extractFace } from '../lib/fontCollection'
import { FontFacts, screenFontFile } from '../lib/fontFile'
import {
  FontFileNames,
  looksLikeFamily,
  matchTier,
  MatchTier,
  opticalSize,
  sameFamily
} from '../lib/fontFolder'
import { fontKey } from '../lib/fontInventory'
import { FontUsage } from '../lib/types'
import { collectionFaces, createProbe, factsOf, FontProbe, namesOf } from './fontkitAdapter'

export type FoundFont = {
  fileName: string
  family: string
  subfamily: string
  bytes: Uint8Array
  probe: FontProbe
  facts: FontFacts
  tier: MatchTier
  alternatives: number
  missingGlyphs: number
}

export type ScanReason =
  'family-missing' | 'style-missing' | 'variable-only' | 'restricted' | 'unusable' | 'unchecked'

export type ScanResult = {
  found: Map<string, FoundFont>
  reasons: Map<string, ScanReason>
  unreadable: number
  brokenFaces: number
  unread: number
  memoryCapped: boolean
  error?: string
}

export type ScanOptions = {
  fileCap?: number
  restFileBytesCap?: number
  retainedBytesCap?: number
}

const SCAN_CAP = 400
const REST_FILE_BYTES_CAP = 32 * 1024 * 1024
const RETAINED_BYTES_CAP = 64 * 1024 * 1024

export function isScanIncomplete(result: ScanResult): boolean {
  return (
    result.unreadable > 0 ||
    result.brokenFaces > 0 ||
    result.unread > 0 ||
    result.memoryCapped ||
    result.error !== undefined
  )
}

function isFontFile(file: File): boolean {
  return /\.(ttf|otf|ttc|otc)$/i.test(file.name)
}

type Candidate = FontFileNames & {
  index: number
  face: FontProbe
  facts: FontFacts
  usable: boolean
  variable: boolean
  restricted: boolean
}

function candidatesOf(
  fileName: string,
  faces: readonly FontProbe[]
): { candidates: Candidate[]; broken: number } {
  const candidates: Candidate[] = []
  let broken = 0
  faces.forEach((face, index) => {
    try {
      const names = namesOf(face)
      const facts = factsOf(face)
      const verdict = screenFontFile(facts)
      candidates.push({
        fileName,
        family: names.family,
        subfamily: names.subfamily,
        weightClass: facts.weightClass,
        italic: facts.italic,
        index,
        face,
        facts,
        usable: verdict.ok,
        variable: !verdict.ok && verdict.reason.code === 'fontFile.variable',
        restricted:
          !verdict.ok &&
          (verdict.reason.code === 'fontFile.restricted' ||
            verdict.reason.code === 'fontFile.bitmapOnly')
      })
    } catch {
      broken += 1
    }
  })
  return { candidates, broken }
}

function missingGlyphCount(
  face: FontProbe,
  codePoints: readonly number[] | undefined
): number | null {
  if (codePoints === undefined) return 0
  try {
    let missing = 0
    for (const point of codePoints) if (!face.hasGlyphForCodePoint(point)) missing += 1
    return missing
  } catch {
    return null
  }
}

function compareVersion(a: FontFacts, b: FontFacts): number {
  const pa = (a.version ?? '0').split('.').map(Number)
  const pb = (b.version ?? '0').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

type Scored = {
  tier: MatchTier
  missingGlyphs: number
  opszDistance: number
  facts: FontFacts
  numGlyphs: number
}

const DEFAULT_TEXT_SIZE = 14

function opszDistance(family: string, size: number | undefined): number {
  const { opsz } = opticalSize(family)
  return opsz === undefined ? 0 : Math.abs(opsz - (size ?? DEFAULT_TEXT_SIZE))
}

export function compareCandidates(a: Scored, b: Scored): number {
  return (
    b.tier - a.tier ||
    b.missingGlyphs - a.missingGlyphs ||
    b.opszDistance - a.opszDistance ||
    compareVersion(a.facts, b.facts) ||
    a.numGlyphs - b.numGlyphs
  )
}

type Evidence = {
  family: boolean
  variable: boolean
  restricted: boolean
  unusable: boolean
  usableByTier: [number, number, number]
}

export async function findFontFiles(
  files: readonly File[],
  missing: readonly FontUsage[],
  onProgress: (done: number, total: number) => void,
  options: ScanOptions = {}
): Promise<ScanResult> {
  const fileCap = options.fileCap ?? SCAN_CAP
  const restBytesCap = options.restFileBytesCap ?? REST_FILE_BYTES_CAP
  const retainedCap = options.retainedBytesCap ?? RETAINED_BYTES_CAP

  const fontFiles = files.filter(isFontFile)
  const likely = fontFiles.filter((file) =>
    missing.some((font) => looksLikeFamily(file.name, font.family))
  )
  const restAll = fontFiles.filter((file) => !likely.includes(file))
  const restSmall = restAll.filter(
    (file) => !(typeof file.size === 'number' && file.size > restBytesCap)
  )
  const rest = restSmall.slice(0, fileCap)

  const result: ScanResult = {
    found: new Map(),
    reasons: new Map(),
    unreadable: 0,
    brokenFaces: 0,
    unread: restAll.length - rest.length,
    memoryCapped: false
  }
  const evidence = new Map<string, Evidence>()
  const evidenceOf = (key: string): Evidence => {
    let found = evidence.get(key)
    if (found === undefined) {
      found = {
        family: false,
        variable: false,
        restricted: false,
        unusable: false,
        usableByTier: [0, 0, 0]
      }
      evidence.set(key, found)
    }
    return found
  }
  const alternativesFor = (evidenceFor: Evidence, tier: MatchTier): number =>
    evidenceFor.usableByTier.slice(0, tier + 1).reduce((sum, n) => sum + n, 0) - 1

  const queue = [...likely, ...rest]
  const total = queue.length
  let done = 0
  let retained = 0

  const matchInto = (
    file: File,
    bytes: Uint8Array,
    candidates: readonly Candidate[],
    isCollection: boolean
  ): boolean => {
    for (const font of missing) {
      const key = fontKey(font)
      const evidenceFor = evidenceOf(key)
      if (candidates.some((candidate) => sameFamily(candidate.family, font.family))) {
        evidenceFor.family = true
      }
      const matched = candidates
        .map((candidate) => ({ candidate, tier: matchTier(font, candidate) }))
        .filter((entry): entry is { candidate: Candidate; tier: MatchTier } => entry.tier !== null)
      const usable = matched.filter((entry) => entry.candidate.usable)
      if (matched.length > 0 && usable.length === 0) {
        if (matched.some((entry) => entry.candidate.variable)) evidenceFor.variable = true
        else if (matched.some((entry) => entry.candidate.restricted)) evidenceFor.restricted = true
        else evidenceFor.unusable = true
      }
      if (usable.length === 0) continue
      for (const entry of usable) evidenceFor.usableByTier[entry.tier] += 1

      const scored = usable
        .map(({ candidate, tier }) => {
          const missingGlyphs = missingGlyphCount(candidate.face, font.codePoints)
          if (missingGlyphs === null) {
            result.brokenFaces += 1
            return null
          }
          return {
            candidate,
            tier,
            missingGlyphs,
            opszDistance: opszDistance(candidate.family, font.size),
            facts: candidate.facts,
            numGlyphs: candidate.face.numGlyphs
          }
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort((a, b) => compareCandidates(b, a))
      const best = scored[0]
      if (best === undefined) continue

      const current = result.found.get(key)
      if (
        current !== undefined &&
        compareCandidates(
          {
            tier: current.tier,
            missingGlyphs: current.missingGlyphs,
            opszDistance: opszDistance(current.family, font.size),
            facts: current.facts,
            numGlyphs: current.probe.numGlyphs
          },
          best
        ) >= 0
      ) {
        current.alternatives = alternativesFor(evidenceFor, current.tier)
        continue
      }

      let standalone: Uint8Array
      let probe: FontProbe
      try {
        standalone = isCollection ? extractFace(bytes, best.candidate.index) : bytes
        probe = isCollection ? createProbe(standalone) : best.candidate.face
      } catch {
        result.brokenFaces += 1
        continue
      }

      retained += standalone.length - (current?.bytes.length ?? 0)
      if (retained > retainedCap) {
        result.memoryCapped = true
        return false
      }
      result.found.set(key, {
        fileName: isCollection ? `${file.name} (${best.candidate.subfamily})` : file.name,
        family: best.candidate.family,
        subfamily: best.candidate.subfamily,
        bytes: standalone,
        probe,
        facts: best.candidate.facts,
        tier: best.tier,
        alternatives: alternativesFor(evidenceFor, best.tier),
        missingGlyphs: best.missingGlyphs
      })
    }
    return true
  }

  for (let at = 0; at < queue.length; at += 1) {
    if (at >= likely.length && result.found.size === missing.length) break

    const file = queue[at]
    let bytes: Uint8Array
    let candidates: Candidate[]
    let isCollection = false
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
      const faces = collectionFaces(bytes)
      isCollection = faces !== null
      const read = candidatesOf(file.name, faces ?? [createProbe(bytes)])
      candidates = read.candidates
      result.brokenFaces += read.broken
      if (candidates.length === 0 && read.broken === 0) result.unreadable += 1
    } catch {
      result.unreadable += 1
      done += 1
      onProgress(done, total)
      continue
    }

    let capped = false
    try {
      capped = !matchInto(file, bytes, candidates, isCollection)
    } catch (error) {
      result.unreadable += 1
      result.error ??= error instanceof Error ? error.message : String(error)
    }
    done += 1
    onProgress(done, total)
    if (capped) break
  }

  const incomplete = isScanIncomplete(result)
  for (const font of missing) {
    const key = fontKey(font)
    if (result.found.has(key)) continue
    const evidenceFor = evidence.get(key)
    result.reasons.set(
      key,
      incomplete
        ? 'unchecked'
        : evidenceFor?.variable
          ? 'variable-only'
          : evidenceFor?.restricted
            ? 'restricted'
            : evidenceFor?.unusable
              ? 'unusable'
              : evidenceFor?.family
                ? 'style-missing'
                : 'family-missing'
    )
  }
  return result
}
