import {
  beginText,
  endText,
  fill,
  PDFArray,
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  PDFRef,
  PDFString,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setCharacterSpacing,
  setFillingRgbColor,
  setFontAndSize,
  setGraphicsState,
  setTextMatrix
} from 'pdf-lib'

import { hasRtl } from '../lib/bidi'
import { catalogEntry } from '../lib/fontCatalog'
import { embeddingForbidden } from '../lib/fontFile'
import { matchFont } from '../lib/fontMatch'
import { featureKey, styleForRun } from '../lib/runStyle'
import { codePointsOf, parseSvgText, ParseXml, SvgRun } from '../lib/svgText'
import { fallbackFontsFor, splitByCoverage } from '../lib/glyphFallback'
import { isIgnorable } from '../lib/ignorable'
import { NUMBER_FEATURES } from '../lib/listNumbers'
import { needsShaping } from '../lib/shaping'
import { hasRtlListParagraph, startsParagraph } from '../lib/listMarker'
import { inReadingOrder } from '../lib/readingOrder'
import { LinkSpan, linkSpansForRun, locateRun } from '../lib/textLinks'
import { inkOffsets } from '../lib/textMetrics'
import {
  cutGaps,
  inkInBand,
  Interval,
  UnderlineBand,
  underlineBand,
  UnderlineSpan,
  underlineSpansForRun
} from '../lib/underline'
import { FontRef, PageTarget, Reason, StoredFont, TextRunSource } from '../lib/types'
import { createProbe, factsOf, FontProbe, pdfLibFontkit } from './fontkitAdapter'
import { encodeGlyph } from './glyphCodes'
import { layoutLetters, lettersPerGlyph } from './letterLayout'
import { Marker, markersOf } from './listMarkers'
import { decoration, labelled, PageTags } from './pdfTags'
import {
  endReadAs,
  isShaped,
  layoutPiece,
  placeLetters,
  ShapedPiece,
  shapedPieces,
  showGlyphs,
  splitPiece,
  startReadAs,
  textRise
} from './shapedText'

export type FontBytesLookup = (ref: FontRef) => Promise<Uint8Array | undefined>

export type DrawFallback = { nodeId: string; reason: Reason }

export type DrawSubstitution = { nodeId: string; family: string; chars: string[] }

/** A link to another page. The page may not be in the file yet, so it is pointed there at the end */
export type PageJump = { annotation: PDFRef; target: PageTarget }

export type DrawResult = {
  drawn: number
  fallbacks: DrawFallback[]
  substitutions: DrawSubstitution[]
  jumps?: PageJump[]
}

const parseXml = (svg: string): Document => new DOMParser().parseFromString(svg, 'image/svg+xml')

export class FontCache {
  private readonly embedded = new Map<string, PDFFont>()
  private readonly parsed = new Map<string, FontProbe>()

  constructor(
    private readonly document: PDFDocument,
    private readonly available: readonly StoredFont[],
    private readonly lookup: FontBytesLookup
  ) {
    document.registerFontkit(pdfLibFontkit())
  }

  async get(
    family: string,
    style: string,
    features: Readonly<Record<string, boolean>> = {}
  ): Promise<
    | {
        ok: true
        font: PDFFont
        probe: FontProbe
        covers: (codePoints: number[]) => number[]
      }
    | { ok: false; reason: Reason }
  > {
    const inCatalog = catalogEntry({ family, style }) !== undefined
    const match = matchFont({ family, style }, this.available)
    if (!inCatalog && !match.ok) return { ok: false, reason: match.reason }

    const ref = match.ok ? match.font : { family, style }
    const key = `${ref.family}\u0000${ref.style}\u0000${featureKey(features)}`
    const cached = this.embedded.get(key)
    if (cached !== undefined) {
      const probe = this.parsed.get(key)
      if (probe === undefined)
        return { ok: false, reason: { code: 'font.readFailed', params: { family, style } } }
      return { ok: true, font: cached, probe, covers: (points) => missingFrom(probe, points) }
    }

    const bytes = await this.lookup(ref)
    if (bytes === undefined)
      return { ok: false, reason: { code: 'font.readFailed', params: { family, style } } }

    try {
      const probe = createProbe(bytes)
      const facts = factsOf(probe)
      const forbidden = embeddingForbidden(facts)
      if (forbidden !== null) return { ok: false, reason: forbidden }
      const font = await this.document.embedFont(bytes, {
        subset: facts.noSubsetting !== true,
        features: { ...features }
      })
      this.embedded.set(key, font)
      this.parsed.set(key, probe)
      return { ok: true, font, probe, covers: (points) => missingFrom(probe, points) }
    } catch (error) {
      return {
        ok: false,
        reason: {
          code: 'font.embedFailed',
          params: { family, style, error: error instanceof Error ? error.message : String(error) }
        }
      }
    }
  }
}

