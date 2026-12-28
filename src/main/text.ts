import { intersect } from '../lib/clipRect'
import { isBlank } from '../lib/ignorable'
import { arrange } from '../lib/readingOrder'
import { featureKey } from '../lib/runStyle'
import { transformScale } from '../lib/imageTarget'
import { needsShaping } from '../lib/shaping'
import { FontRef, PageTarget, Reason, TextRunSource, TextSegment } from '../lib/types'
import { withTimeout } from '../lib/withTimeout'

const SVG_TIMEOUT_MS = 15_000

export type TextCandidate = {
  node: TextNode
  source: TextRunSource
  fontRefs: FontRef[]
}

function isAxisAligned(node: TextNode): boolean {
  const [[a, b], [c, d]] = node.absoluteTransform
  const rotated = Math.abs(b) > 1e-6 || Math.abs(c) > 1e-6
  const flipped = a < 0 || d < 0
  return !rotated && !flipped
}

export function screenTextNode(
  node: TextNode,
  root?: BaseNode
): { ok: true } | { ok: false; reason: Reason } {
  if (node.visible === false) return { ok: false, reason: { code: 'reject.hidden' } }
  if (node.characters === '') return { ok: false, reason: { code: 'reject.empty' } }
  if (!isAxisAligned(node)) return { ok: false, reason: { code: 'reject.rotated' } }

  // A layer with several colours is fine as long as every one of them is a plain solid: the SVG carries
  // a fill per run and drawRun paints each run with its own.
  const fillSets =
    node.fills === figma.mixed
      ? node.getStyledTextSegments(['fills']).map((segment) => segment.fills)
      : [node.fills]
  for (const fills of fillSets) {
    if (!Array.isArray(fills) || fills.length === 0)
      return { ok: false, reason: { code: 'reject.noFill' } }
    if (fills.some((paint) => paint.type !== 'SOLID' || paint.visible === false)) {
      return { ok: false, reason: { code: 'reject.nonSolidFill' } }
    }
  }

  const strokes = node.strokes
  if (Array.isArray(strokes) && strokes.length > 0) {
    return { ok: false, reason: { code: 'reject.stroked' } }
  }

  const effects = node.effects
  if (Array.isArray(effects) && effects.some((effect) => effect.visible !== false)) {
    return { ok: false, reason: { code: 'reject.effects' } }
  }

  // Hiding the node hides its underline too, so it is redrawn (lib/underline). Only the plain underline
  // has been measured: strikethrough and custom style, offset, thickness or colour stay outlined.
  if (
    node.textDecoration !== 'NONE' &&
    !node.getStyledTextSegments([...DECORATION]).every(isPlain)
  ) {
    return { ok: false, reason: { code: 'reject.decorated' } }
  }

  if (node.isMask) return { ok: false, reason: { code: 'reject.mask' } }
  if (!isNormalBlend(node.blendMode)) return { ok: false, reason: { code: 'reject.blend' } }
  const composed = screenAncestors(node, root)
  if (composed !== null) return { ok: false, reason: composed }

  for (const segment of node.getStyledTextSegments(['openTypeFeatures'])) {
    const features = (segment.openTypeFeatures ?? {}) as Partial<Record<string, boolean>>
    if (features.SUPS === true || features.SUBS === true) {
      return { ok: false, reason: { code: 'reject.superscript' } }
    }
  }

  return { ok: true }
}

const DECORATION = [
  'textDecoration',
  'textDecorationStyle',
  'textDecorationOffset',
  'textDecorationThickness',
  'textDecorationColor'
] as const satisfies ReadonlyArray<keyof Omit<StyledTextSegment, 'characters' | 'start' | 'end'>>

