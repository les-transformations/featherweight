import { describe, expect, it } from 'vitest'

import { TextSegment } from '../src/lib/types'
import { isOffPage, screenTextNode, withoutBlankFonts } from '../src/main/text'

const MIXED = Symbol('mixed')
Object.assign(globalThis, { figma: { mixed: MIXED } })

type Paint = { type: string; visible?: boolean; color?: { r: number; g: number; b: number } }

type Segment = {
  fills?: Paint[]
  openTypeFeatures?: Record<string, boolean>
  listOptions?: { type: 'ORDERED' | 'UNORDERED' | 'NONE' }
}

type Box = { x: number; y: number; width: number; height: number }

type FakeParent = {
  type: string
  parent: FakeParent | null
  children: unknown[]
  opacity?: number
  blendMode?: string
  effects?: Array<{ type: string; visible?: boolean }>
  fills?: Array<{ visible?: boolean }>
  clipsContent?: boolean
  absoluteBoundingBox?: Box | null
}

const page: FakeParent = { type: 'PAGE', parent: null, children: [] }

function frame(overrides: Partial<FakeParent> = {}, parent: FakeParent | null = page): FakeParent {
  return {
    type: 'FRAME',
    parent,
    children: [],
    opacity: 1,
    blendMode: 'PASS_THROUGH',
    effects: [],
    fills: [{ visible: true }],
    clipsContent: false,
    absoluteBoundingBox: { x: 0, y: 0, width: 1000, height: 1000 },
    ...overrides
  }
}

function fakeText(segments: Segment[], overrides: Record<string, unknown> = {}): TextNode {
  return {
    visible: true,
    characters: '1st, 2nd',
    absoluteTransform: [
      [1, 0, 0],
      [0, 1, 0]
    ],
    fills: [{ type: 'SOLID', visible: true, color: { r: 0, g: 0, b: 0 } }],
    strokes: [],
    effects: [],
    textDecoration: 'NONE',
    isMask: false,
    blendMode: 'PASS_THROUGH',
    opacity: 1,
    parent: null,
    absoluteRenderBounds: null,
    absoluteBoundingBox: { x: 10, y: 10, width: 100, height: 20 },
    getStyledTextSegments: () => segments,
    ...overrides
  } as unknown as TextNode
}

describe('screenTextNode: superscript and lists', () => {
  it('an ordinary segment passes', () => {
    const node = fakeText([{ openTypeFeatures: { LIGA: true }, listOptions: { type: 'NONE' } }])
    expect(screenTextNode(node)).toEqual({ ok: true })
  })

  it('stays outlined when any segment has SUPS or SUBS on', () => {
    expect(screenTextNode(fakeText([{ openTypeFeatures: { SUPS: true } }]))).toEqual({
      ok: false,
      reason: { code: 'reject.superscript' }
    })
    expect(
      screenTextNode(
        fakeText([{ openTypeFeatures: { LIGA: true } }, { openTypeFeatures: { SUBS: true } }])
      )
    ).toEqual({ ok: false, reason: { code: 'reject.superscript' } })
    expect(screenTextNode(fakeText([{ openTypeFeatures: { SUPS: false } }]))).toEqual({ ok: true })
  })

  it('lists pass, because we draw the markers (lib/listMarker)', () => {
    expect(screenTextNode(fakeText([{ listOptions: { type: 'ORDERED' } }]))).toEqual({ ok: true })
    expect(
      screenTextNode(
        fakeText([{ listOptions: { type: 'NONE' } }, { listOptions: { type: 'UNORDERED' } }])
      )
    ).toEqual({ ok: true })
  })

  it('old API answers without openTypeFeatures or listOptions pass', () => {
    expect(screenTextNode(fakeText([{}]))).toEqual({ ok: true })
  })
})

describe('screenTextNode — mixed fills', () => {
  const solid = (r: number): Paint => ({ type: 'SOLID', visible: true, color: { r, g: 0, b: 0 } })
  const mixed = (...fills: Paint[][]): TextNode =>
    fakeText(
      fills.map((paints) => ({ fills: paints })),
      { fills: MIXED }
    )

  it('several solid colours in one layer pass', () => {
    expect(screenTextNode(mixed([solid(0)], [solid(1)]))).toEqual({ ok: true })
  })

  it('one gradient, hidden or missing fill among them keeps the whole layer outlined', () => {
    expect(screenTextNode(mixed([solid(0)], [{ type: 'GRADIENT_LINEAR' }]))).toEqual({
      ok: false,
      reason: { code: 'reject.nonSolidFill' }
    })
    expect(screenTextNode(mixed([solid(0)], [{ ...solid(1), visible: false }]))).toEqual({
      ok: false,
      reason: { code: 'reject.nonSolidFill' }
    })
    expect(screenTextNode(mixed([solid(0)], []))).toEqual({
      ok: false,
      reason: { code: 'reject.noFill' }
    })
  })
})