function missingFrom(probe: FontProbe | undefined, codePoints: number[]): number[] {
  if (probe === undefined) return []
  return codePoints.filter((point) => !isIgnorable(point) && !probe.hasGlyphForCodePoint(point))
}

export type FontProvider = Pick<FontCache, 'get'>

export type DrawOptions = {
  links: boolean
  glyphFallback: boolean
  pageLinks?: Record<string, PageTarget>
}

export async function drawTextLayer(
  page: PDFPage,
  sources: readonly TextRunSource[],
  cache: FontProvider,
  parse: ParseXml = parseXml,
  options: DrawOptions = { links: true, glyphFallback: true },
  tags?: PageTags
): Promise<DrawResult> {
  const jumps: PageJump[] = []
  const result: DrawResult = { drawn: 0, fallbacks: [], substitutions: [], jumps }
  const pageHeight = page.getHeight()

  for (const source of sources) {
    const parsed = parseSvgText(source.svg, parse)
    const marked = await withMarkers(parsed, source, cache)
    if (marked.blocked !== null) {
      result.fallbacks.push({ nodeId: source.nodeId, reason: marked.blocked })
      continue
    }
    const runs = marked.runs
    if (runs.length === 0) {
      result.fallbacks.push({ nodeId: source.nodeId, reason: { code: 'reject.svgEmpty' } })
      continue
    }

    const planned: Array<{ run: SvgRun; chunks: DrawChunk[]; band: UnderlineBand | null }> = []
    const substituted = new Map<string, Set<string>>()
    let reason: Reason | null = null

    for (const run of runs) {
      const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
      const resolved = await cache.get(style.family, style.style, style.features)
      if (!resolved.ok) {
        reason = resolved.reason
        break
      }

      const band = underlineBand(resolved.probe, style.family)
      const missing = resolved.covers(codePointsOf([run]))
      if (missing.length === 0 && markerAnchorOf(run)?.edge === 'right') {
        const number = {
          text: run.text,
          start: 0,
          font: resolved.font,
          probe: resolved.probe,
          features: { ...style.features, ...NUMBER_FEATURES },
          shaped: { text: run.text, places: [...run.text].map((_, at) => at), rtl: false }
        }
        const plain = { ...run, letterSpacing: 0 }
        planned.push({ run: penPlaced(plain, [number]), chunks: [number], band })
        continue
      }
      const pieces = isShaped(run.text) ? shapedPieces(source.characters, run.text) : null
      if (missing.length === 0 && pieces !== null) {
        const chunks = pieces.map((piece) => ({
          text: piece.text,
          start: 0,
          font: resolved.font,
          probe: resolved.probe,
          features: style.features,
          shaped: piece
        }))
        planned.push({ run, chunks, band })
        continue
      }
      if (missing.length === 0) {
        const solo = [
          {
            text: run.text,
            start: 0,
            font: resolved.font,
            probe: resolved.probe,
            features: style.features
          }
        ]
        planned.push({ run: penPlaced(run, solo), chunks: solo, band })
        continue
      }

      const fallback = options.glyphFallback
        ? await firstCovering(cache, style.style, missing)
        : null
      if (fallback === null) {
        reason = {
          code: 'font.missingGlyphs',
          params: {
            count: missing.length,
            sample: missing
              .slice(0, 6)
              .map((point) => String.fromCodePoint(point))
              .join('')
          }
        }
        break
      }
      const chars = substituted.get(fallback.family) ?? new Set<string>()
      for (const point of missing) chars.add(String.fromCodePoint(point))
      substituted.set(fallback.family, chars)

      const missingSet = new Set(missing)
      if (pieces !== null) {
        const chunks = pieces.flatMap((whole) =>
          splitPiece(whole, missingSet).map(({ piece, fallback: other }) => ({
            text: piece.text,
            start: 0,
            font: other ? fallback.font : resolved.font,
            probe: other ? fallback.probe : resolved.probe,
            features: other ? {} : style.features,
            shaped: piece
          }))
        )
        planned.push({ run, chunks, band })
        continue
      }
      let at = 0
      const chunks = splitByCoverage(run.text, missingSet).map((chunk) => {
        const start = at
        at += [...chunk.text].length
        return {
          text: chunk.text,
          start,
          font: chunk.fallback ? fallback.font : resolved.font,
          probe: chunk.fallback ? fallback.probe : resolved.probe,
          features: chunk.fallback ? {} : style.features
        }
      })
      planned.push({ run: penPlaced(run, chunks), chunks, band })
    }

    if (reason !== null) {
      result.fallbacks.push({ nodeId: source.nodeId, reason })
      continue
    }
    for (const [family, chars] of substituted) {
      result.substitutions.push({ nodeId: source.nodeId, family, chars: [...chars] })
    }

    // Drawn in reading order, so that copied text and screen readers get the words in the right order
    const placed = inReadingOrder(
      planned.map(({ run, chunks, band }) => ({ run, chunks, band, x: run.x, y: run.y }))
    ).map((item) => {
      const mark = tags === undefined ? null : tags.mark()
      const letters = drawRun(page, item.run, source.offset, pageHeight, item.chunks, mark)
      return { ...item, mark, ...letters }
    })

    let linkCursor = 0
    let underlineCursor = 0
    let textCursor = 0
    let afterMarker = false
    placed.forEach(({ run, chunks, band, mark, positions, cells }, index) => {
      if (markerAnchorOf(run) !== undefined) {
        tags?.startBlock(source.order)
        tags?.add('Span', mark, `${run.text} `)
        afterMarker = true
        return
      }

      const lines = underlineSpansForRun(
        source.characters,
        underlineCursor,
        run.text,
        source.segments
      )
      underlineCursor = lines.next
      const endsLine = placed[index + 1]?.y !== run.y
      if (band !== null) {
        for (const span of lines.spans) {
          const bars = underlineBars(run, chunks, positions, span, band, endsLine)
          drawUnderline(page, run, source.offset, pageHeight, bars, band)
        }
      }

      const links = options.links
        ? linkSpansForRun(source.characters, linkCursor, run.text, source.segments)
        : { spans: [], next: linkCursor }
      linkCursor = links.next
      const spans = links.spans.filter(
        (span) => span.node !== true || options.pageLinks?.[span.url] !== undefined
      )
      const annotations = spans.map((span) => {
        const target = span.node === true ? options.pageLinks?.[span.url] : undefined
        const link = addLink(page, run, source.offset, pageHeight, positions, cells, span, target)
        if (link !== undefined && target !== undefined) jumps.push({ annotation: link, target })
        return link
      })
      if (tags === undefined) return

      const located = locateRun(source.characters, textCursor, run.text)
      const starts = located !== null && startsParagraph(source.characters, located.start)
      if ((starts && !afterMarker) || index === 0) tags.startBlock(source.order)
      const from = starts ? located.start : textCursor
      const text =
        located === null
          ? undefined
          : source.characters.slice(from, located.end).replace(/[\r\n\u2028\u2029]+/g, ' ')
      if (located !== null) textCursor = located.end
      afterMarker = false

      const [link] = spans
      const whole = link !== undefined && link.start === 0 && link.end >= run.text.trimEnd().length
      // Readers turn a right-to-left line around, and some then can't match it with a copy of its text
      const copy = hasRtl(run.text) ? undefined : text
      tags.add(whole ? 'Link' : 'Span', mark, copy, whole ? annotations[0] : undefined)
      if (whole) return
      for (const annotation of annotations) {
        if (annotation !== undefined) tags.add('Link', null, undefined, annotation)
      }
    })
    result.drawn += 1
  }

  return result
}

