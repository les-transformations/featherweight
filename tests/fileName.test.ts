import { describe, expect, it } from 'vitest'

import { pdfFileName, pdfTitle, sanitizeFileName, suggestFileName } from '../src/lib/fileName'
import { isTimeoutError, withTimeout } from '../src/lib/withTimeout'

describe('sanitizeFileName', () => {
  it('keeps non-Latin letters and spaces', () => {
    expect(sanitizeFileName('\uae40\ucca0\uc218 \uc774\ub825\uc11c 2026')).toBe(
      '\uae40\ucca0\uc218 \uc774\ub825\uc11c 2026'
    )
  })

  it('removes path and reserved characters', () => {
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a b c d e f g h i j')
  })

  it('removes control characters', () => {
    expect(sanitizeFileName('\u0000\uc774\ub825\u001f\uc11c')).toBe('\uc774\ub825\uc11c')
  })

  it('trims dots and spaces at both ends', () => {
    expect(sanitizeFileName(' ..\uc774\ub825\uc11c. ')).toBe('\uc774\ub825\uc11c')
  })

  it('trims dots and spaces left at the end after cutting', () => {
    expect(sanitizeFileName(`${'\uac00'.repeat(119)}.\uac00\ub098`)).toBe('\uac00'.repeat(119))
  })

  it('cuts by character, never through an emoji', () => {
    const name = sanitizeFileName(`${'\uac00'.repeat(119)}😀\ub098`)
    expect(name).toBe(`${'\uac00'.repeat(119)}😀`)
    expect([...name]).toHaveLength(120)
  })

  it('adds an underscore to Windows device names', () => {
    expect(sanitizeFileName('CON')).toBe('CON_')
    expect(sanitizeFileName('lpt1')).toBe('lpt1_')
    expect(sanitizeFileName('console')).toBe('console')
  })

  it('falls back to the default when nothing is left', () => {
    expect(sanitizeFileName('///')).toBe('Featherweight')
    expect(sanitizeFileName('   ')).toBe('Featherweight')
  })

  it('cuts names that are too long', () => {
    expect(sanitizeFileName('\uac00'.repeat(300)).length).toBe(120)
  })
})

describe('pdfFileName', () => {
  it('adds the extension', () => {
    expect(pdfFileName('\ud3ec\ud2b8\ud3f4\ub9ac\uc624')).toBe('\ud3ec\ud2b8\ud3f4\ub9ac\uc624.pdf')
    expect(pdfFileName('a/b')).toBe('a b.pdf')
  })
})

describe('pdfTitle', () => {
  it('drops the extension and the timestamp of a suggested name', () => {
    const suggested = suggestFileName(['a', 'b'], "Learner's Handbook", new Date(2026, 11, 28))
    expect(pdfTitle(`${suggested}.pdf`)).toBe("Learner's Handbook")
  })

  it('leaves other names and other numbers alone', () => {
    expect(pdfTitle('Handbook_2026.pdf')).toBe('Handbook_2026')
    expect(pdfTitle('Handbook')).toBe('Handbook')
    expect(pdfTitle('_20261228144031.pdf')).toBe('_20261228144031')
  })
})

describe('withTimeout', () => {
  it('returns the value when it finishes in time', async () => {
    await expect(withTimeout(Promise.resolve(42), 100, 'x')).resolves.toBe(42)
  })

  it('times out when late', async () => {
    const slow = new Promise((resolve) => setTimeout(resolve, 200))
    await expect(withTimeout(slow, 20, '\ud45c\uc9c0')).rejects.toThrow('\ud45c\uc9c0')
  })

  it('a timeout error can be told apart', async () => {
    const slow = new Promise((resolve) => setTimeout(resolve, 200))
    const error = await withTimeout(slow, 20, 'x').catch((e: unknown) => e)
    expect(isTimeoutError(error)).toBe(true)
    expect(isTimeoutError(new Error('\uadf8\ub0e5 \uc5d0\ub7ec'))).toBe(false)
  })

  it('passes the original error through', async () => {
    await expect(withTimeout(Promise.reject(new Error('\uc6d0\ubcf8')), 100, 'x')).rejects.toThrow(
      '\uc6d0\ubcf8'
    )
  })
})

describe('suggestFileName', () => {
  const NOW = new Date('2026-08-21T13:39:11')

  it('one frame: its name plus a timestamp', () => {
    expect(suggestFileName(['\uc774\ub825\uc11c_\uad6d\ubb38'], 'Playground', NOW)).toBe(
      '\uc774\ub825\uc11c_\uad6d\ubb38_20260821133911'
    )
  })

  it('several frames: document name plus a timestamp, so exports do not overwrite each other', () => {
    expect(suggestFileName(['01 Cover', '02 About'], 'Portfolio', NOW)).toBe(
      'Portfolio_20260821133911'
    )
  })

  it('no selection: document name plus a timestamp', () => {
    expect(suggestFileName([], 'Portfolio', NOW)).toBe('Portfolio_20260821133911')
  })

  it('frame names follow the file name rules too', () => {
    expect(suggestFileName(['A/B: draft?'], 'doc', NOW)).toBe('A B draft_20260821133911')
  })

  it('pads single-digit month, day, hour, minute and second', () => {
    expect(suggestFileName(['x'], 'doc', new Date('2026-01-05T09:07:03'))).toBe('x_20260105090703')
  })
})
