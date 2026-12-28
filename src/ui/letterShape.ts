import { Contour, flatten, LetterShape, PathStep, Point } from '../lib/listNumbers'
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
  if (!probe.hasGlyphForCodePoint(letter.codePointAt(0) ?? 0)) return null
  const glyph = probe.layout(letter).glyphs[0]
  const commands = (glyph?.path as unknown as { commands?: Command[] } | undefined)?.commands
  if (commands === undefined) return null
  return flatten(stepsOf(commands, 1 / probe.unitsPerEm))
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