/** No decoration, or an underline with everything left on automatic. The details are null without one */
function isPlain(segment: Pick<StyledTextSegment, (typeof DECORATION)[number]>): boolean {
  if (segment.textDecoration === 'NONE') return true
  return (
    segment.textDecoration === 'UNDERLINE' &&
    (segment.textDecorationStyle ?? 'SOLID') === 'SOLID' &&
    (segment.textDecorationOffset?.unit ?? 'AUTO') === 'AUTO' &&
    (segment.textDecorationThickness?.unit ?? 'AUTO') === 'AUTO' &&
    (segment.textDecorationColor?.value ?? 'AUTO') === 'AUTO'
  )
}

function isNormalBlend(mode: BlendMode): boolean {
  return mode === 'NORMAL' || mode === 'PASS_THROUGH'
}

type Box = { x: number; y: number; width: number; height: number }

function contains(outer: Box, inner: Box, tolerance = 0.5): boolean {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
  )
}

/**
 * absoluteRenderBounds stops at the edge of a clipping frame, so cut-off text looks as if it just fits.
 * It is cut off when its ink reaches that edge and the layer, or the lines spilling out of it, go on past it.
 */
function isCutOff(node: TextNode, frame: Box, near = 0.5): boolean {
  const ink = node.absoluteRenderBounds
  const box = node.absoluteBoundingBox
  if (ink === null || box === null) return false
  const spills = node.textAutoResize === 'NONE'
  const sides = [
    { gap: ink.x - frame.x, past: frame.x - box.x, spills: false },
    { gap: ink.y - frame.y, past: frame.y - box.y, spills },
    {
      gap: frame.x + frame.width - ink.x - ink.width,
      past: box.x + box.width - frame.x - frame.width,
      spills: false
    },
    {
      gap: frame.y + frame.height - ink.y - ink.height,
      past: box.y + box.height - frame.y - frame.height,
      spills
    }
  ]
  return sides.some((side) => side.gap <= near && (side.past > near || side.spills))
}