function addLink(
  page: PDFPage,
  run: SvgRun,
  offset: { x: number; y: number },
  pageHeight: number,
  positions: readonly number[],
  cells: readonly Interval[],
  span: LinkSpan,
  target?: PageTarget
): PDFRef | undefined {
  const size = run.fontSize
  // Right-to-left letters are not in the order of the page: take everything the link covers
  const covered = cells.slice(span.start, span.end)
  const x0 =
    covered.length > 0
      ? Math.min(...covered.map(({ from }) => from))
      : (positions[span.start] ?? positions[0] ?? offset.x + run.x)
  const x1 =
    covered.length > 0
      ? Math.max(...covered.map(({ to }) => to))
      : (positions[span.end] ?? positions[positions.length - 1] ?? x0)
  if (x1 <= x0) return undefined
  const baseline = pageHeight - snappedBaseline(offset, run)
  const context = page.doc.context
  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x0, baseline - size * 0.25, x1, baseline + size * 0.9],
    Border: [0, 0, 0],
    ...(target === undefined
      ? {
          Contents: PDFHexString.fromText(span.url),
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(span.url) }
        }
      : {})
  })
  const ref = context.register(annot)
  page.node.addAnnot(ref)
  return ref
}

/** The pieces of one underline in page coordinates, gaps cut */
function underlineBars(
  run: SvgRun,
  chunks: readonly DrawChunk[],
  positions: readonly number[],
  span: UnderlineSpan,
  band: UnderlineBand,
  endsLine: boolean
): Interval[] {
  let end = span.end
  let trailing = 0
  if (endsLine && end === run.text.length) {
    // A space left hanging where the line wraps is not underlined
    while (end > span.start && /\s/u.test(run.text[end - 1])) end -= 1
    // Figma puts no letter spacing after the last letter of a line, drawRun does
    if (end === run.text.length) trailing = run.letterSpacing
  }
  if (end <= span.start) return []

  const whole = { from: positions[span.start], to: positions[end] - trailing }
  if (!span.skipInk) return cutGaps(whole, [])

  const clearance = band.thickness * run.fontSize
  const gaps = inkCrossings(run, chunks, positions, band).map((ink) => ({
    from: ink.from - clearance,
    to: ink.to + clearance
  }))
  return cutGaps(whole, gaps)
}

