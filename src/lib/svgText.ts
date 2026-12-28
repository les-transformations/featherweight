import { isIgnorable, splitIgnorable, stripIgnorable } from './ignorable'

export type RGB = { r: number; g: number; b: number }

export type SvgRun = {
  text: string
  x: number
  y: number
  fontFamily: string
  fontWeight: number
  italic: boolean
  fontSize: number
  letterSpacing: number
  gaps?: number[]
  fill: RGB
  opacity: number
}

export type ParseXml = (svg: string) => Document

const DEFAULT_FILL: RGB = { r: 0, g: 0, b: 0 }
const DEFAULT_SIZE = 16

const LINE_BREAKS = /[\r\n\u2028\u2029]/g

export function stripLineBreaks(text: string): string {
  return text.replace(LINE_BREAKS, '')
}

export function normalizeText(text: string): string {
  return stripIgnorable(stripLineBreaks(text)).normalize('NFC')
}

function normalizeRun(text: string): { text: string; gaps: number[] } {
  return splitIgnorable(stripLineBreaks(text).normalize('NFC'))
}

export function parseSvgText(svg: string, parseXml: ParseXml): SvgRun[] {
  const runs: SvgRun[] = []

  let document: Document
  try {
    document = parseXml(svg)
  } catch {
    return runs
  }

  const texts = document.getElementsByTagName('text')

  for (let index = 0; index < texts.length; index += 1) {
    const textElement = texts[index]
    const own = readStyle(textElement, {
      fontFamily: '',
      fontWeight: 400,
      italic: false,
      fontSize: DEFAULT_SIZE,
      letterSpacing: 0,
      fill: DEFAULT_FILL,
      opacity: 1
    })
    const base = { ...own, opacity: clamp01(own.opacity * ancestorOpacity(textElement)) }

    const spans = textElement.getElementsByTagName('tspan')

    if (spans.length === 0) {
      const content = normalizeRun(textElement.textContent ?? '')
      if (content.text !== '') {
        runs.push({
          ...base,
          text: content.text,
          gaps: content.gaps,
          x: readNumber(textElement, 'x', 0),
          y: readNumber(textElement, 'y', 0)
        })
      }
      continue
    }

    for (let spanIndex = 0; spanIndex < spans.length; spanIndex += 1) {
      const span = spans[spanIndex]
      const content = normalizeRun(span.textContent ?? '')
      if (content.text === '') continue

      const style = readStyle(span, base)
      runs.push({
        ...style,
        text: content.text,
        gaps: content.gaps,
        x: readNumber(span, 'x', readNumber(textElement, 'x', 0)),
        y: readNumber(span, 'y', readNumber(textElement, 'y', 0))
      })
    }
  }

  return runs
}

type Style = Omit<SvgRun, 'text' | 'x' | 'y'>

function ancestorOpacity(element: Element): number {
  let value = 1
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const raw = parent.getAttribute('opacity')
    if (raw === null) continue
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) value *= clamp01(parsed)
  }
  return value
}

function readStyle(element: Element, inherited: Style): Style {
  const fontSize = readNumber(element, 'font-size', inherited.fontSize)
  const weightRaw = element.getAttribute('font-weight')
  const styleRaw = element.getAttribute('font-style')
  const fillRaw = element.getAttribute('fill')
  const opacityRaw = element.getAttribute('fill-opacity') ?? element.getAttribute('opacity')

  return {
    fontFamily: element.getAttribute('font-family') ?? inherited.fontFamily,
    fontWeight: weightRaw === null ? inherited.fontWeight : parseWeight(weightRaw),
    italic: styleRaw === null ? inherited.italic : styleRaw !== 'normal',
    fontSize,
    letterSpacing: parseLetterSpacing(
      element.getAttribute('letter-spacing'),
      fontSize,
      inherited.letterSpacing
    ),
    fill: fillRaw === null ? inherited.fill : (parseColor(fillRaw) ?? inherited.fill),
    opacity: opacityRaw === null ? inherited.opacity : clamp01(Number(opacityRaw))
  }
}

function readNumber(element: Element, name: string, fallback: number): number {
  const raw = element.getAttribute(name)
  if (raw === null) return fallback
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) ? value : fallback
}

export function parseWeight(raw: string): number {
  const numeric = Number.parseInt(raw, 10)
  if (Number.isFinite(numeric)) return numeric
  if (raw === 'bold') return 700
  if (raw === 'normal') return 400
  return 400
}

export function parseLetterSpacing(raw: string | null, fontSize: number, fallback: number): number {
  if (raw === null) return fallback

  const value = Number.parseFloat(raw)
  if (!Number.isFinite(value)) return fallback

  if (raw.trim().endsWith('em')) return value * fontSize
  return value
}

const NAMED_COLORS: Record<string, RGB> = {
  black: { r: 0, g: 0, b: 0 },
  white: { r: 1, g: 1, b: 1 }
}

export function parseColor(raw: string): RGB | null {
  const value = raw.trim().toLowerCase()
  if (value === 'none' || value === 'transparent') return null

  const named = NAMED_COLORS[value]
  if (named !== undefined) return named

  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (hex !== null) {
    const digits = hex[1]
    const full =
      digits.length === 3
        ? digits
            .split('')
            .map((digit) => digit + digit)
            .join('')
        : digits
    return {
      r: Number.parseInt(full.slice(0, 2), 16) / 255,
      g: Number.parseInt(full.slice(2, 4), 16) / 255,
      b: Number.parseInt(full.slice(4, 6), 16) / 255
    }
  }

  const rgb = value.match(/^rgba?\(([^)]+)\)$/)
  if (rgb !== null) {
    const parts = rgb[1].split(',').map((part) => Number.parseFloat(part))
    if (parts.length >= 3 && parts.slice(0, 3).every((part) => Number.isFinite(part))) {
      return { r: parts[0] / 255, g: parts[1] / 255, b: parts[2] / 255 }
    }
  }

  return null
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(1, Math.max(0, value))
}

export function codePointsOf(runs: readonly SvgRun[]): number[] {
  const set = new Set<number>()
  for (const run of runs) {
    for (const char of run.text) {
      const code = char.codePointAt(0)
      if (code !== undefined && !isIgnorable(code)) set.add(code)
    }
  }
  return [...set]
}
