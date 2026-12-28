import {
  FONT_INDEX_KEY,
  FONT_KEY_PREFIX,
  fontStorageKey,
  legacyFontStorageKey,
  removeFont,
  upsertFont
} from '../lib/fontStore'
import { createSerialQueue } from '../lib/serialQueue'
import { FontFileFacts, FontRef, StoredFont } from '../lib/types'

const queue = createSerialQueue()

export async function listFonts(): Promise<StoredFont[]> {
  const index = (await figma.clientStorage.getAsync(FONT_INDEX_KEY)) as StoredFont[] | undefined
  if (!Array.isArray(index)) return []
  return index
}

export function saveFont(font: StoredFont, bytes: Uint8Array): Promise<StoredFont[]> {
  return queue(async () => {
    await figma.clientStorage.setAsync(fontStorageKey(font), bytes)
    await figma.clientStorage.deleteAsync(legacyFontStorageKey(font))
    const next = upsertFont(await listFonts(), font)
    await figma.clientStorage.setAsync(FONT_INDEX_KEY, next)
    return next
  })
}

export function setFontFacts(ref: FontRef, facts: FontFileFacts): Promise<StoredFont[]> {
  return queue(async () => {
    const next = (await listFonts()).map((font) =>
      font.family === ref.family && font.style === ref.style ? { ...font, facts } : font
    )
    await figma.clientStorage.setAsync(FONT_INDEX_KEY, next)
    return next
  })
}

export function deleteFont(ref: FontRef): Promise<StoredFont[]> {
  return queue(async () => {
    await figma.clientStorage.deleteAsync(fontStorageKey(ref))
    await figma.clientStorage.deleteAsync(legacyFontStorageKey(ref))
    const next = removeFont(await listFonts(), ref)
    await figma.clientStorage.setAsync(FONT_INDEX_KEY, next)
    return next
  })
}

export function clearFonts(): Promise<StoredFont[]> {
  return queue(async () => {
    for (const key of await figma.clientStorage.keysAsync()) {
      if (key.startsWith(FONT_KEY_PREFIX)) await figma.clientStorage.deleteAsync(key)
    }
    await figma.clientStorage.setAsync(FONT_INDEX_KEY, [])
    return []
  })
}

export function pruneOrphanFonts(): Promise<number> {
  return queue(async () => {
    const keys = await figma.clientStorage.keysAsync()
    const existing = new Set(keys)
    const referenced = new Set<string>()
    for (const font of await listFonts()) {
      referenced.add(fontStorageKey(font))
      if (!existing.has(fontStorageKey(font))) referenced.add(legacyFontStorageKey(font))
    }
    const orphans = keys.filter((key) => key.startsWith(FONT_KEY_PREFIX) && !referenced.has(key))
    for (const key of orphans) await figma.clientStorage.deleteAsync(key)
    return orphans.length
  })
}

export async function readFontBytes(ref: FontRef): Promise<Uint8Array | undefined> {
  const bytes = (await figma.clientStorage.getAsync(fontStorageKey(ref))) as Uint8Array | undefined
  if (bytes instanceof Uint8Array) return bytes

  const legacyKey = legacyFontStorageKey(ref)
  const legacy = (await figma.clientStorage.getAsync(legacyKey)) as Uint8Array | undefined
  if (!(legacy instanceof Uint8Array)) return undefined
  void queue(async () => {
    await figma.clientStorage.setAsync(fontStorageKey(ref), legacy)
    await figma.clientStorage.deleteAsync(legacyKey)
  }).catch(() => undefined)
  return legacy
}