/** Where the glyphs of a run cross the underline, in page coordinates */
function inkCrossings(
  run: SvgRun,
  chunks: readonly DrawChunk[],
  positions: readonly number[],
  band: UnderlineBand
): Interval[] {
  const crossings: Interval[] = []
  let unit = 0
  for (const chunk of chunks) {
    const plan = planChunk(chunk, run.fontSize)
    const upem = chunk.probe.unitsPerEm
    const steps =
      plan.letters === null
        ? null
        : stepsThrough(chunk, plan, plan.letters, run.gaps ?? [], run.letterSpacing)
    let pen = chunk.left ?? positions[unit]
    plan.layout.glyphs.forEach((glyph, index) => {
      pen += steps?.[index].before ?? 0
      const { xAdvance, xOffset } = plan.layout.positions[index]
      const ink = inkInBand(
        glyph.path.commands,
        -(band.top + band.thickness) * upem,
        -band.top * upem
      )
      if (ink !== null) {
        crossings.push({
          from: pen + (ink.from + xOffset) * plan.scale,
          to: pen + (ink.to + xOffset) * plan.scale
        })
      }
      if (steps !== null) pen += steps[index].advance
      else if (chunk.shaped !== undefined) pen += xAdvance * plan.scale
      else pen += glyph.advanceWidth * plan.scale + run.letterSpacing
    })
    unit += chunk.text.length
  }
  return crossings
}

