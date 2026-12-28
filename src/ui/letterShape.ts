import { Contour, flatten, LetterShape, NUMBER_FEATURES, PathStep, Point } from '../lib/listNumbers'
import { SvgRun } from '../lib/svgText'
import { FontProbe } from './fontkitAdapter'

type Command = { command: string; args: number[] }

const known = new WeakMap<FontProbe, LetterShape>()

/** The letters of a font file as outlines, to compare with what Figma drew */
export function letterShapeOf(probe: FontProbe): LetterShape {
  const found = known.get(probe)
  if (found !== undefined) return found
  const shape: LetterShape = (letter) => {
    try {
      return outline(probe, letter)
    } catch {
      return null
    }
  }
  known.set(probe, shape)
  return shape
}

function outline(probe: FontProbe, letter: string): Contour[] | null {
  if (![...letter].every((own) => probe.hasGlyphForCodePoint(own.codePointAt(0) ?? 0))) return null
  const { glyphs, positions } = probe.layout(letter, { ...NUMBER_FEATURES })
  const out: Contour[] = []
  let left = 0
  for (const [index, glyph] of glyphs.entries()) {
    const contours = contoursOfGlyph(glyph, probe.unitsPerEm)
    if (contours === null) return null
    const from = left + positions[index].xOffset / probe.unitsPerEm
    for (const contour of contours) out.push(contour.map(([x, y]): Point => [from + x, y]))
    left += positions[index].xAdvance / probe.unitsPerEm
  }
  return out
}

/** The outline of one glyph in em units, y pointing down */
export function contoursOfGlyph(glyph: { path: unknown }, unitsPerEm: number): Contour[] | null {
  const commands = (glyph.path as { commands?: Command[] } | undefined)?.commands
  if (commands === undefined) return null
  return flatten(stepsOf(commands, 1 / unitsPerEm))
}

function stepsOf(commands: readonly Command[], scale: number, x = 0, y = 0): PathStep[] {
  const steps: PathStep[] = []
  for (const { command, args } of commands) {
    if (command === 'closePath') continue
    const points: Point[] = []
    for (let i = 0; i + 1 < args.length; i += 2) {
      points.push([x + args[i] * scale, y - args[i + 1] * scale])
    }
    const type = command === 'moveTo' ? 'move' : command === 'lineTo' ? 'line' : 'curve'
    steps.push({ type, points })
  }
  return steps
}

/** A run of text as outlines, where Figma put it in its layer */
export function runOutline(
  probe: FontProbe,
  run: SvgRun,
  features: Readonly<Record<string, boolean>>
): Contour[] {
  const scale = run.fontSize / probe.unitsPerEm
  const { glyphs, positions } = probe.layout(run.text, { ...features })
  const out: Contour[] = []
  let pen = run.x
  glyphs.forEach((glyph, index) => {
    const { commands } = glyph.path as unknown as { commands: Command[] }
    const { xAdvance, xOffset, yOffset } = positions[index]
    out.push(...flatten(stepsOf(commands, scale, pen + xOffset * scale, run.y - yOffset * scale)))
    pen += xAdvance * scale + run.letterSpacing
  })
  return out
}
