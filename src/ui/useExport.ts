import { emit, on } from '@create-figma-plugin/utilities'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'

import {
  CancelHandler,
  DoneHandler,
  DoneReport,
  ErrorHandler,
  ExportHandler,
  FitDirectHandler,
  FitDirectResultHandler,
  FitMeasuredHandler,
  FitReport,
  PdfPart,
  PdfPartHandler,
  Progress,
  ProgressHandler,
  Reason,
  Settings,
  StoredFont,
  ToastHandler
} from '../lib/types'
import { pdfTitle } from '../lib/fileName'
import { formatBytes } from '../lib/fontStore'
import { formatReason, t } from '../lib/i18n'
import { processedImagesArePresent } from '../lib/pdfIntegrity'
import { forgetOriginals, ownImageSizes } from './imageCache'
import { savedSource } from '../lib/fitToSize'
import { downloadPdf, ImageWeight, MergeOutput, mergePdfs, OutlineCost } from './pdf'
import { patchFitParts } from './pdfDirect'
import { drawTextLayer, FontCache } from './textLayer'
import { loadFontBytes } from './fontSource'

export type ExportReport = {
  fileName: string
  byteLength: number
  pageCount: number
  elapsedMs: number
  skipped: DoneReport['skipped']
  imagesProcessed: number
  imagesCropped: number
  imagesRecovered: number
  textDrawn: number
  fallbacks: Array<{ nodeId: string; reason: Reason }>
  imageWarnings: Array<{ nodeId: string; reason: Reason }>
  textEmbedded: boolean
  substitutions: Array<{ family: string; chars: string[] }>
  fit: FitReport | null
  outlines: OutlineCost
  images: ImageWeight
  extractable: string[]
}

export type ExportState = {
  busy: boolean
  progress: Progress | null
  report: ExportReport | null
  error: string | null
  start: (order: string[], settings: Settings, fileName: string) => void
  retry: () => void
  dismiss: () => void
  cancel: () => void
}

function extractableText(parts: readonly PdfPart[]): string[] {
  return [...parts]
    .sort((a, b) => a.index - b.index)
    .flatMap((part) => part.text.map((run) => run.characters))
    .filter((line) => line.trim().length > 0)
}

function groupSubstitutions(
  items: readonly { family: string; chars: string[] }[]
): Array<{ family: string; chars: string[] }> {
  const byFamily = new Map<string, Set<string>>()
  for (const item of items) {
    const chars = byFamily.get(item.family) ?? new Set<string>()
    for (const char of item.chars) chars.add(char)
    byFamily.set(item.family, chars)
  }
  return [...byFamily.entries()].map(([family, chars]) => ({ family, chars: [...chars].sort() }))
}

function imageBytesOf(parts: readonly PdfPart[]): number {
  return parts.reduce((sum, part) => sum + part.stats.bytesAfter + part.stats.bytesUntouched, 0)
}

function previewReport(): ExportReport | null {
  return (window as { __PREVIEW_REPORT__?: ExportReport }).__PREVIEW_REPORT__ ?? null
}