function screenAncestors(node: TextNode, root: BaseNode | undefined): Reason | null {
  const box = node.absoluteRenderBounds ?? node.absoluteBoundingBox
  for (let parent = node.parent; parent !== null && parent !== root; parent = parent.parent) {
    if (parent.type === 'PAGE' || parent.type === 'DOCUMENT') break

    if ('opacity' in parent && parent.opacity < 1) return { code: 'reject.translucent' }
    if ('blendMode' in parent && !isNormalBlend(parent.blendMode)) return { code: 'reject.blend' }
    if (parent.children.some((child) => 'isMask' in child && child.isMask === true)) {
      return { code: 'reject.mask' }
    }
    if ('effects' in parent && Array.isArray(parent.effects)) {
      const filled =
        'fills' in parent &&
        Array.isArray(parent.fills) &&
        parent.fills.some((paint) => paint.visible !== false)
      const breaks = parent.effects.some(
        (effect) =>
          effect.visible !== false &&
          (effect.type === 'LAYER_BLUR' ||
            (!filled && (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW')))
      )
      if (breaks) return { code: 'reject.parentEffects' }
    }
    if ('clipsContent' in parent && parent.clipsContent === true && box !== null) {
      const frame = parent.absoluteBoundingBox
      if (frame !== null && (!contains(frame, box) || isCutOff(node, frame))) {
        return { code: 'reject.clipped' }
      }
    }
  }
  return null
}

/** Text beside the page, which nobody sees. It would still turn up in search and in copied text */
export function isOffPage(node: TextNode, page: SceneNode): boolean {
  if (!('clipsContent' in page) || !page.clipsContent) return false
  const [box, frame] = [node.absoluteBoundingBox, page.absoluteBoundingBox]
  if (node.absoluteRenderBounds !== null || box === null || frame === null) return false
  return intersect(box, frame) === null
}

export async function extractText(
  node: TextNode,
  frame: SceneNode
): Promise<TextCandidate | { failed: Reason }> {
  try {
    const svg = await withTimeout(
      node.exportAsync({
        format: 'SVG_STRING',
        svgOutlineText: false,
        useAbsoluteBounds: true
      }),
      SVG_TIMEOUT_MS,
      node.name
    )

    const box = node.absoluteBoundingBox
    const frameBox = frame.absoluteBoundingBox
    if (box === null || frameBox === null) return { failed: { code: 'reject.noBounds' } }

    const styled = styledSegments(node)
    if (styled === null) return { failed: { code: 'reject.paragraphType' } }
    const own = styled.map((segment): TextSegment => ({
      start: segment.start,
      end: segment.end,
      fontName: { family: segment.fontName.family, style: segment.fontName.style },
      fontSize: segment.fontSize,
      fills: segment.fills.map((paint) => ({
        r: paint.type === 'SOLID' ? paint.color.r : 0,
        g: paint.type === 'SOLID' ? paint.color.g : 0,
        b: paint.type === 'SOLID' ? paint.color.b : 0,
        a: paint.opacity ?? 1
      })),
      letterSpacing: {
        unit: segment.letterSpacing.unit,
        value: segment.letterSpacing.value
      },
      textDecoration: String(segment.textDecoration),
      underlineSkipInk: segment.textDecorationSkipInk === true,
      listType: segment.listOptions?.type ?? 'NONE',
      indentation: segment.indentation ?? 0,
      textCase: String(segment.textCase),
      hyperlink:
        segment.hyperlink === null
          ? null
          : { type: segment.hyperlink.type, value: segment.hyperlink.value ?? '' },
      features: featuresOf(segment)
    }))
    const segments = withoutBlankFonts(own, node.characters)

    const outline =
      segments.some((segment) => segment.listType === 'ORDERED') || needsShaping(node.characters)
        ? await withTimeout(
            node.exportAsync({
              format: 'SVG_STRING',
              svgOutlineText: true,
              useAbsoluteBounds: true
            }),
            SVG_TIMEOUT_MS,
            node.name
          )
        : undefined

    const fontRefs = segments.map((segment) => segment.fontName)

    const render = node.absoluteRenderBounds
    const scale = transformScale(node.absoluteTransform)
    const inkWidth =
      render === null || !(scale.x > 0) || !(render.width > 0) ? undefined : render.width / scale.x

    return {
      node,
      fontRefs,
      source: {
        nodeId: node.id,
        characters: node.characters,
        svg,
        ...(outline === undefined ? {} : { outline }),
        ...(node.textTruncation === 'ENDING' ? { truncates: true as const } : {}),
        looks: [...new Set(styled.filter(({ characters }) => !isBlank(characters)).map(lookOf))],
        offset: { x: box.x - frameBox.x, y: box.y - frameBox.y },
        segments,
        ...(inkWidth === undefined ? {} : { inkWidth })
      }
    }
  } catch (error) {
    return {
      failed: {
        code: 'reason.raw',
        params: { message: error instanceof Error ? error.message : String(error) }
      }
    }
  }
}

/**
 * Spaces take the font of the text before them. Pasted text often has a space or an empty line in some other
 * font, and nobody should have to find a font file for that.
 */
export function withoutBlankFonts(
  segments: readonly TextSegment[],
  characters: string
): TextSegment[] {
  const blank = segments.map(({ start, end }) => isBlank(characters.slice(start, end)))
  let font = segments[blank.indexOf(false)]?.fontName
  return segments.map((segment, index) => {
    if (font === undefined) return segment
    if (blank[index]) return { ...segment, fontName: font }
    font = segment.fontName
    return segment
  })
}

/** Font features by their OpenType names. Figma sets small caps apart, as a kind of upper case */
function featuresOf({
  openTypeFeatures,
  textCase
}: Pick<StyledTextSegment, 'openTypeFeatures' | 'textCase'>): Record<string, boolean> {
  const features = Object.fromEntries(
    Object.entries(openTypeFeatures ?? {}).map(([tag, enabled]) => [
      tag.toLowerCase(),
      enabled === true
    ])
  )
  if (textCase === 'SMALL_CAPS') return { ...features, smcp: true }
  if (textCase === 'SMALL_CAPS_FORCED') return { ...features, smcp: true, c2sc: true }
  return features
}

function lookOf(
  segment: Pick<StyledTextSegment, 'fontName' | 'fontSize' | 'openTypeFeatures' | 'textCase'>
): string {
  const { fontName, fontSize } = segment
  // Not in Figma's typings, but there for variable fonts
  const axes = (fontName as { variationSettings?: Record<string, number> }).variationSettings ?? {}
  const settings = Object.entries(axes)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([axis, value]) => `${axis}${value}`)
  const features = featureKey(featuresOf(segment))
  return [fontName.family, fontName.style, fontSize, ...settings, features].join('|')
}

const SAMPLE_LETTERS = { min: 2, max: 1500 }
const sampled = new Set<string>()

export function forgetSamples(): void {
  sampled.clear()
}

/**
 * Adds Figma's own drawing to a few layers, so that every font and size on the page can be compared once with
 * the font file. A font can have the right name and still be another version, or be set for another size.
 */
export async function addSamples(candidates: readonly TextCandidate[]): Promise<void> {
  const useful = candidates
    .filter(({ source: { segments, characters, truncates } }) => {
      const length = characters.trim().length
      return (
        truncates !== true &&
        // Compared shape by shape in every text box, see shapedCheck
        !needsShaping(characters) &&
        length >= SAMPLE_LETTERS.min &&
        length <= SAMPLE_LETTERS.max &&
        segments.every(({ textDecoration, listType }) => {
          return textDecoration === 'NONE' && listType === 'NONE'
        })
      )
    })
    .sort(
      (a, b) =>
        (a.source.looks?.length ?? 0) - (b.source.looks?.length ?? 0) ||
        a.source.characters.length - b.source.characters.length
    )
  for (const { node, source } of useful) {
    const looks = source.looks ?? []
    if (looks.every((look) => sampled.has(look))) continue
    try {
      source.sample = await withTimeout(
        node.exportAsync({ format: 'SVG_STRING', svgOutlineText: true, useAbsoluteBounds: true }),
        SVG_TIMEOUT_MS,
        node.name
      )
      for (const look of looks) sampled.add(look)
    } catch {
      // Without a drawing there is no comparison, only the check of the width
    }
  }
}

/** Where the links between pages lead. A link to something outside the export is left out */
export async function pageLinksOf(
  texts: readonly TextNode[],
  order: readonly string[]
): Promise<Record<string, PageTarget>> {
  const out: Record<string, PageTarget> = {}
  for (const text of texts) {
    const link = text.hyperlink
    if (link === null) continue
    const links =
      link === figma.mixed
        ? text.getStyledTextSegments(['hyperlink']).map((segment) => segment.hyperlink)
        : [link]
    for (const target of links) {
      if (target?.type !== 'NODE' || target.value in out) continue
      const place = await placeOf(target.value, order)
      if (place !== null) out[target.value] = place
    }
  }
  return out
}

async function placeOf(id: string, order: readonly string[]): Promise<PageTarget | null> {
  const target = await figma.getNodeByIdAsync(id)
  for (let node = target; node !== null; node = node.parent) {
    const index = order.indexOf(node.id)
    if (index === -1) continue
    const from = 'absoluteBoundingBox' in node ? node.absoluteBoundingBox : null
    const to =
      target !== null && 'absoluteBoundingBox' in target ? target.absoluteBoundingBox : null
    return { index, top: from === null || to === null ? 0 : Math.max(0, to.y - from.y) }
  }
  return null
}

const SEGMENT_FIELDS = [
  'fontName',
  'fontSize',
  'fills',
  'letterSpacing',
  'textDecoration',
  'textDecorationSkipInk',
  'textCase',
  'hyperlink',
  'openTypeFeatures',
  'indentation'
] as const satisfies ReadonlyArray<keyof Omit<StyledTextSegment, 'characters' | 'start' | 'end'>>

type Styled = Pick<
  StyledTextSegment,
  (typeof SEGMENT_FIELDS)[number] | 'listOptions' | 'characters' | 'start' | 'end'
>

/**
 * getStyledTextSegments throws "Unknown list option" for the whole layer as soon as one paragraph has a
 * type the plugin API has no name for (seen in a real document, 2026-12-28). Ask again without the list
 * type then, and look it up paragraph by paragraph.
 *
 * A list item is always indented by at least one level, so an unnamed paragraph without indentation has
 * no marker to lose and counts as plain text. An indented one might have a marker we know nothing
 * about: null, and the layer stays outlined.
 */
function styledSegments(node: TextNode): Styled[] | null {
  try {
    return node.getStyledTextSegments([...SEGMENT_FIELDS, 'listOptions'])
  } catch {
    // Any other failure comes back from this call, without listOptions
    const segments = node.getStyledTextSegments([...SEGMENT_FIELDS])
    const out: Styled[] = []
    let start = 0
    for (const line of node.characters.split('\n')) {
      const end = Math.min(start + line.length + 1, node.characters.length)
      if (end <= start) break
      const listOptions = listOptionsOf(node, start, end)
      if (listOptions === null) return null
      for (const segment of segments) {
        const from = Math.max(segment.start, start)
        const to = Math.min(segment.end, end)
        if (to <= from) continue
        const characters = node.characters.slice(from, to)
        out.push({ ...segment, start: from, end: to, characters, listOptions })
      }
      start = end
    }
    return out
  }
}

function listOptionsOf(node: TextNode, start: number, end: number): TextListOptions | null {
  try {
    const options = node.getRangeListOptions(start, end)
    if (options !== figma.mixed) return options
  } catch {
    // The paragraph with the unnamed type
  }
  return node.getRangeIndentation(start, end) === 0 ? { type: 'NONE' } : null
}

export function collectTextNodes(root: SceneNode): TextNode[] {
  const out: TextNode[] = []

  const visit = (node: SceneNode): void => {
    if (node.visible === false) return
    if (node.type === 'TEXT') out.push(node)
    if ('children' in node) {
      for (const child of node.children) visit(child)
    }
  }

  visit(root)
  return out
}

/** The text layers as a person would read them, for screen readers. Layer order is often the other way round */
export function textInReadingOrder(root: SceneNode): TextNode[] {
  type Item = {
    texts: TextNode[]
    box: { left: number; top: number; right: number; bottom: number }
  }

  const visit = (node: SceneNode): Item | null => {
    if (node.visible === false) return null
    if (node.type === 'TEXT') {
      const { x, y, width, height } = node.absoluteBoundingBox ?? {
        x: 0,
        y: 0,
        width: 0,
        height: 0
      }
      return { texts: [node], box: { left: x, top: y, right: x + width, bottom: y + height } }
    }
    if (!('children' in node)) return null
    const items = node.children.map(visit).filter((item) => item !== null)
    if (items.length === 0) return null
    const layout = 'layoutMode' in node ? node.layoutMode : 'NONE'
    const wraps = 'layoutWrap' in node && node.layoutWrap === 'WRAP'
    const direction =
      layout === 'HORIZONTAL' && !wraps ? 'across' : layout === 'VERTICAL' ? 'down' : 'free'
    return {
      texts: arrange(items, direction).flatMap((item) => item.texts),
      box: {
        left: Math.min(...items.map((item) => item.box.left)),
        top: Math.min(...items.map((item) => item.box.top)),
        right: Math.max(...items.map((item) => item.box.right)),
        bottom: Math.max(...items.map((item) => item.box.bottom))
      }
    }
  }

  return visit(root)?.texts ?? []
}

export function detachInstances(root: SceneNode): SceneNode {
  let top: SceneNode = root
  if (top.type === 'INSTANCE') top = top.detachInstance()

  for (let round = 0; round < 20; round += 1) {
    if (!('findAll' in top)) return top
    const instances = top.findAll((node) => node.type === 'INSTANCE') as InstanceNode[]
    if (instances.length === 0) return top
    let detached = 0
    for (const instance of instances) {
      try {
        if (!instance.removed) {
          instance.detachInstance()
          detached += 1
        }
      } catch {
        // Cannot be detached, so leave it as it is
      }
    }
    if (detached === 0) return top
  }
  return top
}

export async function restoreDetachedText(clone: SceneNode, original: SceneNode): Promise<void> {
  const cloneTexts = collectTextNodes(clone)
  const originalTexts = collectTextNodes(original)
  if (cloneTexts.length !== originalTexts.length) return
  const cloneRoot = clone.absoluteBoundingBox
  const originalRoot = original.absoluteBoundingBox
  if (cloneRoot === null || originalRoot === null) return
  const slack = positionSlack(cloneRoot, originalRoot)

  for (const [index, text] of cloneTexts.entries()) {
    const source = originalTexts[index]
    const want = source.absoluteBoundingBox
    const have = text.absoluteBoundingBox
    if (want === null || have === null) continue
    const target = { x: want.x - originalRoot.x, y: want.y - originalRoot.y }
    const moved =
      Math.abs(have.x - cloneRoot.x - target.x) > slack ||
      Math.abs(have.y - cloneRoot.y - target.y) > slack ||
      Math.abs(have.width - want.width) > slack ||
      Math.abs(have.height - want.height) > slack
    if (!moved) continue

    try {
      await Promise.all(
        text
          .getRangeAllFontNames(0, text.characters.length)
          .map((font) => figma.loadFontAsync(font))
      )
    } catch {
      continue
    }
    freezeLayout(text.parent)
    text.textAutoResize = source.textAutoResize
    if (source.textAutoResize === 'NONE' || source.textAutoResize === 'TRUNCATE') {
      text.resize(source.width, source.height)
    } else if (source.textAutoResize === 'HEIGHT') {
      text.resize(source.width, text.height)
    }
    const now = text.absoluteBoundingBox
    if (now === null) continue
    const shift = toParentSpace(
      text,
      cloneRoot.x + target.x - now.x,
      cloneRoot.y + target.y - now.y
    )
    text.x += shift.x
    text.y += shift.y
  }
}

function positionSlack(...roots: Array<{ x: number; y: number }>): number {
  const far = Math.max(...roots.map((root) => Math.max(Math.abs(root.x), Math.abs(root.y))))
  return Math.max(0.01, far * 2 ** -22)
}

function toParentSpace(node: TextNode, dx: number, dy: number): { x: number; y: number } {
  const [[a, c], [b, d]] = node.absoluteTransform
  const [[p, r], [q, s]] = node.relativeTransform
  const det = a * d - b * c
  if (Math.abs(det) < 1e-9) return { x: dx, y: dy }
  const u = (d * dx - c * dy) / det
  const v = (a * dy - b * dx) / det
  return { x: p * u + r * v, y: q * u + s * v }
}

export function freezeLayout(parent: BaseNode | null): void {
  let current: BaseNode | null = parent
  while (current !== null && current.type !== 'PAGE' && current.type !== 'DOCUMENT') {
    if ('layoutMode' in current) {
      freezeFrame(current as FrameNode)
      return
    }
    current = current.parent
  }
}

function freezeFrame(frame: FrameNode): void {
  if (frame.layoutMode === 'NONE') return

  try {
    if (frame.layoutSizingHorizontal !== 'FIXED') frame.layoutSizingHorizontal = 'FIXED'
    if (frame.layoutSizingVertical !== 'FIXED') frame.layoutSizingVertical = 'FIXED'
  } catch {
    // Some frames refuse a fixed size, and the export still works
  }

  frame.layoutMode = 'NONE'
}

export function hideTextGlyphs(node: TextNode): void {
  freezeLayout(node.parent)
  node.visible = false
}
