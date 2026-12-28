import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFOperator,
  PDFOperatorNames,
  PDFPage,
  PDFRef,
  PDFString
} from 'pdf-lib'

/**
 * Labels for screen readers: which pieces of text belong together, and in which order to read them.
 *
 * Figma puts them in its PDFs, one paragraph per text box. Text that the plugin takes out and draws
 * again loses them, so the plugin writes its own and carries over Figma's for the text it leaves alone.
 * Once a PDF is labelled, screen readers skip whatever has no label. So it is all or nothing: a PDF with
 * a page that can't be labelled completely gets no labels.
 */

type Piece = { role: string; marks: number[]; text?: string; links: PDFRef[] }
type Block = { order: number; pieces: Piece[] }

const AFTER_ALL = Number.MAX_SAFE_INTEGER
const name = (value: string): PDFName => PDFName.of(value)

/** Wraps operators in a numbered label that the structure can point at */
export function labelled(mark: number | null, operators: readonly PDFOperator[]): PDFOperator[] {
  if (mark === null) return [...operators]
  return [
    PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
      name('Span'),
      `<</MCID ${mark}>>`
    ]),
    ...operators,
    PDFOperator.of(PDFOperatorNames.EndMarkedContent)
  ]
}

/** Wraps operators that only decorate, such as an underline */
export function decoration(operators: readonly PDFOperator[]): PDFOperator[] {
  return [
    PDFOperator.of(PDFOperatorNames.BeginMarkedContent, [name('Artifact')]),
    ...operators,
    PDFOperator.of(PDFOperatorNames.EndMarkedContent)
  ]
}

export class PageTags {
  readonly blocks: Block[] = []

  constructor(private next = 0) {}

  mark(): number {
    this.next += 1
    return this.next - 1
  }

  startBlock(order: number | undefined): void {
    this.blocks.push({ order: order ?? AFTER_ALL, pieces: [] })
  }

  /** Text without a known original, such as after a change of case, has no `text`: its letters are read */
  add(role: 'Span' | 'Link', mark: number | null, text: string | undefined, link?: PDFRef): void {
    if (this.blocks.length === 0) this.startBlock(undefined)
    const { pieces } = this.blocks[this.blocks.length - 1]
    const last = pieces[pieces.length - 1]
    if (role === 'Span' && last?.role === 'Span') {
      if (mark !== null) last.marks.push(mark)
      last.text = last.text === undefined || text === undefined ? undefined : last.text + text
      return
    }
    pieces.push({
      role,
      marks: mark === null ? [] : [mark],
      links: link === undefined ? [] : [link],
      ...(text === undefined ? {} : { text })
    })
  }
}

function childrenOf(element: PDFDict): PDFObject[] {
  const value = element.lookup(name('K'))
  if (value === undefined) return []
  if (!(value instanceof PDFArray)) return [value]
  return value.asArray().map((item) => element.context.lookup(item) ?? item)
}

const roleOf = (element: PDFDict): string | null => {
  const role = element.lookup(name('S'))
  return role instanceof PDFName ? role.decodeText() : null
}

/**
 * Figma's own labels on a page, for the text the plugin left there.
 * `leftover` holds the places of those text boxes in the reading order of the whole page.
 * Null when they are missing or hold something unknown.
 */
