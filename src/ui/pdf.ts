import { t } from '../lib/i18n'
import { DEFAULT_AUTHOR, PdfDetails } from '../lib/pdfDetails'
import { PageTarget, Reason } from '../lib/types'
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString
} from 'pdf-lib'

import { PLUGIN_VERSION } from './buildInfo'
import { packStreams } from './packedStreams'
import { PageTags, tagsFromFigma, writeTags } from './pdfTags'
import { shareRepeatedStreams } from './sharedStreams'
import { DrawResult, DrawSubstitution, PageJump } from './textLayer'

export type MergePart = {
  index: number
  bytes: Uint8Array
  leftover?: readonly number[]
  pageLinks?: Readonly<Record<string, PageTarget>>
}

export type MergeMeta = Partial<PdfDetails> & {
  title: string
  createdAt: Date
  /** Called after each page, with how many are in */
  onPage?: (done: number) => void
  drawText?: (
    document: PDFDocument,
    page: PDFPage,
    partIndex: number,
    tags?: PageTags
  ) => Promise<DrawResult>
  ownImageSizes?: ReadonlySet<string>
}

export type MergeOutput = PdfContents & {
  bytes: Uint8Array
  textDrawn: number
  textFallbacks: Array<{ nodeId: string; reason: Reason }>
  textSubstitutions: DrawSubstitution[]
}

export type PdfContents = {
  pageCount: number
  outlines: OutlineCost
  images: ImageWeight
}

export type ImageWeight = {
  count: number
  bytes: number
  own: number
}

export type OutlineCost = {
  fonts: number
  vectorBytes: number
}

/**
 * macOS shows this as Content creator. Since macOS 14, Finder also shows it under Authors, whatever the
 * author is. Other apps read the author itself
 */
export const CREATOR = 'Suraasa'
/** macOS shows this as Encoding software */
export const PRODUCER = `Featherweight ${PLUGIN_VERSION} via Figma`
/** Tells screen readers how to pronounce the text */
export const LANGUAGE = 'en'

export async function mergePdfs(
  parts: readonly MergePart[],
  meta: MergeMeta
): Promise<MergeOutput> {
  if (parts.length === 0) throw new Error(t('pdf.noParts'))

  const ordered = [...parts].sort((a, b) => a.index - b.index)
  const out = await PDFDocument.create()
  let textDrawn = 0
  const textFallbacks: Array<{ nodeId: string; reason: Reason }> = []
  const textSubstitutions: DrawSubstitution[] = []
  const tagged: Array<{ page: PDFPage; tags: PageTags }> = []
  const pageOf = new Map<number, PDFPage>()
  const jumps: PageJump[] = []

  for (const [done, part] of ordered.entries()) {
    meta.onPage?.(done)
    const source = await PDFDocument.load(part.bytes)
    const pages = await out.copyPages(source, source.getPageIndices())
    for (const [index, page] of pages.entries()) {
      out.addPage(page)
      const tags = tagsFromFigma(source, source.getPage(index), page, part.leftover)
      if (tags !== null) tagged.push({ page, tags })
      if (index === 0) pageOf.set(part.index, page)
      jumps.push(...figmaJumps(page, part.pageLinks))
      if (meta.drawText === undefined) continue
      if (index > 0) continue
      const drawn = await meta.drawText(out, page, part.index, tags ?? undefined)
      textDrawn += drawn.drawn
      textFallbacks.push(...drawn.fallbacks)
      textSubstitutions.push(...drawn.substitutions)
      jumps.push(...(drawn.jumps ?? []))
    }
  }

  for (const jump of jumps) pointToPage(out, jump, pageOf)
  if (tagged.length === out.getPageCount()) writeTags(out, tagged)

  out.setTitle(meta.title, { showInWindowTitleBar: true })
  out.setAuthor(meta.author || DEFAULT_AUTHOR)
  if (meta.subject) out.setSubject(meta.subject)
  // pdf-lib puts spaces between keywords, which would run words of one keyword into the next
  if (meta.keywords) out.setKeywords([meta.keywords])
  out.setCreator(CREATOR)
  out.setProducer(PRODUCER)
  out.setLanguage(LANGUAGE)
  out.setCreationDate(meta.createdAt)
  out.setModificationDate(meta.createdAt)

  // Counted as placed on the pages: the size check compares this with the pictures that went in
  const { count } = measureImages(out, meta.ownImageSizes)
  packStreams(out)
  shareRepeatedStreams(out)
  const contents = measurePdf(out, meta.ownImageSizes)
  contents.images.count = count

  return {
    bytes: await out.save({ useObjectStreams: true }),
    textDrawn,
    textFallbacks,
    textSubstitutions,
    ...contents
  }
}