describe('screenTextNode — underlines', () => {
  const auto = {
    textDecorationStyle: 'SOLID',
    textDecorationOffset: { unit: 'AUTO' },
    textDecorationThickness: { unit: 'AUTO' },
    textDecorationColor: { value: 'AUTO' }
  }
  const none = { textDecoration: 'NONE' }
  const verdict = (...segments: Array<Record<string, unknown>>) =>
    screenTextNode(fakeText(segments as Segment[], { textDecoration: MIXED }))

  it('a plain underline passes, on the whole layer or on part of it', () => {
    expect(verdict({ textDecoration: 'UNDERLINE', ...auto })).toEqual({ ok: true })
    expect(verdict(none, { textDecoration: 'UNDERLINE', ...auto }, none)).toEqual({ ok: true })
  })

  it('strikethrough and customised underlines stay outlined', () => {
    const rejected = { ok: false, reason: { code: 'reject.decorated' } }
    expect(verdict(none, { textDecoration: 'STRIKETHROUGH' })).toEqual(rejected)
    for (const custom of [
      { textDecorationStyle: 'WAVY' },
      { textDecorationOffset: { unit: 'PIXELS', value: 2 } },
      { textDecorationThickness: { unit: 'PERCENT', value: 10 } },
      { textDecorationColor: { value: { type: 'SOLID', color: { r: 1, g: 0, b: 0 } } } }
    ]) {
      expect(verdict({ textDecoration: 'UNDERLINE', ...auto, ...custom })).toEqual(rejected)
    }
  })
})