function drawUnderline(
  page: PDFPage,
  run: SvgRun,
  offset: { x: number; y: number },
  pageHeight: number,
  bars: readonly Interval[],
  band: UnderlineBand
): void {
  if (bars.length === 0) return
  const thickness = band.thickness * run.fontSize
  const bottom = pageHeight - snappedBaseline(offset, run) - band.top * run.fontSize - thickness
  page.pushOperators(
    ...decoration([
      pushGraphicsState(),
      ...opacityOperators(page, run),
      setFillingRgbColor(run.fill.r, run.fill.g, run.fill.b),
      ...bars.map(({ from, to }) => rectangle(from, bottom, to - from, thickness)),
      fill(),
      popGraphicsState()
    ])
  )
}

async function firstCovering(
  cache: FontProvider,
  style: string,
  missing: readonly number[]
): Promise<{ family: string; font: PDFFont; probe: FontProbe } | null> {
  for (const ref of fallbackFontsFor(style)) {
    const resolved = await cache.get(ref.family, ref.style)
    if (resolved.ok && resolved.covers([...missing]).length === 0) {
      return { family: ref.family, font: resolved.font, probe: resolved.probe }
    }
  }
  return null
}

type DrawChunk = {
  text: string
  start: number
  font: PDFFont
  probe: FontProbe
  features: Readonly<Record<string, boolean>>
  /** Set for joined scripts and right-to-left text, where glyphs don't match letters one to one */
  shaped?: ShapedPiece
  /** Where the piece starts on the page, known once it is drawn */
  left?: number
}

type ChunkPlan = {
  chars: string[]
  layout: ReturnType<FontProbe['layout']>
  /** The letters each glyph stands for. Null when the font doesn't say, and for joined scripts */
  letters: string[][] | null
  scale: number
}

function planChunk(chunk: DrawChunk, size: number): ChunkPlan {
  const chars = [...chunk.text]
  const scale = size / chunk.probe.unitsPerEm
  if (chunk.shaped !== undefined) {
    const layout = layoutPiece(chunk.probe, chunk.shaped, chunk.features)
    return { chars, layout, letters: null, scale }
  }
  const layout = layoutLetters(chunk.probe, chunk.text, chunk.features)
  return { chars, layout, letters: lettersPerGlyph(layout, chars), scale }
}

type Step = {
  /** Room for letter spacing that Figma adds for characters without a shape, in points */
  before: number
  /** From the start of the glyph to the start of the next one, in points */
  advance: number
}

/** How far each glyph of a chunk moves the pen */
function stepsThrough(
  chunk: DrawChunk,
  plan: ChunkPlan,
  letters: readonly string[][],
  gaps: readonly number[],
  spacing: number
): Step[] {
  let point = chunk.start
  return letters.map((group, index) => {
    let hidden = 0
    for (let own = 0; own < group.length; own += 1) hidden += gaps[point + own] ?? 0
    point += group.length
    const last = index === letters.length - 1
    const advance = last
      ? plan.layout.glyphs[index].advanceWidth
      : plan.layout.positions[index].xAdvance
    // A dot that belongs to the letter before it gets no spacing of its own
    return {
      before: spacing * hidden,
      advance: advance * plan.scale + (group.length > 0 ? spacing : 0)
    }
  })
}

const fontKeys = new WeakMap<PDFPage, Map<PDFFont, PDFName>>()
function fontKeyFor(page: PDFPage, font: PDFFont): PDFName {
  let keys = fontKeys.get(page)
  if (keys === undefined) {
    keys = new Map()
    fontKeys.set(page, keys)
  }
  let key = keys.get(font)
  if (key === undefined) {
    key = page.node.newFontDictionary(font.name, font.ref)
    keys.set(font, key)
  }
  return key
}

function snappedBaseline(offset: { x: number; y: number }, run: SvgRun): number {
  return Math.round(offset.y + run.y)
}

