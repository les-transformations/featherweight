import { emit } from '@create-figma-plugin/utilities'

import { extractFace } from '../lib/fontCollection'
import { rankFontFiles } from '../lib/fontFolder'
import { formatReason, t } from '../lib/i18n'
import { FontSaveHandler, FontUsage, StoredFont } from '../lib/types'
import { screenFontFile } from '../lib/fontFile'
import { collectionFaces, createProbe, factsOf, FontProbe, namesOf } from './fontkitAdapter'
import { packFont } from './fontPack'
import { Notice, screenUpload } from './fontScreen'

export async function uploadFontFile(
  file: File,
  font: FontUsage,
  all: StoredFont[],
  onNotice: (notice: Notice) => void
): Promise<void> {
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer())
  let fileName = file.name

  let probe: FontProbe
  try {
    const faces = collectionFaces(bytes)
    if (faces !== null) {
      const candidates = faces.map((face, index) => {
        const facts = factsOf(face)
        return {
          ...namesOf(face),
          fileName: file.name,
          weightClass: facts.weightClass,
          italic: facts.italic,
          index,
          verdict: screenFontFile(facts)
        }
      })
      const ranked = rankFontFiles(font, candidates)
      const pick = ranked.find((candidate) => candidate.verdict.ok)
      if (pick === undefined) {
        const unusable = ranked[0]
        if (unusable !== undefined && !unusable.verdict.ok) {
          onNotice({ message: formatReason(unusable.verdict.reason), error: true })
          return
        }
        const listed = candidates
          .slice(0, 8)
          .map((candidate) => `${candidate.family} ${candidate.subfamily}`)
        if (candidates.length > 8) listed.push('…')
        onNotice({
          message: t('font.ttcNoFace', {
            family: font.family,
            style: font.style,
            faces: listed.join(', ')
          }),
          error: true
        })
        return
      }
      bytes = extractFace(bytes, pick.index)
      fileName = `${file.name} (${pick.subfamily})`
    }
    probe = createProbe(bytes)
  } catch {
    onNotice({ message: t('fonts.parseError', { file: file.name }), error: true })
    return
  }

  const verdict = screenUpload(await packFont(bytes), fileName, probe, factsOf(probe), font, all)
  if (!verdict.ok) {
    onNotice(verdict.notice)
    return
  }
  if (verdict.notice !== undefined) onNotice(verdict.notice)
  emit<FontSaveHandler>('font:save', verdict.save)
}