describe('screenTextNode: compositing', () => {
  const plain: Segment[] = [{ listOptions: { type: 'NONE' } }]
  const code = (node: TextNode, root?: FakeParent): string | null => {
    const verdict = screenTextNode(node, root as unknown as BaseNode)
    return verdict.ok ? null : verdict.reason.code
  }

  it('text used as a mask or with a blend mode stays outlined', () => {
    expect(code(fakeText(plain, { isMask: true }))).toBe('reject.mask')
    expect(code(fakeText(plain, { blendMode: 'MULTIPLY' }))).toBe('reject.blend')
    expect(code(fakeText(plain, { blendMode: 'NORMAL' }))).toBeNull()
  })

  it("the node's own opacity passes, because the SVG carries it", () => {
    expect(code(fakeText(plain, { opacity: 0.6 }))).toBeNull()
  })

  it('stays outlined inside a translucent, blended or masked parent', () => {
    expect(code(fakeText(plain, { parent: frame({ opacity: 0.5 }) }))).toBe('reject.translucent')
    expect(code(fakeText(plain, { parent: frame({ blendMode: 'MULTIPLY' }) }))).toBe('reject.blend')
    const masked = frame({ children: [{ isMask: true }] })
    expect(code(fakeText(plain, { parent: masked }))).toBe('reject.mask')
  })

  it('parent effects: only blur and unfilled shadows block', () => {
    const blurred = frame({ effects: [{ type: 'LAYER_BLUR' }] })
    expect(code(fakeText(plain, { parent: blurred }))).toBe('reject.parentEffects')
    const card = frame({ effects: [{ type: 'DROP_SHADOW' }], fills: [{ visible: true }] })
    expect(code(fakeText(plain, { parent: card }))).toBeNull()
    const bare = frame({ effects: [{ type: 'DROP_SHADOW' }], fills: [] })
    expect(code(fakeText(plain, { parent: bare }))).toBe('reject.parentEffects')
    const backdrop = frame({ effects: [{ type: 'BACKGROUND_BLUR' }], fills: [] })
    expect(code(fakeText(plain, { parent: backdrop }))).toBeNull()
    const hiddenBlur = frame({ effects: [{ type: 'LAYER_BLUR', visible: false }] })
    expect(code(fakeText(plain, { parent: hiddenBlur }))).toBeNull()
  })

  it('letters outside a clipping frame stay outlined, letters inside pass', () => {
    const tight = frame({
      clipsContent: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 50, height: 50 }
    })
    expect(code(fakeText(plain, { parent: tight }))).toBe('reject.clipped')
    const roomy = frame({
      clipsContent: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 500, height: 50 }
    })
    expect(code(fakeText(plain, { parent: roomy }))).toBeNull()
    const open = frame({
      clipsContent: false,
      absoluteBoundingBox: { x: 0, y: 0, width: 50, height: 50 }
    })
    expect(code(fakeText(plain, { parent: open }))).toBeNull()
  })

  it('text cut off by its frame stays a drawing, so that the hidden part does not show', () => {
    // Figma reports the ink of cut-off text up to the edge of the frame only
    const stage = frame({
      clipsContent: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 150, height: 50 }
    })
    const text = (overrides: Record<string, unknown>): TextNode =>
      fakeText(plain, { parent: stage, textAutoResize: 'WIDTH_AND_HEIGHT', ...overrides })
    const long = {
      absoluteBoundingBox: { x: 10, y: 10, width: 260, height: 30 },
      absoluteRenderBounds: { x: 12, y: 12, width: 138, height: 26 }
    }
    expect(code(text(long))).toBe('reject.clipped')

    const wideBox = { ...long, absoluteRenderBounds: { x: 12, y: 12, width: 90, height: 26 } }
    expect(code(text(wideBox))).toBeNull()

    const spilling = {
      absoluteBoundingBox: { x: 10, y: 10, width: 100, height: 20 },
      absoluteRenderBounds: { x: 10, y: 10, width: 90, height: 40 }
    }
    expect(code(text({ ...spilling, textAutoResize: 'NONE' }))).toBe('reject.clipped')
    expect(code(text(spilling))).toBeNull()
  })

  it('scripts with joined or moving letters are tried like any other text', () => {
    for (const characters of ['التعلّم', 'शिक्षक', 'שלום', '学习 учиться']) {
      expect(code(fakeText(plain, { characters }))).toBeNull()
    }
  })

  it('ignores parents above the exported root, like the preflight', () => {
    const section = frame({ type: 'SECTION', opacity: 0.5 })
    const root = frame({}, section)
    const inner = frame({}, root)
    expect(code(fakeText(plain, { parent: inner }), root)).toBeNull()
    expect(code(fakeText(plain, { parent: inner }))).toBe('reject.translucent')
  })

  it('text beside the page is left out, text that reaches into it is not', () => {
    const page = frame({
      clipsContent: true,
      absoluteBoundingBox: { x: 0, y: 0, width: 595, height: 842 }
    }) as unknown as SceneNode
    const at = (x: number, ink: unknown): TextNode =>
      fakeText(plain, {
        absoluteBoundingBox: { x, y: 10, width: 100, height: 20 },
        absoluteRenderBounds: ink
      })
    expect(isOffPage(at(655, null), page)).toBe(true)
    expect(isOffPage(at(550, { x: 550, y: 12, width: 45, height: 16 }), page)).toBe(false)
    // Nothing to see for another reason, such as a transparent layer
    expect(isOffPage(at(20, null), page)).toBe(false)
    const open = { ...page, clipsContent: false } as unknown as SceneNode
    expect(isOffPage(at(655, null), open)).toBe(false)
  })

  it('stops at the page', () => {
    expect(code(fakeText(plain, { parent: frame() }))).toBeNull()
  })
})

describe('withoutBlankFonts', () => {
  const part = (start: number, end: number, family: string): TextSegment =>
    ({ start, end, fontName: { family, style: 'Regular' } }) as TextSegment
  const families = (segments: TextSegment[], text: string): string[] =>
    withoutBlankFonts(segments, text).map((segment) => segment.fontName.family)

  it('a space takes the font of the text before it, or after it at the start', () => {
    expect(families([part(0, 5, 'Inter'), part(5, 6, 'Helvetica')], 'Hello ')).toEqual([
      'Inter',
      'Inter'
    ])
    expect(families([part(0, 1, 'Helvetica'), part(1, 6, 'Inter')], '\nHello')).toEqual([
      'Inter',
      'Inter'
    ])
  })

  it('leaves fonts with something to read alone', () => {
    expect(families([part(0, 5, 'Inter'), part(5, 6, 'Nexa')], 'Hello!')).toEqual(['Inter', 'Nexa'])
  })
})
