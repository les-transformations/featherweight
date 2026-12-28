import { t } from '../src/lib/i18n'
import { DEFAULT_AUTHOR } from '../src/lib/pdfDetails'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import {
  LANGUAGE,
  measureImages,
  MergeMeta,
  MergePart,
  mergePdfs,
  PRODUCER
} from '../src/ui/pdf'

async function mergeBytes(parts: MergePart[], meta: MergeMeta): Promise<Uint8Array> {
  return (await mergePdfs(parts, meta)).bytes
}

async function onePage(width: number, height: number, label: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([width, height])
  page.drawText(label, { x: 20, y: height - 40, size: 12 })
  return await doc.save()
}

const CREATED_AT = new Date('2026-08-20T12:00:00Z')

describe('mergePdfs', () => {
  it('joins in index order, whatever order they arrive in', async () => {
    const parts = [
      { index: 2, bytes: await onePage(595, 842, 'C') },
      { index: 0, bytes: await onePage(595, 842, 'A') },
      { index: 1, bytes: await onePage(595, 842, 'B') }
    ]

    const merged = await mergeBytes(parts, { title: '\uc774\ub825\uc11c', createdAt: CREATED_AT })
    const out = await PDFDocument.load(merged)

    expect(out.getPageCount()).toBe(3)
  })

  it('keeps the page size (A4 595×842)', async () => {
    const merged = await mergeBytes([{ index: 0, bytes: await onePage(595, 842, 'A') }], {
      title: 't',
      createdAt: CREATED_AT
    })
    const out = await PDFDocument.load(merged)
    const { width, height } = out.getPage(0).getSize()

    expect(Math.round(width)).toBe(595)
    expect(Math.round(height)).toBe(842)
  })

  it('mixed page sizes each keep their own', async () => {
    const merged = await mergeBytes(
      [
        { index: 0, bytes: await onePage(595, 842, 'A4') },
        { index: 1, bytes: await onePage(1440, 1024, 'wide') }
      ],
      { title: 't', createdAt: CREATED_AT }
    )
    const out = await PDFDocument.load(merged)

    expect(Math.round(out.getPage(0).getWidth())).toBe(595)
    expect(Math.round(out.getPage(1).getWidth())).toBe(1440)
  })

  it('fills in the metadata', async () => {
    const merged = await mergeBytes([{ index: 0, bytes: await onePage(595, 842, 'A') }], {
      title: '\uc774\ub825\uc11c',
      createdAt: CREATED_AT
    })
    const out = await PDFDocument.load(merged, { updateMetadata: false })

    expect(out.getTitle()).toBe('\uc774\ub825\uc11c')
    expect(out.getAuthor()).toBe(DEFAULT_AUTHOR)
    expect(out.getCreator()).toBe(DEFAULT_AUTHOR)
    expect(out.getProducer()).toBe(PRODUCER)
    expect(String(out.catalog.get(PDFName.of('Lang')))).toBe(`(${LANGUAGE})`)
    expect(out.getCreationDate()?.getTime()).toBe(CREATED_AT.getTime())
  })

  it('uses the details the user typed', async () => {
    const seen: number[] = []
    const merged = await mergeBytes(
      [
        { index: 0, bytes: await onePage(595, 842, 'A') },
        { index: 1, bytes: await onePage(595, 842, 'B') }
      ],
      {
        title: 'Handbook',
        author: 'Someone Else',
        subject: 'For new learners',
        keywords: 'teacher training, PgCTL',
        createdAt: CREATED_AT,
        onPage: (done) => seen.push(done)
      }
    )
    const out = await PDFDocument.load(merged, { updateMetadata: false })
    expect(out.getAuthor()).toBe('Someone Else')
    // Finder shows this one as the author
    expect(out.getCreator()).toBe('Someone Else')
    expect(out.getSubject()).toBe('For new learners')
    expect(out.getKeywords()).toBe('teacher training, PgCTL')
    expect(seen).toEqual([0, 1])
  })

  it('takes every page of a multi-page part', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595, 842])
    doc.addPage([595, 842])
    const twoPages = await doc.save()

    const merged = await mergeBytes(
      [
        { index: 0, bytes: twoPages },
        { index: 1, bytes: await onePage(595, 842, 'C') }
      ],
      { title: 't', createdAt: CREATED_AT }
    )

    expect((await PDFDocument.load(merged)).getPageCount()).toBe(3)
  })

  it('throws on empty input', async () => {
    await expect(mergePdfs([], { title: 't', createdAt: CREATED_AT })).rejects.toThrow(
      t('pdf.noParts')
    )
  })
})

