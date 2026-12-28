import { describe, expect, it, vi } from 'vitest'

const { encode } = vi.hoisted(() => ({ encode: vi.fn<() => Uint8Array>() }))
vi.mock('fontkit', () => ({
  create: () => ({
    familyName: 'Fake',
    createSubset: () => ({ includeGlyph: () => 0, encode })
  })
}))

import { FACTS_VERSION } from '../src/lib/types'
import { factsOf, pdfLibFontkit } from '../src/ui/fontkitAdapter'

type Stream = { on: (event: string, callback: (payload: unknown) => void) => Stream }
type FontLike = { createSubset: () => { encodeStream: () => Stream } }

function encodeStream(): Stream {
  const adapter = pdfLibFontkit() as unknown as { create: (bytes: Uint8Array) => FontLike }
  return adapter
    .create(new Uint8Array([0]))
    .createSubset()
    .encodeStream()
}

function collect(
  stream: Stream
): Promise<{ chunks: Uint8Array[]; ended: boolean; error: unknown }> {
  return new Promise((resolve) => {
    const state = { chunks: [] as Uint8Array[], ended: false, error: undefined as unknown }
    stream
      .on('data', (chunk) => state.chunks.push(chunk as Uint8Array))
      .on('end', () => {
        state.ended = true
        resolve(state)
      })
      .on('error', (error) => {
        state.error = error
        resolve(state)
      })
  })
}

describe('pdfLibFontkit — encodeStream', () => {
  it('streams the encode result as data, then end', async () => {
    encode.mockReturnValueOnce(new Uint8Array([1, 2, 3]))

    const result = await collect(encodeStream())

    expect(result.chunks).toEqual([new Uint8Array([1, 2, 3])])
    expect(result.ended).toBe(true)
    expect(result.error).toBeUndefined()
  })

  it("turns a throw in encode into an error event, or pdf-lib's save() would wait forever", async () => {
    encode.mockImplementationOnce(() => {
      throw new Error('loca offsets missing')
    })

    const result = await collect(encodeStream())

    expect(result.error).toBeInstanceOf(Error)
    expect((result.error as Error).message).toBe('loca offsets missing')
    expect(result.chunks).toEqual([])
    expect(result.ended).toBe(false)
  })
})

describe('factsOf: detecting italics', () => {
  const facts = (font: Record<string, unknown>): boolean | undefined =>
    factsOf(font as unknown as Parameters<typeof factsOf>[0]).italic
  const base = {
    directory: { tables: {} },
    'OS/2': { usWeightClass: 500, fsSelection: { italic: false } }
  }

  it('italic by name even with every bit off (macOS Helvetica Neue Medium Italic)', () => {
    expect(
      facts({
        ...base,
        head: { macStyle: { italic: false } },
        post: { italicAngle: 0 },
        subfamilyName: 'Medium Italic'
      })
    ).toBe(true)
  })

  it('italic with only the head bit (Thin Italic) or only an italicAngle', () => {
    expect(facts({ ...base, head: { macStyle: { italic: true } }, subfamilyName: 'Thin' })).toBe(
      true
    )
    expect(facts({ ...base, post: { italicAngle: -12 }, subfamilyName: 'Book' })).toBe(true)
  })

  it('upright without any signal, unknown without any information', () => {
    expect(
      facts({
        ...base,
        head: { macStyle: { italic: false } },
        post: { italicAngle: 0 },
        subfamilyName: 'Medium'
      })
    ).toBe(false)
    expect(facts({ directory: { tables: {} } })).toBeUndefined()
  })
})

describe('factsOf: embedding flag (OS/2 fsType)', () => {
  const facts = (fsType: unknown): ReturnType<typeof factsOf> =>
    factsOf({
      directory: { tables: {} },
      'OS/2': { usWeightClass: 400, fsType }
    } as unknown as Parameters<typeof factsOf>[0])

  it('the least restrictive of several bits: Futura Medium (Restricted+Preview) is Preview', () => {
    expect(facts({ noEmbedding: true, viewOnly: true }).embedding).toBe('preview')
    expect(facts({ noEmbedding: true }).embedding).toBe('restricted')
    expect(facts({ editable: true }).embedding).toBe('editable')
    expect(facts({}).embedding).toBe('installable')
    expect(facts({ bitmapOnly: true, editable: true }).embedding).toBe('bitmap-only')
  })

  it('reads numbers too: 0x0002 Restricted, 0x0006 Preview, 0x0108 Editable + No subsetting', () => {
    expect(facts(0x0002).embedding).toBe('restricted')
    expect(facts(0x0006).embedding).toBe('preview')
    expect(facts(0x0108)).toMatchObject({ embedding: 'editable', noSubsetting: true })
    expect(facts(0).noSubsetting).toBe(false)
  })

  it('unknown without OS/2', () => {
    const none = factsOf({ directory: { tables: {} } } as unknown as Parameters<typeof factsOf>[0])
    expect(none.embedding).toBeUndefined()
    expect(none.noSubsetting).toBeUndefined()
  })
})

describe('factsOf: version of the facts (read)', () => {
  it('records the current version on every read, meaning "checked" rather than "has a value"', () => {
    const bare = factsOf({ directory: { tables: {} } } as unknown as Parameters<typeof factsOf>[0])
    expect(bare.read).toBe(FACTS_VERSION)
    expect(bare.embedding).toBeUndefined()
    expect(bare.version).toBeUndefined()
  })
})
