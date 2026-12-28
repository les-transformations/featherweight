import { normalizeName, staticFamily } from './fontFolder'
import { GOOGLE_FONTS_DATA } from './googleFontsData'
import { FontRef } from './types'

export type GoogleFont = { weight: number; italic: boolean; url: string }

type Row = { prefix: string; slug: string; version: string; styles: number }

const WEIGHTS: ReadonlyArray<readonly [string, ...string[]]> = [
  ['Thin'],
  ['ExtraLight', 'ultralight'],
  ['Light'],
  ['Regular', ''],
  ['Medium'],
  ['SemiBold', 'demibold'],
  ['Bold'],
  ['ExtraBold', 'ultrabold'],
  ['Black']
]

let rows: Map<string, Row> | null = null

function rowOf(family: string): Row | undefined {
  if (rows === null) {
    rows = new Map()
    for (const line of GOOGLE_FONTS_DATA.trim().split('\n')) {
      const [prefix, slug, version, styles] = line.split(' ')
      rows.set(normalizeName(prefix), { prefix, slug, version, styles: parseInt(styles, 36) })
    }
  }
  return rows.get(normalizeName(staticFamily(family)))
}

export function isGoogleFamily(family: string): boolean {
  return rowOf(family) !== undefined
}

/** Where to download a style of a free Google font. Undefined for any other font, or a style Google doesn't offer */
export function googleFont(ref: FontRef): GoogleFont | undefined {
  const row = rowOf(ref.family)
  if (row === undefined) return undefined

  const style = normalizeName(ref.style)
  const italic = /(italic|oblique)$/.test(style)
  const name = style.replace(/(italic|oblique)$/, '')
  const at = WEIGHTS.findIndex((names) => names.some((known) => known.toLowerCase() === name))
  if (at === -1 || (row.styles & (1 << (at + (italic ? WEIGHTS.length : 0)))) === 0)
    return undefined

  const weight = (at + 1) * 100
  const folder = `${weight}${WEIGHTS[at][0]}${italic ? '_Italic' : ''}`
  const file = `${row.prefix}_${folder}.ttf`
  // Packages before 0.3, which only retired families still use, keep every file in one folder
  const path = /^0\.[0-2]\./.test(row.version) ? file : `${folder}/${file}`
  return {
    weight,
    italic,
    url: `https://cdn.jsdelivr.net/npm/@expo-google-fonts/${row.slug}@${row.version}/${path}`
  }
}