describe('mergePdfs: links to other pages', () => {
  const CONTENTS = 'https://www.figma.com/design/KEY/Handbook?node-id=4-62'
  const WEB = 'https://example.com/?node-id=4-62'

  async function withLinks(links: string[]): Promise<Uint8Array> {
    const doc = await PDFDocument.create()
    const page = doc.addPage([595, 842])
    for (const url of links) {
      const action = { Type: 'Action', S: 'URI', URI: PDFString.of(url) }
      const link = { Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: action }
      page.node.addAnnot(doc.context.register(doc.context.obj(link)))
    }
    return await doc.save()
  }

  const linksOf = (doc: PDFDocument, page: number): PDFDict[] =>
    (doc.getPage(page).node.Annots()?.asArray() ?? []).map((ref) =>
      doc.context.lookup(ref, PDFDict)
    )

  it('point into the PDF instead of to the Figma website', async () => {
    const pageLinks = { '4:62': { index: 2, top: 100 } }
    const parts = [
      { index: 0, bytes: await withLinks([CONTENTS, WEB]), pageLinks },
      { index: 1, bytes: await onePage(595, 842, 'B') },
      { index: 2, bytes: await onePage(595, 842, 'C') }
    ]
    const out = await PDFDocument.load(
      await mergeBytes(parts, { title: 't', createdAt: CREATED_AT })
    )

    const [toPage, toWeb] = linksOf(out, 0)
    expect(toPage.has(PDFName.of('A'))).toBe(false)
    const place = toPage.lookup(PDFName.of('Dest'), PDFArray)
    expect(place.get(0)).toBe(out.getPage(2).ref)
    expect(place.get(3).toString()).toBe('742')
    expect(toWeb.has(PDFName.of('A'))).toBe(true)
  })

  it('do nothing when that page could not be exported, rather than open Figma', async () => {
    const pageLinks = { '4:62': { index: 5, top: 0 } }
    const parts = [{ index: 0, bytes: await withLinks([CONTENTS]), pageLinks }]
    const out = await PDFDocument.load(
      await mergeBytes(parts, { title: 't', createdAt: CREATED_AT })
    )
    const [link] = linksOf(out, 0)
    expect(link.has(PDFName.of('A'))).toBe(false)
    expect(link.has(PDFName.of('Dest'))).toBe(false)
  })
})

describe('measureImages: tells our images from those Figma rasterised', () => {
  it('only matching images and their masks are ours, or all of them without dimensions', async () => {
    const doc = await PDFDocument.create()
    const image = (
      width: number,
      height: number,
      size: number,
      extra: Record<string, unknown> = {}
    ) =>
      doc.context.register(
        doc.context.stream(new Uint8Array(size), {
          Type: 'XObject',
          Subtype: 'Image',
          Width: width,
          Height: height,
          ColorSpace: 'DeviceRGB',
          BitsPerComponent: 8,
          ...extra
        })
      )
    const shadowMask = image(3204, 5538, 300)
    image(3204, 5538, 1000, { SMask: shadowMask })
    image(1280, 960, 500)
    const ownMask = image(640, 480, 50)
    image(640, 480, 200, { SMask: ownMask })

    expect(measureImages(doc, new Set(['1280x960', '640x480']))).toEqual({
      count: 3,
      bytes: 2050,
      own: 750
    })
    expect(measureImages(doc)).toEqual({ count: 3, bytes: 2050, own: 2050 })
    expect(measureImages(doc, new Set())).toEqual({ count: 3, bytes: 2050, own: 0 })
  })
})
