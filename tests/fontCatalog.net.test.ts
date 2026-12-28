import * as fontkit from 'fontkit'
import { describe, expect, it } from 'vitest'

import { CATALOG, CATALOG_HOSTS, CatalogEntry } from '../src/lib/fontCatalog'

const enabled = process.env.CATALOG_NET === '1'

const byUrl = new Map<string, CatalogEntry>()
for (const entry of CATALOG) {
  if (!byUrl.has(entry.url)) byUrl.set(entry.url, entry)
}

const HANGUL = ['\uac00', '\ud55c', '\uae00', '\uace0'].map((char) => char.codePointAt(0) ?? 0)
const LATIN = ['A', 'z', '0'].map((char) => char.codePointAt(0) ?? 0)

describe.runIf(enabled)('catalogue check against the real files', () => {
  for (const [url, entry] of byUrl) {
    it.concurrent(
      `${entry.family} ${entry.style} — ${url.split('/').pop()}`,
      { timeout: 120_000 },
      async () => {
        expect(CATALOG_HOSTS.some((host) => url.startsWith(host))).toBe(true)

        const response = await fetch(url)
        expect(response.status).toBe(200)

        const bytes = Buffer.from(await response.arrayBuffer())
        const font = fontkit.create(bytes) as fontkit.Font

        const tables = Object.keys(
          (font as unknown as { directory: { tables: Record<string, unknown> } }).directory.tables
        )
        expect(tables.some((name) => name === 'glyf' || name.trim() === 'CFF')).toBe(true)
        expect(Object.keys(font.variationAxes)).toEqual([])

        const weightClass = (font['OS/2'] as { usWeightClass?: number } | null)?.usWeightClass
        const tolerated =
          entry.weight === 100
            ? [100, 250]
            : entry.weight === 200
              ? [200, 250, 275]
              : [entry.weight]
        expect(tolerated).toContain(weightClass)

        const required = entry.hangul ? [...HANGUL, ...LATIN] : LATIN
        for (const point of required) {
          expect(font.hasGlyphForCodePoint(point)).toBe(true)
        }

        const flags = (font['OS/2'] as { fsSelection?: { italic?: boolean } } | null)?.fsSelection
        expect(flags?.italic ?? false).toBe(entry.italic)
      }
    )
  }
})

describe.runIf(!enabled)('catalogue check against the real files (skipped)', () => {
  it('needs CATALOG_NET=1 to run the real check', () => {
    expect(byUrl.size).toBeGreaterThan(0)
  })
})