export function useExport(
  storedFonts: StoredFont[],
  embedText: boolean,
  keepLinks: boolean,
  glyphFallback: boolean
): ExportState {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [report, setReport] = useState<ExportReport | null>(previewReport)
  const [error, setError] = useState<string | null>(null)

  const parts = useRef<PdfPart[]>([])
  const measured = useRef<{ parts: PdfPart[]; merged: MergeOutput | null } | null>(null)
  const directBase = useRef<{ parts: PdfPart[]; merged: MergeOutput } | null>(null)
  const best = useRef<{ parts: PdfPart[]; merged: MergeOutput } | null>(null)
  const startedAt = useRef(0)
  const run = useRef(0)
  const active = useRef(false)
  const fonts = useRef<StoredFont[]>(storedFonts)
  const wantsText = useRef(embedText)
  const wantsLinks = useRef(keepLinks)
  const wantsFallback = useRef(glyphFallback)
  fonts.current = storedFonts
  wantsText.current = embedText
  wantsLinks.current = keepLinks
  wantsFallback.current = glyphFallback

  useEffect(() => {
    const offProgress = on<ProgressHandler>('progress', (progress) => {
      if (active.current) setProgress(progress)
    })

    const offPart = on<PdfPartHandler>('pdf:part', (part) => {
      if (active.current) parts.current.push(part)
    })

    const offDone = on<DoneHandler>('done', (done) => {
      void finish(done)
    })

    const offError = on<ErrorHandler>('error', (payload) => {
      if (!active.current) return
      active.current = false
      parts.current = []
      measured.current = null
      directBase.current = null
      best.current = null
      forgetOriginals()
      setError(payload.message)
      setBusy(false)
      setProgress(null)
    })

    async function mergeCollected(collected: PdfPart[], fileName: string): Promise<MergeOutput> {
      let cache: FontCache | null = null

      return await mergePdfs(collected, {
        title: pdfTitle(fileName),
        createdAt: new Date(),
        ownImageSizes: ownImageSizes(),
        drawText: wantsText.current
          ? async (document, page, index, tags) => {
              const part = collected.find((candidate) => candidate.index === index)
              if (part === undefined || part.text.length === 0)
                return { drawn: 0, fallbacks: [], substitutions: [] }
              cache ??= new FontCache(document, fonts.current, (font) => loadFontBytes(font))
              const options = { links: wantsLinks.current, glyphFallback: wantsFallback.current }
              return await drawTextLayer(page, part.text, cache, undefined, options, tags)
            }
          : undefined
      })
    }

    async function measure(done: DoneReport, collected: PdfPart[]): Promise<void> {
      const mine = run.current
      try {
        const merged = await mergeCollected(collected, done.fileName)
        if (mine !== run.current) return
        const imagesValid = processedImagesArePresent(collected, merged.images.count)
        if (imagesValid) {
          measured.current = { parts: collected, merged }
          directBase.current ??= { parts: collected, merged }
          if (done.keepUnder !== undefined && merged.bytes.length <= done.keepUnder) {
            best.current = { parts: collected, merged }
          }
        } else {
          console.warn(
            '[fit] rejected PDF measurement: processed images are absent; retrying the Figma export'
          )
        }
        emit<FitMeasuredHandler>('fit:measured', {
          reqId: done.reqId ?? '',
          pdfBytes: merged.bytes.length,
          imageBytes: imageBytesOf(collected),
          pdfImageBytes: merged.images.bytes,
          pdfOwnImageBytes: merged.images.own,
          imagesValid
        })
      } catch {
        if (mine !== run.current) return
        measured.current = { parts: collected, merged: null }
        emit<FitMeasuredHandler>('fit:measured', {
          reqId: done.reqId ?? '',
          pdfBytes: 0,
          imageBytes: 0,
          pdfImageBytes: 0,
          pdfOwnImageBytes: 0,
          imagesValid: true
        })
      }
    }

    const offDirect = on<FitDirectHandler>('fit:direct', (payload) => {
      const mine = run.current
      void (async (): Promise<void> => {
        const base = directBase.current
        if (base === null) {
          emit<FitDirectResultHandler>('fit:direct:result', {
            reqId: payload.reqId,
            ok: false,
            reason: 'direct: baseline PDF is unavailable'
          })
          return
        }

        try {
          const patched = await patchFitParts(
            base.parts,
            payload.pages,
            payload.baselineProfile,
            payload.profile
          )
          const merged = await mergeCollected(patched.parts, payload.fileName)
          if (mine !== run.current || !active.current) {
            emit<FitDirectResultHandler>('fit:direct:result', {
              reqId: payload.reqId,
              ok: false,
              reason: 'direct: export cancelled'
            })
            return
          }
          measured.current = { parts: patched.parts, merged }
          if (merged.bytes.length <= payload.targetBytes) {
            best.current = { parts: patched.parts, merged }
          }
          console.log(
            '[fit] direct PDF attempt',
            merged.bytes.length,
            `bytes; replaced ${patched.matched}, kept baseline ${patched.skipped}; skipped second Figma export`
          )
          emit<FitDirectResultHandler>('fit:direct:result', {
            reqId: payload.reqId,
            ok: true,
            pdfBytes: merged.bytes.length,
            pdfImageBytes: merged.images.bytes,
            pdfOwnImageBytes: merged.images.own,
            complete: patched.complete
          })
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          if (mine === run.current && active.current) {
            console.warn('[fit] direct PDF fallback:', reason)
          }
          emit<FitDirectResultHandler>('fit:direct:result', {
            reqId: payload.reqId,
            ok: false,
            reason
          })
        }
      })()
    })

    async function finish(done: DoneReport): Promise<void> {
      const mine = run.current
      const arrived = parts.current
      parts.current = []

      if (done.cancelled || !active.current) {
        measured.current = null
        directBase.current = null
        best.current = null
        forgetOriginals()
        return
      }

      if (done.measureOnly === true) {
        await measure(done, arrived)
        return
      }

      const stash = measured.current
      const kept = best.current
      const baseline = directBase.current
      measured.current = null
      directBase.current = null
      best.current = null
      forgetOriginals()

      const source = savedSource(
        arrived.length > 0,
        kept !== null,
        done.saveBest === true,
        done.saveBaseline === true,
        baseline !== null
      )
      const collected =
        source === 'arrived'
          ? arrived
          : source === 'best'
            ? (kept?.parts ?? [])
            : source === 'baseline'
              ? (baseline?.parts ?? [])
              : (stash?.parts ?? [])
      const premerged =
        source === 'arrived'
          ? null
          : source === 'best'
            ? (kept?.merged ?? null)
            : source === 'baseline'
              ? (baseline?.merged ?? null)
              : (stash?.merged ?? null)

      try {
        if (collected.length === 0) {
          setError(t('export.nothing'))
          setReport({
            fileName: done.fileName,
            byteLength: 0,
            pageCount: 0,
            elapsedMs: Date.now() - startedAt.current,
            skipped: done.skipped,
            imagesProcessed: 0,
            imagesCropped: 0,
            imagesRecovered: 0,
            textDrawn: 0,
            fallbacks: [],
            imageWarnings: [],
            textEmbedded: wantsText.current,
            substitutions: [],
            fit: done.fit ?? null,
            outlines: { fonts: 0, vectorBytes: 0 },
            images: { count: 0, bytes: 0, own: 0 },
            extractable: []
          })
          return
        }

        const merged = premerged ?? (await mergeCollected(collected, done.fileName))
        if (mine !== run.current) return

        if (merged.textFallbacks.length > 0) {
          setError(
            t('export.textLost', {
              count: merged.textFallbacks.length,
              reason: formatReason(merged.textFallbacks[0].reason)
            })
          )
          return
        }

        const bytes = merged.bytes
        downloadPdf(bytes, done.fileName)
        emit<ToastHandler>(
          'toast',
          t('report.saved', { file: done.fileName, size: formatBytes(bytes.length) })
        )

        const union = (pick: (part: PdfPart) => readonly string[]): number =>
          new Set(collected.flatMap((part) => pick(part))).size
        const stats = {
          imagesProcessed: union((part) => part.stats.imagesProcessed),
          imagesCropped: union((part) => part.stats.imagesCropped),
          imagesRecovered: union((part) => part.stats.imagesRecovered),
          fallbacks: collected.flatMap((part) => part.stats.fallbacks),
          imageWarnings: collected.flatMap((part) => part.stats.imageWarnings)
        }
        const distinctImages = new Set(collected.flatMap((part) => part.stats.imageHashes))

        setReport({
          fileName: done.fileName,
          byteLength: bytes.length,
          pageCount: merged.pageCount,
          elapsedMs: Date.now() - startedAt.current,
          skipped: done.skipped,
          imagesProcessed: stats.imagesProcessed,
          imagesCropped: stats.imagesCropped,
          imagesRecovered: stats.imagesRecovered,
          textDrawn: merged.textDrawn,
          substitutions: groupSubstitutions(merged.textSubstitutions),
          fallbacks: [...stats.fallbacks, ...merged.textFallbacks],
          imageWarnings: stats.imageWarnings,
          textEmbedded: wantsText.current,
          fit: logFit(done.fit ?? null, bytes.length),
          outlines: merged.outlines,
          images: {
            count: distinctImages.size,
            bytes: merged.images.bytes,
            own: merged.images.own
          },
          extractable: extractableText(collected)
        })
        setError(null)
      } catch (mergeError) {
        if (mine !== run.current) return
        setError(mergeError instanceof Error ? mergeError.message : String(mergeError))
      } finally {
        if (mine === run.current) {
          active.current = false
          setBusy(false)
          setProgress(null)
        }
      }
    }

    return () => {
      offProgress()
      offPart()
      offDone()
      offError()
      offDirect()
    }
  }, [])

  const lastRequest = useRef<{ order: string[]; settings: Settings; fileName: string } | null>(null)

  const start = useCallback((order: string[], settings: Settings, fileName: string) => {
    lastRequest.current = { order, settings, fileName }
    run.current += 1
    active.current = true
    parts.current = []
    measured.current = null
    directBase.current = null
    best.current = null
    forgetOriginals()
    startedAt.current = Date.now()
    setBusy(true)
    setError(null)
    setReport(null)
    setProgress({ label: t('progress.prepare'), current: 0, total: Math.max(order.length, 1) })
    emit<ExportHandler>('export', { order, settings, fileName })
  }, [])

  const retry = useCallback(() => {
    const request = lastRequest.current
    if (request !== null) start(request.order, request.settings, request.fileName)
  }, [start])

  const cancel = useCallback(() => {
    if (!active.current) return
    run.current += 1
    active.current = false
    parts.current = []
    measured.current = null
    directBase.current = null
    best.current = null
    forgetOriginals()
    emit<CancelHandler>('cancel')
    setBusy(false)
    setProgress(null)
    setError(null)
    setReport(null)
    emit<ToastHandler>('toast', t('export.cancelled'))
  }, [])

  const dismiss = useCallback(() => {
    setReport(null)
    setError(null)
  }, [])

  return { busy, progress, report, error, start, retry, cancel, dismiss }
}

function logFit(fit: FitReport | null, actualBytes: number): FitReport | null {
  if (fit === null) return fit
  const error =
    fit.predictedBytes > 0 ? ((actualBytes - fit.predictedBytes) / fit.predictedBytes) * 100 : 0
  console.log(
    '[fit] final predicted',
    fit.predictedBytes,
    'actual',
    actualBytes,
    `error ${error.toFixed(2)}%`,
    'target',
    fit.targetBytes,
    'chosen',
    fit.profile,
    'candidates',
    (fit.probes ?? []).map(
      (probe) =>
        `${probe.multiplier}x${probe.maxEdge} q${Math.round(probe.quality * 100)} → ${probe.predicted}`
    ),
    'attempts',
    (fit.attempts ?? []).map(
      (attempt) =>
        `${attempt.multiplier}x${attempt.maxEdge} q${Math.round(attempt.quality * 100)} → ${attempt.actual}`
    ),
    'calibration',
    fit.calibration
  )
  return fit
}
