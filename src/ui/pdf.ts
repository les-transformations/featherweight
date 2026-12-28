import { t } from '../lib/i18n'
import { Reason } from '../lib/types'
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFPage,
  PDFRawStream,
  PDFStream
} from 'pdf-lib'

import { PLUGIN_VERSION } from './buildInfo'
import { PageTags, tagsFromFigma, writeTags } from './pdfTags'
import { DrawResult, DrawSubstitution } from './textLayer'

export type MergePart = { index: number; bytes: Uint8Array; leftover?: readonly number[] }

export type MergeMeta = {
  title: string
  createdAt: Date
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

/** Document properties of every exported PDF. macOS shows them as Author, Content creator and Encoding software */
export const AUTHOR = 'Creatives at Suraasa'
export const CREATOR = 'Suraasa'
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

  for (const part of ordered) {
    const source = await PDFDocument.load(part.bytes)
    const pages = await out.copyPages(source, source.getPageIndices())
    for (const [index, page] of pages.entries()) {
      out.addPage(page)
      const tags = tagsFromFigma(source, source.getPage(index), page, part.leftover)
      if (tags !== null) tagged.push({ page, tags })
      if (meta.drawText === undefined) continue
      if (index > 0) continue
      const drawn = await meta.drawText(out, page, part.index, tags ?? undefined)
      textDrawn += drawn.drawn
      textFallbacks.push(...drawn.fallbacks)
      textSubstitutions.push(...drawn.substitutions)
    }
  }

  if (tagged.length === out.getPageCount()) writeTags(out, tagged)

  out.setTitle(meta.title, { showInWindowTitleBar: true })
  out.setAuthor(AUTHOR)
  out.setCreator(CREATOR)
  out.setProducer(PRODUCER)
  out.setLanguage(LANGUAGE)
  out.setCreationDate(meta.createdAt)
  out.setModificationDate(meta.createdAt)

  const contents = measurePdf(out, meta.ownImageSizes)

  return {
    bytes: await out.save({ useObjectStreams: true }),
    textDrawn,
    textFallbacks,
    textSubstitutions,
    ...contents
  }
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
