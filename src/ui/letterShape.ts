import { Contour, flatten, LetterShape, PathStep, Point } from '../lib/listNumbers'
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
  const steps: PathStep[] = []
  for (const { command, args } of commands) {
    if (command === 'closePath') continue
    const points: Point[] = []
    for (let i = 0; i + 1 < args.length; i += 2) {
      points.push([args[i] / probe.unitsPerEm, -args[i + 1] / probe.unitsPerEm])
    }
    const type = command === 'moveTo' ? 'move' : command === 'lineTo' ? 'line' : 'curve'
    steps.push({ type, points })
  }
  return flatten(steps)
}
