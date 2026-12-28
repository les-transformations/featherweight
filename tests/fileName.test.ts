import { describe, expect, it } from 'vitest'

import { pdfFileName, sanitizeFileName, suggestName } from '../src/lib/fileName'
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

  it('does not add it twice', () => {
    expect(pdfFileName('Handbook.pdf')).toBe('Handbook.pdf')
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

describe('suggestName', () => {
  it('one page goes by its own name', () => {
    expect(suggestName(['01 Cover'], 'Portfolio')).toBe('01 Cover')
  })

  it('more pages go by the name of the document', () => {
    expect(suggestName(['01 Cover', '02 About'], "Learner's Handbook")).toBe("Learner's Handbook")
    expect(suggestName([], 'Portfolio')).toBe('Portfolio')
  })

  it('page names follow the file name rules too', () => {
    expect(suggestName(['A/B: draft?'], 'doc')).toBe('A B draft')
  })
})