function opacityOperators(page: PDFPage, run: SvgRun): PDFOperator[] {
  if (run.opacity >= 1) return []
  const state = page.node.newExtGState(
    'GS',
    page.doc.context.obj({ Type: 'ExtGState', ca: run.opacity, CA: run.opacity })
  )
  return [setGraphicsState(state)]
}

function drawRun(
  page: PDFPage,
  run: SvgRun,
  offset: { x: number; y: number },
  pageHeight: number,
  chunks: readonly DrawChunk[],
  mark: number | null
): { positions: number[]; cells: Interval[] } {
  const startX = offset.x + run.x
  const y = pageHeight - snappedBaseline(offset, run)
  const size = run.fontSize
  const spacing = run.letterSpacing
  const gaps = run.gaps ?? []
  const totalPoints = [...run.text].length
  const positions = new Array<number>(run.text.length + 1).fill(startX)
  const cells: Interval[] = []

  const ops: PDFOperator[] = [pushGraphicsState(), ...opacityOperators(page, run)]
  ops.push(setFillingRgbColor(run.fill.r, run.fill.g, run.fill.b))

  let x = startX
  let unit = 0
  for (const chunk of chunks) {
    const plan = planChunk(chunk, size)
    // Joined letters have no room between them, and their marks would drift
    const joined = chunk.shaped !== undefined && needsShaping(chunk.text)
    if (spacing !== 0) ops.push(setCharacterSpacing(joined ? 0 : spacing))
    if (chunk.shaped !== undefined) {
      ops.push(
        beginText(),
        setFontAndSize(fontKeyFor(page, chunk.font), size),
        setTextMatrix(1, 0, 0, 1, x, y),
        ...showGlyphs(page, chunk.font, plan.layout, chunk.shaped, chunk.probe.unitsPerEm, size),
        endText()
      )
      const width =
        plan.scale * plan.layout.positions.reduce((sum, { xAdvance }) => sum + xAdvance, 0)
      placeLetters(cells, chunk.shaped, x, width)
      chunk.left = x
      x += width
      continue
    }
    ops.push(
      beginText(),
      setFontAndSize(fontKeyFor(page, chunk.font), size),
      setTextMatrix(1, 0, 0, 1, x, y),
      ...showLetters(page, chunk, plan, gaps, spacing, size),
      endText()
    )

    chunk.left = x
    if (plan.letters !== null) {
      const steps = stepsThrough(chunk, plan, plan.letters, gaps, spacing)
      plan.letters.forEach((letters, index) => {
        const { before, advance } = steps[index]
        x += before
        letters.forEach((char, place) => {
          const at = x + (advance * place) / letters.length
          for (let u = 0; u < char.length; u += 1) positions[unit + u] = at
          unit += char.length
        })
        x += advance
      })
    } else {
      let hidden = 0
      for (let index = 0; index < plan.chars.length; index += 1)
        hidden += gaps[chunk.start + index] ?? 0
      x += spacing * hidden
      const width = chunk.font.widthOfTextAtSize(chunk.text, size) + spacing * plan.chars.length
      plan.chars.forEach((char, index) => {
        const at = x + (width * index) / plan.chars.length
        for (let u = 0; u < char.length; u += 1) positions[unit + u] = at
        unit += char.length
      })
      x += width
    }
    if (chunk.start + plan.chars.length === totalPoints) x += spacing * (gaps[totalPoints] ?? 0)
  }
  positions[run.text.length] = x
  cells.forEach(({ from }, index) => {
    positions[index] = from
  })

  ops.push(popGraphicsState())
  page.pushOperators(...labelled(mark, ops))
  return { positions, cells }
}