/** Figma turns a link to another page into a link to its own website, which readers can't open */
function figmaJumps(
  page: PDFPage,
  pageLinks: Readonly<Record<string, PageTarget>> | undefined
): PageJump[] {
  if (pageLinks === undefined || Object.keys(pageLinks).length === 0) return []
  const jumps: PageJump[] = []
  for (const annotation of page.node.Annots()?.asArray() ?? []) {
    if (!(annotation instanceof PDFRef)) continue
    const action = page.doc.context.lookupMaybe(annotation, PDFDict)?.lookupMaybe(NAMES.A, PDFDict)
    const uri = action?.lookup(NAMES.URI)
    if (!(uri instanceof PDFString || uri instanceof PDFHexString)) continue
    const [, id] = /^https:\/\/www\.figma\.com\/.*[?&]node-id=([^&#]+)/.exec(uri.decodeText()) ?? []
    const target =
      id === undefined ? undefined : pageLinks[decodeURIComponent(id).replace(/-/g, ':')]
    if (target !== undefined) jumps.push({ annotation, target })
  }
  return jumps
}

function pointToPage(
  document: PDFDocument,
  { annotation, target }: PageJump,
  pageOf: ReadonlyMap<number, PDFPage>
): void {
  const link = document.context.lookup(annotation, PDFDict)
  const page = pageOf.get(target.index)
  link.delete(NAMES.A)
  // A page that could not be exported leaves a link that does nothing
  if (page === undefined) return
  const top = Math.max(0, page.getHeight() - target.top)
  link.set(NAMES.Dest, document.context.obj([page.ref, 'XYZ', null, top, null]))
  const number = document.getPages().indexOf(page) + 1
  link.set(NAMES.Contents, PDFHexString.fromText(t('pdf.toPage', { page: number })))
}

const NAMES = {
  A: PDFName.of('A'),
  URI: PDFName.of('URI'),
  Dest: PDFName.of('Dest'),
  Contents: PDFName.of('Contents')
}

function measurePdf(document: PDFDocument, ownImageSizes?: ReadonlySet<string>): PdfContents {
  return {
    pageCount: document.getPageCount(),
    outlines: measureOutlines(document),
    images: measureImages(document, ownImageSizes)
  }
}

export function measureImages(document: PDFDocument, ownSizes?: ReadonlySet<string>): ImageWeight {
  const masks = new Map<string, boolean>()
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) continue
    const mask = object.dict.get(PDFName.of('SMask'))
    if (mask !== undefined) masks.set(String(mask), isOwnImage(object, ownSizes))
  }

  let count = 0
  let bytes = 0
  let own = 0
  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) continue
    const subtype = object.dict.get(PDFName.of('Subtype'))
    if (!(subtype instanceof PDFName) || subtype.asString() !== '/Image') continue

    const size = object instanceof PDFRawStream ? object.contents.length : object.sizeInBytes()
    bytes += size
    const maskOfOwn = masks.get(String(ref))
    if (maskOfOwn === undefined) count += 1
    if (maskOfOwn ?? isOwnImage(object, ownSizes)) own += size
  }

  return { count, bytes, own }
}

function isOwnImage(object: PDFStream, ownSizes: ReadonlySet<string> | undefined): boolean {
  if (ownSizes === undefined) return true
  const width = object.dict.get(PDFName.of('Width'))
  const height = object.dict.get(PDFName.of('Height'))
  if (!(width instanceof PDFNumber) || !(height instanceof PDFNumber)) return false
  return ownSizes.has(`${width.asNumber()}x${height.asNumber()}`)
}

function measureOutlines(document: PDFDocument): OutlineCost {
  let fonts = 0
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue
    const subtype = object.get(PDFName.of('Subtype'))
    if (subtype instanceof PDFName && subtype.asString() === '/Type3') fonts += 1
  }

  let vectorBytes = 0
  for (const page of document.getPages()) {
    const contents = document.context.lookup(page.node.get(PDFName.of('Contents')))
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => document.context.lookup(ref))
        : [contents]
    for (const stream of streams) {
      if (stream instanceof PDFRawStream) vectorBytes += stream.contents.length
      else if (stream instanceof PDFStream) vectorBytes += stream.sizeInBytes()
    }
  }

  return { fonts, vectorBytes }
}

export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
