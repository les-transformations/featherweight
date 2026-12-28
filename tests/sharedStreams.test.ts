import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { mergePdfs } from '../src/ui/pdf'

const name = (value: string): PDFName => PDFName.of(value)

/** A page as Figma exports it: the picture has a mask and a colour profile of its own, and says its length apart */
async function pageWith(...pictures: number[]): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  const { context } = document
  const page = document.addPage([100, 100])
  const add = (dict: Record<string, unknown>, bytes: number[]) =>
    context.register(
      PDFRawStream.of(
        context.obj({
          ...dict,
          Length: context.register(context.obj(bytes.length))
        } as never) as unknown as PDFDict,
        new Uint8Array(bytes)
      )
    )
  pictures.forEach((picture, at) => {
    const size = { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2 }
    const mask = add({ ...size, ColorSpace: 'DeviceGray' }, [255, 255, 255, 255])
    const profile = add({ N: 3 }, [1, 2, 3])
    const space = context.register(context.obj(['ICCBased', profile]))
    const colours = { ColorSpace: space, SMask: mask }
    page.node.setXObject(name(`X${at}`), add({ ...size, ...colours }, [picture, 0, 0, 0]))
  })
  return await document.save()
}

const streamsIn = (document: PDFDocument): number =>
  document.context
    .enumerateIndirectObjects()
    .filter(([, object]) => object instanceof PDFRawStream && object.dict.has(name('Width'))).length

describe('pictures that are on several pages', () => {
  it('are stored once, with their mask and profile', async () => {
    const parts = [
      { index: 0, bytes: await pageWith(7, 9) },
      { index: 1, bytes: await pageWith(7) },
      { index: 2, bytes: await pageWith(7) }
    ]
    const merged = await mergePdfs(parts, { title: 't', createdAt: new Date() })
    const out = await PDFDocument.load(merged.bytes)
    expect(streamsIn(out)).toBe(3) // two pictures and one mask

    const contents = out.getPages().map((page) => {
      const pictures = page.node.Resources()?.lookup(name('XObject'), PDFDict)
      const picture = pictures?.lookup(name('X0')) as PDFRawStream
      expect(picture.dict.lookup(name('SMask'))).toBeInstanceOf(PDFRawStream)
      return picture.contents[0]
    })
    expect(contents).toEqual([7, 7, 7])
    // The report still counts what is on the pages
    expect(merged.images.count).toBe(4)
  })
})
