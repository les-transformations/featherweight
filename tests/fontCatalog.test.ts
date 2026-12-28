import { describe, expect, it } from 'vitest'

import {
  CATALOG,
  CATALOG_HOSTS,
  catalogEntry,
  looseCatalogKey,
  outsideCatalog
} from '../src/lib/fontCatalog'

describe('catalogEntry', () => {
  it('finds the variable name Figma uses', () => {
    const entry = catalogEntry({ family: 'Pretendard Variable', style: 'SemiBold' })
    expect(entry).toBeDefined()
    expect(entry?.weight).toBe(600)
  })

  it('finds the name used when the static font is installed', () => {
    expect(catalogEntry({ family: 'Pretendard', style: 'Black' })?.weight).toBe(900)
  })

  it('null for an unknown family', () => {
    expect(catalogEntry({ family: 'Nexa', style: 'Heavy' })).toBeUndefined()
  })

  it('null for an unknown weight', () => {
    expect(catalogEntry({ family: 'Pretendard', style: 'UltraCondensed' })).toBeUndefined()
  })

  it('finds families in the extended catalogue', () => {
    expect(catalogEntry({ family: 'Nanum Gothic', style: 'ExtraBold' })?.weight).toBe(800)
    expect(catalogEntry({ family: 'Gothic A1', style: 'SemiBold' })?.weight).toBe(600)
    expect(catalogEntry({ family: 'IBM Plex Sans KR', style: 'Bold' })?.weight).toBe(700)
    expect(catalogEntry({ family: 'Spoqa Han Sans Neo', style: 'Medium' })?.weight).toBe(500)
    expect(catalogEntry({ family: 'Do Hyeon', style: 'Regular' })).toBeDefined()
  })

  it('finds names from inside the file', () => {
    const spaced = catalogEntry({ family: 'Nanum Gothic', style: 'Bold' })
    expect(catalogEntry({ family: 'NanumGothic', style: 'Bold' })?.url).toBe(spaced?.url)
    expect(catalogEntry({ family: 'Nanum Pen', style: 'Regular' })).toBeDefined()
  })

  it('Pretendard JP gets the JP file, never the KR one', () => {
    const entry = catalogEntry({ family: 'Pretendard JP', style: 'Regular' })
    expect(entry?.url).toContain('PretendardJP-Regular.ttf')
  })

  it('IBM Plex Sans KR has no weight above Bold', () => {
    expect(catalogEntry({ family: 'IBM Plex Sans KR', style: 'ExtraBold' })).toBeUndefined()
  })

  it('matches other spellings: spaces, case, Variable suffix, Regular Italic', () => {
    const semibold = catalogEntry({ family: 'Open Sans', style: 'SemiBold' })
    expect(semibold).toBeDefined()
    expect(catalogEntry({ family: 'Open Sans', style: 'Semi Bold' })?.url).toBe(semibold?.url)
    expect(catalogEntry({ family: 'open sans', style: 'semi-bold' })?.url).toBe(semibold?.url)
    expect(catalogEntry({ family: 'Roboto', style: 'Regular Italic' })?.url).toBe(
      catalogEntry({ family: 'Roboto', style: 'Italic' })?.url
    )
    expect(catalogEntry({ family: 'Noto Sans KR Variable', style: 'Bold' })?.url).toBe(
      catalogEntry({ family: 'Noto Sans KR', style: 'Bold' })?.url
    )
    expect(catalogEntry({ family: 'Lato', style: 'Normal' })).toBeUndefined()
    expect(catalogEntry({ family: 'Lato', style: 'Book' })).toBeUndefined()
    expect(catalogEntry({ family: 'Open Sans', style: 'Heavy' })).toBeUndefined()
  })

  it("Inter comes from the author's tag at 3.19, the version Figma bundles", () => {
    const regular = catalogEntry({ family: 'Inter', style: 'Regular' })
    expect(regular?.url).toBe(
      'https://cdn.jsdelivr.net/gh/rsms/inter@v3.19/docs/font-files/Inter-Regular.otf'
    )
    expect(regular?.source).toBe('inter')
    expect(catalogEntry({ family: 'Inter', style: 'Italic' })?.url).toContain('Inter-Italic.otf')
  })

  it('Inter styles match the same file as "Semi Bold" and "SemiBold"', () => {
    const spaced = catalogEntry({ family: 'Inter', style: 'Semi Bold' })
    expect(spaced?.weight).toBe(600)
    expect(spaced?.url).toContain('Inter-SemiBold.otf')
    expect(catalogEntry({ family: 'Inter', style: 'SemiBold' })?.url).toBe(spaced?.url)
    const italic = catalogEntry({ family: 'Inter', style: 'Extra Light Italic' })
    expect(italic?.weight).toBe(200)
    expect(italic?.italic).toBe(true)
    expect(fileNameOf(italic?.url)).toBe('Inter-ExtraLightItalic.otf')
    expect(catalogEntry({ family: 'Inter', style: 'Bold Italic' })?.url).toContain(
      'Inter-BoldItalic.otf'
    )
  })
})

function fileNameOf(url: string | undefined): string {
  return url?.split('/').pop() ?? ''
}

describe('CATALOG', () => {
  it('every address is inside allowedDomains', () => {
    for (const entry of CATALOG) {
      expect(CATALOG_HOSTS.some((host) => entry.url.startsWith(host))).toBe(true)
    }
  })

  it('https only', () => {
    expect(CATALOG.every((entry) => entry.url.startsWith('https://'))).toBe(true)
  })

  it('no duplicate family and style', () => {
    const keys = CATALOG.map((entry) => `${entry.family} ${entry.style}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('entries with the same loose key are the same file', () => {
    const byKey = new Map<string, Set<string>>()
    for (const entry of CATALOG) {
      const key = looseCatalogKey(entry.family, entry.style)
      const urls = byKey.get(key) ?? new Set<string>()
      urls.add(entry.url)
      byKey.set(key, urls)
    }
    for (const [key, urls] of byKey) expect(urls.size, key).toBe(1)
  })

  it('states the licence', () => {
    expect(CATALOG.every((entry) => entry.license.includes('Open Font License'))).toBe(true)
  })
})

describe('outsideCatalog', () => {
  it('returns only what cannot be found, without duplicates', () => {
    const out = outsideCatalog([
      { family: 'Pretendard Variable', style: 'Regular' },
      { family: 'Nexa', style: 'Heavy' },
      { family: 'Nexa', style: 'Heavy' }
    ])
    expect(out).toEqual([{ family: 'Nexa', style: 'Heavy' }])
  })
})
