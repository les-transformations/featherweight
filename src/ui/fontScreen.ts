import { FontFacts, screenFontFile, weightMismatch } from '../lib/fontFile'
import { weightName } from '../lib/fontInventory'
import { fitsWithin, formatBytes } from '../lib/fontStore'
import { formatReason, t } from '../lib/i18n'
import { FontUsage, StoredFont } from '../lib/types'
import { FontProbe } from './fontkitAdapter'
import { SaveRequest } from './fontScanSave'

export type Notice = { message: string; error: boolean }

export type UploadVerdict =
  | { ok: true; save: SaveRequest; notice?: Notice }
  | {
      ok: false
      notice: Notice
      storage?: boolean
      save?: SaveRequest
    }

export function screenUpload(
  packed: Uint8Array,
  fileName: string,
  probe: FontProbe,
  facts: FontFacts,
  font: FontUsage,
  all: readonly StoredFont[]
): UploadVerdict {
  const verdict = screenFontFile(facts)
  if (!verdict.ok)
    return { ok: false, notice: { message: formatReason(verdict.reason), error: true } }

  const save: SaveRequest = {
    font: {
      family: font.family,
      style: font.style,
      weight: font.weight,
      italic: font.italic,
      byteLength: packed.length,
      numGlyphs: probe.numGlyphs,
      codePoints: probe.characterSet.length,
      fileName,
      facts
    },
    bytes: packed
  }

  if (!fitsWithin(all, font, packed.length)) {
    return {
      ok: false,
      notice: {
        message: t('fonts.storageFull', { size: formatBytes(packed.length) }),
        error: true
      },
      storage: true,
      save
    }
  }

  const mismatch = weightMismatch(facts, { weight: font.weight, italic: font.italic })
  const notice: Notice | undefined = mismatch.differs
    ? {
        message: t('fontFile.weightMismatch', {
          fileStyle: weightName(mismatch.fileWeight, mismatch.fileItalic),
          slotStyle: `${font.family} ${font.style}`
        }),
        error: true
      }
    : undefined

  return { ok: true, notice, save }
}