/** Shows the glyphs of a line where Figma puts them: with kerning, and marks above or below their letter */
function showLetters(
  page: PDFPage,
  chunk: DrawChunk,
  plan: ChunkPlan,
  gaps: readonly number[],
  letterSpacing: number,
  size: number
): PDFOperator[] {
  const { context } = page.doc
  const perPoint = 1000 / size
  const perUnit = 1000 / chunk.probe.unitsPerEm
  const operators: PDFOperator[] = []
  let array = PDFArray.withContext(context)
  const back = (amount: number): void => {
    const rounded = Math.round(amount)
    if (rounded !== 0) array.push(PDFNumber.of(rounded))
  }
  const flush = (): void => {
    if (array.size() > 0) operators.push(PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [array]))
    array = PDFArray.withContext(context)
  }

  if (plan.letters === null) {
    let hidden = 0
    for (let i = 0; i < plan.chars.length; i += 1) hidden += gaps[chunk.start + i] ?? 0
    back(-letterSpacing * hidden * perPoint)
    array.push(chunk.font.encodeText(chunk.text))
    flush()
    return operators
  }

  const { glyphs, positions } = plan.layout
  const steps = stepsThrough(chunk, plan, plan.letters, gaps, letterSpacing)
  let rise = 0
  plan.letters.forEach((letters, index) => {
    const { xAdvance, xOffset, yOffset } = positions[index]
    if (yOffset !== rise) {
      flush()
      operators.push(textRise(yOffset * plan.scale))
      rise = yOffset
    }
    // The dot of a letter that was taken apart has no letter of its own, so the two are read as one
    const apart = plan.letters?.[index + 1]?.length === 0
    if (apart && letters.length > 0) {
      flush()
      operators.push(startReadAs(letters.join('')))
    }
    back(-steps[index].before * perPoint)
    back(-xOffset * perUnit)
    array.push(PDFHexString.of(encodeGlyph(chunk.font, glyphs[index], letters.join(''))))
    back(xOffset * perUnit)
    if (index < glyphs.length - 1) {
      back((glyphs[index].advanceWidth - xAdvance) * perUnit)
      if (letters.length === 0) back(letterSpacing * perPoint)
    }
    if (letters.length === 0 && !apart && index > 0) {
      flush()
      operators.push(endReadAs())
    }
  })
  flush()
  if (rise !== 0) operators.push(textRise(0))
  return operators
}

function penPlaced(run: SvgRun, chunks: readonly DrawChunk[]): SvgRun {
  const anchor = markerAnchorOf(run)
  if (anchor === undefined) return run
  const probe = chunks[0]?.probe
  if (probe === undefined) return run
  let ink = null
  try {
    const layout = probe.layout(run.text, { ...chunks[0].features })
    ink = inkOffsets(layout, probe.unitsPerEm, run.fontSize, run.letterSpacing)
  } catch {
    ink = null
  }
  if (ink === null) return run
  const at = anchor.edge === 'center' ? (ink.left + ink.right) / 2 : ink.right
  return { ...run, x: anchor.x - at }
}

type MarkerAnchor = { edge: 'center' | 'right'; x: number }

function markerAnchorOf(run: SvgRun): MarkerAnchor | undefined {
  return (run as SvgRun & { markerAnchor?: MarkerAnchor }).markerAnchor
}

async function withMarkers(
  runs: readonly SvgRun[],
  source: TextRunSource,
  cache: FontProvider
): Promise<{ runs: SvgRun[]; blocked: Reason | null }> {
  if (hasRtlListParagraph(source.characters, source.segments)) {
    return { runs: [...runs], blocked: { code: 'reject.list' } }
  }

  const plans = await markersOf(source, runs, async (run) => {
    const style = styleForRun(source, run.fontWeight, run.italic, run.fontFamily, run.text)
    const font = await cache.get(style.family, style.style, style.features)
    return font.ok ? font.probe : undefined
  })
  if (plans === null) return { runs: [...runs], blocked: { code: 'reject.listNumber' } }
  if (plans.length === 0) return { runs: [...runs], blocked: null }

  const out: SvgRun[] = []
  const byRun = new Map<number, Marker>()
  for (const plan of plans) byRun.set(plan.runIndex, plan)

  runs.forEach((run, index) => {
    const plan = byRun.get(index)
    if (plan !== undefined) {
      out.push({
        ...run,
        text: plan.text,
        x: plan.x,
        markerAnchor: { edge: plan.edge, x: plan.x },
        gaps: undefined
      } as SvgRun)
    }
    out.push(run)
  })
  return { runs: out, blocked: null }
}
