import { emit } from '@create-figma-plugin/utilities'

import { fontKey } from '../lib/fontInventory'
import { FACTS_VERSION, FontFactsHandler, StoredFont } from '../lib/types'
import { createProbe, factsOf } from './fontkitAdapter'
import { loadStoredFontBytes } from './fontSource'

const inFlight = new Set<string>()
const failed = new Set<string>()

export async function backfillFontFacts(stored: readonly StoredFont[]): Promise<void> {
  for (const font of stored) {
    if (font.facts !== undefined && (font.facts.read ?? 0) >= FACTS_VERSION) continue
    const key = fontKey(font)
    if (inFlight.has(key) || failed.has(key)) continue
    inFlight.add(key)
    try {
      const bytes = await loadStoredFontBytes(font)
      if (bytes === undefined) {
        failed.add(key)
        continue
      }
      const facts = factsOf(createProbe(bytes))
      emit<FontFactsHandler>('font:facts', {
        ref: { family: font.family, style: font.style },
        facts
      })
    } catch {
      failed.add(key)
    } finally {
      inFlight.delete(key)
    }
  }
}
