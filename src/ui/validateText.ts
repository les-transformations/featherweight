import { featureKey, styleForRun } from '../lib/runStyle'
import { codePointsOf, parseSvgText, ParseXml, SvgRun } from '../lib/svgText'
import { inkWidthOf, widthMismatch } from '../lib/textMetrics'
import { underlineBand, underlinesPlaceable } from '../lib/underline'
import { Reason, StoredFont, TextRunSource } from '../lib/types'
import { inkDifference } from '../lib/inkProfile'
import { fallbackCouldHave, fallbackFontsFor } from '../lib/glyphFallback'
import { isIgnorable } from '../lib/ignorable'
import { needsShaping } from '../lib/shaping'
import { Contour, contoursOf } from '../lib/listNumbers'
import { checkCoverage, missingCodePoints, probeFont } from './fontSource'
import { FontProbe } from './fontkitAdapter'
import { runOutline } from './letterShape'
import { markersOf } from './listMarkers'
import { RunFont, shapedProblem } from './shapedCheck'

export type ValidationOutcome = {
  eligible: string[]
  rejected: Array<{ nodeId: string; reason: Reason }>
}

const domParse = (svg: string): Document => new DOMParser().parseFromString(svg, 'image/svg+xml')

/**
 * Measured on 24 fonts, 2026-12-28: the same font file gives 0.5% at most, the next weight 1.7% and up. DM Sans,
 * which Figma draws a little differently at each size, stays below this around body size.
 */
const SAME_LETTERS = 0.015

const looks = new Map<string, boolean>()

export function forgetLooks(): void {
  looks.clear()
}

/** Compares the letters of our font files with the ones Figma drew, for the layers that came with a drawing */
async function compareLooks(
  sources: readonly TextRunSource[],
  parseXml: ParseXml
): Promise<Set<string>> {
  const differ = new Set<string>()
  for (const source of sources) {
    if (source.sample === undefined) continue
    try {
      const theirs = contoursOf(source.sample)
      const ours = await ourLetters(source, parseSvgText(source.svg, parseXml))
      const difference = theirs === null || ours === null ? null : inkDifference(theirs, ours)
      if (difference === null) continue
      const same = difference <= SAME_LETTERS
      const [look, ...others] = source.looks ?? []
      if (same) for (const known of source.looks ?? []) looks.set(known, true)
      else if (look !== undefined && others.length === 0) looks.set(look, false)
      if (!same) differ.add(source.nodeId)
    } catch {
      // Nothing to compare. A font that can't be used at all is found below
    }
  }
  return differ
}

async function ourLetters(
  source: TextRunSource,
  runs: readonly SvgRun[]
): Promise<Contour[] | null> {
  const out: Contour[] = []
  for (const run of runs) {
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
    const probe = await probeFont({ family: style.family, style: style.style })
    if (probe === undefined || missingCodePoints(probe, codePointsOf([run])).length > 0) return null
    // Figma puts the baseline on a whole pixel
    out.push(...runOutline(probe, { ...run, y: Math.round(run.y) }, style.features))
  }
  return out
}

/** A layer cut short with "…" has fewer letters on the page than in the layer */
function isCutShort(source: TextRunSource, runs: readonly SvgRun[]): boolean {
  if (source.truncates !== true) return false
  const letters = (text: string): number =>
    [...text].filter((char) => !/\s/u.test(char) && !isIgnorable(char.codePointAt(0) ?? 0)).length
  return runs.reduce((sum, run) => sum + letters(run.text), 0) < letters(source.characters)
}

/** Lays out every letter once, so that a font file with a mistake in it is found before the text is hidden */
async function canDraw(
  runs: readonly SvgRun[],
  styleOf: (run: SvgRun) => { family: string; style: string; features: Record<string, boolean> }
): Promise<void> {
  for (const run of runs) {
    const { family, style, features } = styleOf(run)
    const probe = await probeFont({ family, style })
    probe?.layout(run.text, { ...features }).glyphs.forEach((glyph) => {
      void glyph.advanceWidth
      void glyph.path.commands
    })
  }
}

/** Small caps that don't fit say nothing about plain text in the same font */
function settingOf({
  family,
  style,
  features
}: {
  family: string
  style: string
  features: Readonly<Record<string, boolean>>
}): string {
  return `${family} ${style} ${featureKey(features)}`
}

async function findDifferingFonts(
  sources: readonly TextRunSource[],
  parseXml: ParseXml
): Promise<Map<string, { family: string; style: string; percent: number }>> {
  const differing = new Map<string, { family: string; style: string; percent: number }>()
  const checked = new Set<string>()

  for (const source of sources) {
    if (source.inkWidth === undefined) continue
    const runs = parseSvgText(source.svg, parseXml)
    if (runs.length !== 1 || isCutShort(source, runs)) continue
    const run = runs[0]
    // Compared letter by letter instead, see shapedCheck
    if (needsShaping(run.text)) continue
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
    const key = settingOf(style)
    if (checked.has(key)) continue

    const probe = await probeFont({ family: style.family, style: style.style })
    if (probe === undefined) continue
    if (missingCodePoints(probe, codePointsOf([run])).length > 0) continue

    let ours: number | null
    try {
      const layout = probe.layout(run.text, { ...style.features })
      ours = inkWidthOf(layout, probe.unitsPerEm, run.fontSize, run.letterSpacing, run.gaps ?? [])
    } catch {
      continue
    }
    if (ours === null) continue
    checked.add(key)
    const percent = widthMismatch(source.inkWidth, ours)
    if (percent !== null) differing.set(key, { family: style.family, style: style.style, percent })
  }

  return differing
}