export function tagsFromFigma(
  source: PDFDocument,
  sourcePage: PDFPage,
  page: PDFPage,
  leftover: readonly number[] | undefined
): PageTags | null {
  const root = source.catalog.lookup(name('StructTreeRoot'))
  if (!(root instanceof PDFDict)) return leftover?.length === 0 ? new PageTags() : null

  const sourceLinks = sourcePage.node.Annots()?.asArray() ?? []
  const links = page.node.Annots()?.asArray() ?? []
  const blocks: Piece[][] = []
  let next = 0

  const readPiece = (role: string, element: PDFDict): Piece | null => {
    const text = element.lookup(name('ActualText'))
    const piece: Piece = { role, marks: [], links: [] }
    if (text instanceof PDFString || text instanceof PDFHexString) piece.text = text.decodeText()
    for (const item of childrenOf(element)) {
      if (item instanceof PDFNumber) {
        piece.marks.push(item.asNumber())
        continue
      }
      if (!(item instanceof PDFDict)) return null
      const type = item.lookup(name('Type'))
      const mark = item.lookup(name('MCID'))
      if (type === name('OBJR')) {
        const link = links[sourceLinks.indexOf(item.get(name('Obj')) as PDFObject)]
        if (!(link instanceof PDFRef)) return null
        piece.links.push(link)
      } else if (type === name('MCR') && !item.has(name('Stm')) && mark instanceof PDFNumber) {
        piece.marks.push(mark.asNumber())
      } else {
        return null
      }
    }
    for (const mark of piece.marks) next = Math.max(next, mark + 1)
    return piece
  }

  const readParagraph = (paragraph: PDFDict): boolean => {
    const pieces: Piece[] = []
    for (const item of childrenOf(paragraph)) {
      const role = item instanceof PDFDict ? roleOf(item) : null
      const piece = role === null ? null : readPiece(role, item as PDFDict)
      if (piece === null) return false
      pieces.push(piece)
    }
    blocks.push(pieces)
    return true
  }

  for (const document of childrenOf(root)) {
    if (!(document instanceof PDFDict)) return null
    for (const part of childrenOf(document)) {
      if (!(part instanceof PDFDict)) return null
      if (part.lookup(name('Pg')) !== sourcePage.node) continue
      for (const paragraph of childrenOf(part)) {
        if (!(paragraph instanceof PDFDict) || roleOf(paragraph) !== 'P') return null
        if (!readParagraph(paragraph)) return null
      }
    }
  }
  if (blocks.length === 0 && (leftover?.length ?? 0) > 0) return null

  const tags = new PageTags(next)
  const places = leftover?.length === blocks.length ? leftover : undefined
  blocks.forEach((pieces, index) => {
    tags.blocks.push({ order: places?.[index] ?? AFTER_ALL, pieces })
  })
  return tags
}

/** Adds the structure to a finished document, one part per page in reading order */
export function writeTags(
  document: PDFDocument,
  pages: ReadonlyArray<{ page: PDFPage; tags: PageTags }>
): void {
  const { context } = document
  const rootRef = context.nextRef()
  const documentRef = context.nextRef()
  const parents: Array<[number, PDFObject]> = []
  let nextKey = pages.length

  const parts = pages.map(({ page, tags }, pageKey) => {
    const partRef = context.nextRef()
    const owners: PDFRef[] = []
    const element = (role: string, parent: PDFRef, rest: Record<string, PDFObject>): PDFDict =>
      context.obj({ Type: 'StructElem', S: role, P: parent, Pg: page.ref, ...rest }) as PDFDict

    const paragraphs = [...tags.blocks]
      .sort((a, b) => a.order - b.order)
      .filter(({ pieces }) => pieces.length > 0)
      .map(({ pieces }) => {
        const paragraphRef = context.nextRef()
        const children = pieces.map((piece) => {
          const ref = context.nextRef()
          const content: PDFObject[] = piece.marks.map((mark) => {
            owners[mark] = ref
            return PDFNumber.of(mark)
          })
          for (const link of piece.links) {
            content.push(context.obj({ Type: 'OBJR', Obj: link, Pg: page.ref }))
            context.lookup(link, PDFDict).set(name('StructParent'), PDFNumber.of(nextKey))
            parents.push([nextKey, ref])
            nextKey += 1
          }
          const rest: Record<string, PDFObject> = { K: context.obj(content) }
          if (piece.text !== undefined) rest.ActualText = PDFHexString.fromText(piece.text)
          context.assign(ref, element(piece.role, paragraphRef, rest))
          return ref
        })
        context.assign(paragraphRef, element('P', partRef, { K: context.obj(children) }))
        return paragraphRef
      })

    context.assign(partRef, element('Part', documentRef, { K: context.obj(paragraphs) }))
    page.node.set(name('StructParents'), PDFNumber.of(pageKey))
    page.node.set(name('Tabs'), name('S'))
    const list = Array.from(owners, (owner) => owner ?? context.obj(null))
    parents.push([pageKey, context.obj(list)])
    return partRef
  })

  const numbers = parents.sort(([a], [b]) => a - b).flatMap(([key, value]) => [key, value])
  context.assign(
    documentRef,
    context.obj({ Type: 'StructElem', S: 'Document', P: rootRef, K: context.obj(parts) })
  )
  context.assign(
    rootRef,
    context.obj({
      Type: 'StructTreeRoot',
      K: [documentRef],
      ParentTree: context.register(context.obj({ Nums: context.obj(numbers) })),
      ParentTreeNextKey: nextKey
    })
  )
  document.catalog.set(name('StructTreeRoot'), rootRef)
  document.catalog.set(name('MarkInfo'), context.obj({ Marked: true }))
}
