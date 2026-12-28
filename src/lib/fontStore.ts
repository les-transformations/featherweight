import { CLIENT_STORAGE_LIMIT, FontRef, StoredFont } from './types'

export const FONT_INDEX_KEY = 'sheaf.fonts.v1'
export const FONT_KEY_PREFIX = 'sheaf.font.'

export function fontStorageKey(ref: FontRef): string {
  return `${FONT_KEY_PREFIX}${encodeURIComponent(ref.family)}|${encodeURIComponent(ref.style)}`
}

export function legacyFontStorageKey(ref: FontRef): string {
  const slug = (value: string): string => value.replace(/[^A-Za-z0-9\uac00-\ud7a3]+/g, '')
  return `${FONT_KEY_PREFIX}${slug(ref.family)}.${slug(ref.style)}`
}

export function isSameFont(a: FontRef, b: FontRef): boolean {
  return a.family === b.family && a.style === b.style
}

export function findStored(fonts: readonly StoredFont[], ref: FontRef): StoredFont | undefined {
  return fonts.find((font) => isSameFont(font, ref))
}

export function upsertFont(fonts: readonly StoredFont[], next: StoredFont): StoredFont[] {
  const rest = fonts.filter((font) => !isSameFont(font, next))
  return [...rest, next].sort(
    (a, b) =>
      a.family.localeCompare(b.family) ||
      a.weight - b.weight ||
      (a.italic ? 1 : 0) - (b.italic ? 1 : 0)
  )
}

export function removeFont(fonts: readonly StoredFont[], ref: FontRef): StoredFont[] {
  return fonts.filter((font) => !isSameFont(font, ref))
}

export function usedBytes(fonts: readonly StoredFont[]): number {
  return fonts.reduce((sum, font) => sum + font.byteLength, 0)
}

export function remainingBytes(fonts: readonly StoredFont[]): number {
  return Math.max(0, CLIENT_STORAGE_LIMIT - usedBytes(fonts))
}

export function fitsWithin(
  fonts: readonly StoredFont[],
  ref: FontRef,
  byteLength: number
): boolean {
  const others = removeFont(fonts, ref)
  return usedBytes(others) + byteLength <= CLIENT_STORAGE_LIMIT
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
