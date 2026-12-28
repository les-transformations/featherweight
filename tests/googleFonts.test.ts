import { describe, expect, it } from 'vitest'

import { CATALOG_HOSTS, catalogEntry } from '../src/lib/fontCatalog'
import { googleFont } from '../src/lib/googleFonts'

const url = (family: string, style: string): string | undefined =>
  googleFont({ family, style })?.url

describe('googleFont', () => {
  it('knows the fonts Suraasa uses', () => {
    for (const [family, style] of [
      ['Noto Sans Arabic', 'SemiBold'],
      ['Noto Sans Devanagari', 'Regular'],
      ['IBM Plex Sans', 'Medium Italic'],
      ['IBM Plex Serif', 'Bold'],
      ['IBM Plex Mono', 'Regular'],
      ['DM Sans', 'ExtraBold'],
      ['Lato', 'Black Italic']
    ]) {
      expect(url(family, style), `${family} ${style}`).toBeDefined()
    }
  })

  it('has one fixed address per style', () => {
    expect(url('Noto Sans Arabic', 'Semi Bold')).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/@expo-google-fonts\/noto-sans-arabic@\d+\.\d+\.\d+\/600SemiBold\/NotoSansArabic_600SemiBold\.ttf$/
    )
    expect(url('IBM Plex Serif', 'Italic')).toMatch(
      /\/400Regular_Italic\/IBMPlexSerif_400Regular_Italic\.ttf$/
    )
    expect(CATALOG_HOSTS.some((host) => url('Caveat', 'Bold')?.startsWith(host))).toBe(true)
  })

  it('finds retired fonts in their older packages', () => {
    expect(url('Source Sans Pro', 'Bold')).toMatch(/@0\.2\.\d+\/SourceSansPro_700Bold\.ttf$/)
  })

  it('leaves out paid fonts and styles Google does not offer', () => {
    expect(url('Times New Roman', 'Regular')).toBeUndefined()
    expect(url('Gilroy', 'Bold')).toBeUndefined()
    expect(url('Pacifico', 'Bold')).toBeUndefined()
    expect(url('Recursive', 'Mono Casual Bold')).toBeUndefined()
  })

  it('the checked list goes first', () => {
    expect(catalogEntry({ family: 'Inter', style: 'Regular' })?.build).toBe('3.19')
    expect(catalogEntry({ family: 'Caveat', style: 'Bold' })?.weight).toBe(700)
  })
})