/** Every underline of the layer can be put back: its letters are found and the fonts say where it goes */
async function canUnderline(
  source: TextRunSource,
  runs: readonly SvgRun[],
  fonts: ReadonlyArray<{ family: string; style: string }>
): Promise<boolean> {
  if (!source.segments.some((segment) => segment.textDecoration === 'UNDERLINE')) return true
  if (!underlinesPlaceable(source.characters, source.segments, runs)) return false
  for (const { family, style } of fonts) {
    const probe = await probeFont({ family, style })
    if (probe === undefined || underlineBand(probe, family) === null) return false
  }
  return true
}

async function firstCovering(
  style: string,
  missing: readonly number[]
): Promise<FontProbe | undefined> {
  if (!fallbackCouldHave(missing)) return undefined
  for (const ref of fallbackFontsFor(style)) {
    const probe = await probeFont(ref)
    if (probe !== undefined && missingCodePoints(probe, missing).length === 0) return probe
  }
  return undefined
}

/** Joined scripts only replace Figma's drawing when they come out the same */
async function shapesDiffer(
  source: TextRunSource,
  runs: readonly SvgRun[]
): Promise<Reason | null> {
  if (!runs.some(({ text }) => needsShaping(text))) return null
  const fonts: RunFont[] = []
  for (const run of runs) {
    const { family, style, features } = styleForRun(
      source,
      run.fontWeight,
      run.italic,
      run.fontFamily,
      run.text
    )
    const probe = await probeFont({ family, style })
    if (probe === undefined) return { code: 'reject.shapeDiffers' }
    const missing = missingCodePoints(probe, codePointsOf([run]))
    const other = missing.length === 0 ? undefined : await firstCovering(style, missing)
    fonts.push({ probe, features, missing: new Set(missing), other })
  }
  return shapedProblem(source, runs, fonts)
}

async function canNumber(source: TextRunSource, runs: readonly SvgRun[]): Promise<boolean> {
  const markers = await markersOf(source, runs, (run) => {
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
    return probeFont({ family: style.family, style: style.style })
  })
  return markers !== null
}

export async function validateSources(
  sources: readonly TextRunSource[],
  available: readonly StoredFont[],
  options: { glyphFallback: boolean } = { glyphFallback: true },
  parseXml: ParseXml = domParse
): Promise<ValidationOutcome> {
  const outcome: ValidationOutcome = { eligible: [], rejected: [] }
  const differing = await findDifferingFonts(sources, parseXml)
  const unlike = await compareLooks(sources, parseXml)

  for (const source of sources) {
    let reason: Reason | null
    try {
      reason = await whyOutline(source, differing, unlike, available, options, parseXml)
    } catch (error) {
      // One layer that goes wrong must not take the rest of the page with it
      console.warn('[text] kept as a drawing', source.nodeId, error)
      reason = { code: 'reject.failed' }
    }
    if (reason === null) outcome.eligible.push(source.nodeId)
    else outcome.rejected.push({ nodeId: source.nodeId, reason })
  }

  return outcome
}

/** Why a layer has to stay a drawing, or null when it can become real text */
async function whyOutline(
  source: TextRunSource,
  differing: ReadonlyMap<string, { family: string; style: string; percent: number }>,
  unlike: ReadonlySet<string>,
  available: readonly StoredFont[],
  options: { glyphFallback: boolean },
  parseXml: ParseXml
): Promise<Reason | null> {
  const runs = parseSvgText(source.svg, parseXml)
  if (runs.length === 0) return { code: 'reject.svgEmpty' }
  if (isCutShort(source, runs)) return { code: 'reject.cutShort' }

  const styleOf = (run: SvgRun) =>
    styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
  const families = new Map<string, { family: string; style: string; codePoints: number[] }>()
  for (const run of runs) {
    const style = styleOf(run)
    const key = settingOf(style)
    const found = families.get(key)
    const points = codePointsOf([run])
    if (found === undefined) families.set(key, { ...style, codePoints: points })
    else found.codePoints.push(...points)
  }

  for (const [key, entry] of families) {
    const differs = differing.get(key)
    if (differs !== undefined) {
      return {
        code: 'font.metricsDiffer',
        params: { family: differs.family, style: differs.style, percent: differs.percent }
      }
    }
    const result = await checkCoverage(
      { family: entry.family, style: entry.style },
      [...new Set(entry.codePoints)],
      available,
      options
    )
    if (!result.ok) return result.reason
  }

  if (unlike.has(source.nodeId) || source.looks?.some((look) => looks.get(look) === false)) {
    const [{ family, style }] = families.values()
    return { code: 'font.looksDifferent', params: { family, style } }
  }
  await canDraw(runs, styleOf)
  if (!(await canUnderline(source, runs, [...families.values()])))
    return { code: 'reject.decorated' }
  if (!(await canNumber(source, runs))) return { code: 'reject.listNumber' }
  return shapesDiffer(source, runs)
}
