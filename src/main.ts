import { emit, on, showUI } from '@create-figma-plugin/utilities'

import { pdfFileName } from './lib/fileName'
import { fontKey } from './lib/fontInventory'
import {
  applyProfile,
  BASELINE_INDEX,
  calibrationRatio,
  canUseDirectFitResult,
  decideFit,
  FitAttempt,
  fitAttemptPlan,
  resolveSave,
  MAX_FIT_RETRIES,
  probeOrder,
  retryCandidates,
  chooseProfile,
  describeProfile,
  clampTargetMb,
  CompressionProfile,
  fixedBytes,
  mbToBytes,
  predictSize,
  Probe,
  PROFILE_LADDER,
  sameProfile,
  sharperVariants
} from './lib/fitToSize'
import { PixelSize } from './lib/imageDensity'
import { snapSettings } from './lib/settingsOptions'
import {
  awaitResponse,
  keepWaiting,
  nextRequestId,
  rejectAllPending,
  settleResponse
} from './main/bridge'
import { exportFrame, forgetTextPlans, removeLeftoverClones } from './main/exporter'
import { forgetReplacements, forgetSeenImages, OriginalSink, probeItemsOf } from './main/images'
import { loadEdgeCache } from './main/imageSize'
import {
  clearFonts,
  deleteFont,
  listFonts,
  pruneOrphanFonts,
  readFontBytes,
  saveFont,
  setFontFacts
} from './main/fontStore'
import {
  CancelHandler,
  DEFAULT_SETTINGS,
  DoneHandler,
  DoneReport,
  ErrorHandler,
  ExportHandler,
  ExportRequest,
  FontClearHandler,
  FontDeleteHandler,
  FontFactsHandler,
  FontFileFacts,
  FontRef,
  FontSaveHandler,
  FontSaveResultHandler,
  FontsHandler,
  FontBytesHandler,
  FontBytesResultHandler,
  ImageResizeHandler,
  ImageResizeManyHandler,
  ImageResizeManyResultHandler,
  ImageResizeResultHandler,
  NoticeHandler,
  ResizeManyRequestPayload,
  ResizeManyResultPayload,
  ResizeRequestPayload,
  ResizeResultPayload,
  PdfPartHandler,
  DocNameHandler,
  EditorHandler,
  FitDirectHandler,
  FitDirectResultHandler,
  DirectFitPage,
  FitMeasuredHandler,
  FitReport,
  ImageProbeResultHandler,
  ImageCacheHandler,
  ImageProbeHandler,
  ImageProbeItem,
  FrameFocusHandler,
  FrameMetaHandler,
  FrameThumbsHandler,
  FrameThumbsRequestHandler,
  NodesFocusHandler,
  PreflightHandler,
  ProgressHandler,
  Reason,
  ToastHandler,
  StoredFont,
  StoredFontsHandler,
  TextRunSource,
  TextValidateBusyHandler,
  TextValidateHandler,
  TextValidateResult,
  TextValidateResultHandler,
  SelectionHandler,
  SETTINGS_KEY,
  Settings,
  SettingsHandler,
  SettingsSaveHandler,
  UiReadyHandler
} from './lib/types'
import { t } from './lib/i18n'
import {
  ExportableNode,
  exportableSelection,
  imageEdges,
  listItems,
  renderThumbs,
  scanSelection
} from './main/selection'

export default async function main(): Promise<void> {
  await cleanupLeftovers()
  await cleanupOrphanFonts()

  on<UiReadyHandler>('ui:ready', () => {
    emit<DocNameHandler>('doc:name', figma.root.name)
    emit<EditorHandler>('editor', figma.editorType === 'slides' ? 'slides' : 'figma')
    void sendSettings()
    void loadEdgeCache().then(() => sendSelection(true))
    void sendStoredFonts()
  })

  on<ExportHandler>('export', (request) => {
    if (exporting) {
      pendingExport = request
      return
    }
    void runExport(request)
  })

  on<CancelHandler>('cancel', () => {
    cancelled = true
    pendingExport = null
    rejectAllPending(t('main.cancelled'))
  })

  on<ImageResizeResultHandler>('image:resize:result', (payload: ResizeResultPayload) => {
    settleResponse(payload.reqId, payload)
  })
  on<ImageResizeManyResultHandler>(
    'image:resizeMany:result',
    (payload: ResizeManyResultPayload) => {
      settleResponse(payload.reqId, payload)
    }
  )

  on<ImageProbeResultHandler>('image:probe:result', (payload) => {
    settleResponse(payload.reqId, payload)
  })

  on<FitMeasuredHandler>('fit:measured', (payload) => {
    settleResponse(payload.reqId, payload)
  })

  on<FitDirectResultHandler>('fit:direct:result', (payload) => {
    settleResponse(payload.reqId, payload)
  })

  on<TextValidateBusyHandler>('text:validate:busy', ({ reqId }) => keepWaiting(reqId))
  on<TextValidateResultHandler>('text:validate:result', (payload: TextValidateResult) => {
    settleResponse(payload.reqId, payload)
  })

  on<FontBytesHandler>('font:bytes', (payload) => {
    void readFontBytes(payload.ref)
      .catch(() => undefined)
      .then((bytes) => {
        emit<FontBytesResultHandler>('font:bytes:result', {
          reqId: payload.reqId,
          bytes: bytes ?? null
        })
      })
  })

  let fontOps: Promise<void> = Promise.resolve()
  on<FontSaveHandler>('font:save', (payload) => {
    fontOps = fontOps.then(() =>
      storeFont(payload.font, payload.bytes, payload.quiet === true, payload.reqId)
    )
  })

  on<FontDeleteHandler>('font:delete', (ref) => {
    void dropFont(ref)
  })

  on<FontClearHandler>('fonts:clear', () => {
    void dropAllFonts()
  })

  on<FontFactsHandler>('font:facts', (payload) => {
    fontOps = fontOps.then(() => recordFontFacts(payload.ref, payload.facts))
  })

  on<FrameThumbsRequestHandler>('frames:thumbs:request', (ids) => {
    void sendThumbs(ids)
  })

  on<FrameFocusHandler>('frame:focus', (id) => {
    void focusFrame(id)
  })

  on<NodesFocusHandler>('nodes:focus', (ids) => {
    void focusNodes(ids)
  })

  on<ToastHandler>('toast', (message) => {
    figma.notify(message)
  })

  on<SettingsSaveHandler>('settings:save', (value) => {
    void figma.clientStorage.setAsync(SETTINGS_KEY, value)
  })

  figma.on('selectionchange', () => {
    if (squelchSelectionEvents > 0) {
      squelchSelectionEvents -= 1
      return
    }
    scheduleSelection()
  })

  watchContentChanges()

  showUI({ width: WINDOW_WIDTH, height: WINDOW_HEIGHT })
}

let cancelled = false
let exporting = false
let pendingExport: ExportRequest | null = null
let outlineFonts: ReadonlySet<string> = new Set()

const WINDOW_WIDTH = 440
const WINDOW_HEIGHT = 560

const PROGRESS_TOTAL = 1000

type ProgressWindow = { start: number; span: number }

const FULL_WINDOW: ProgressWindow = { start: 0, span: 1 }
const FIT_BASELINE: ProgressWindow = { start: 0, span: 0.45 }
const FIT_PROBE: ProgressWindow = { start: 0.45, span: 0.15 }
const FIT_FINAL: ProgressWindow = { start: 0.6, span: 0.4 }

const PROBE_TIMEOUT_MS = 180_000
const MEASURE_TIMEOUT_MS = 180_000

function reportProgress(label: string, fraction: number, window: ProgressWindow): void {
  const clamped = Math.min(1, Math.max(0, fraction))
  emit<ProgressHandler>('progress', {
    label,
    current: Math.round((window.start + window.span * clamped) * PROGRESS_TOTAL),
    total: PROGRESS_TOTAL
  })
}

async function runExport(request: ExportRequest): Promise<void> {
  if (exporting) return
  const { order, settings, fileName } = request
  exporting = true
  cancelled = false
  outlineFonts = new Set((request.outlineFonts ?? []).map(fontKey))

  try {
    removeLeftoverClones()
    forgetSeenImages()
    forgetReplacements()
    forgetTextPlans()

    const outName = pdfFileName(fileName === '' ? figma.root.name : fileName)

    if (settings.fitToSize) {
      await runFitExport(order, settings, outName)
      return
    }

    const pass = await runPass(order, settings, FULL_WINDOW)
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: pass.skipped })
  } catch (error) {
    if (cancelled) {
      emit<DoneHandler>('done', { fileName: '', cancelled: true, skipped: [] })
    } else {
      emit<ErrorHandler>('error', {
        message: error instanceof Error ? error.message : String(error)
      })
    }
  } finally {
    rejectAllPending(t('main.exportFinished'))
    removeLeftoverClones()
    forgetSeenImages()
    forgetReplacements()
    forgetTextPlans()
    exporting = false
    const next = pendingExport
    pendingExport = null
    if (next !== null) void runExport(next)
  }
}

type PassResult = {
  skipped: DoneReport['skipped']
  imageBytes: number
}

async function runPass(
  order: string[],
  settings: Settings,
  window: ProgressWindow,
  keepOriginal?: OriginalSink
): Promise<PassResult> {
  const skipped: DoneReport['skipped'] = []
  let imageBytes = 0

  for (let index = 0; index < order.length; index += 1) {
    if (cancelled) break

    const at = (within: number): number => (index + within) / order.length
    reportProgress(t('progress.page', { page: index + 1, pages: order.length }), at(0), window)

    const result = await exportFrame(order[index], index, {
      settings,
      sendResizeRequest: (payload: ResizeRequestPayload) => {
        emit<ImageResizeHandler>('image:resize', payload)
      },
      sendResizeManyRequest: (payload: ResizeManyRequestPayload) => {
        emit<ImageResizeManyHandler>('image:resizeMany', payload)
      },
      keepOriginal,
      onImageProgress: (current, total) => {
        reportProgress(
          t('progress.pageImages', {
            page: index + 1,
            pages: order.length,
            current,
            total
          }),
          at(total === 0 ? 0 : current / total),
          window
        )
      },
      validateText: (sources: TextRunSource[]) => requestTextValidation(sources),
      isCancelled: () => cancelled,
      order,
      outlineFonts
    })

    if (cancelled) break

    if (result.ok) {
      emit<PdfPartHandler>('pdf:part', result.part)
      imageBytes += result.part.stats.bytesAfter + result.part.stats.bytesUntouched
    } else {
      skipped.push({ id: result.id, name: result.name, reason: result.reason })
    }
  }

  return { skipped, imageBytes }
}

async function runFitExport(order: string[], settings: Settings, outName: string): Promise<void> {
  const targetBytes = mbToBytes(clampTargetMb(settings.fitTargetMb))
  const baseline = applyProfile(settings, PROFILE_LADDER[BASELINE_INDEX])

  const first = await runPass(order, baseline, FIT_BASELINE, (imageHash, bytes) => {
    emit<ImageCacheHandler>('image:cache', { imageHash, bytes })
  })
  if (cancelled) {
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: first.skipped })
    return
  }

  reportProgress(t('progress.measure'), 1, FIT_BASELINE)
  let measured = await requestMeasurement(outName, targetBytes)
  if (!measured.imagesValid) {
    reportProgress(t('progress.renderRetry'), 0, FIT_BASELINE)
    await waitForImageRenderer()
    const retry = await runPass(order, baseline, FIT_BASELINE, (imageHash, bytes) => {
      emit<ImageCacheHandler>('image:cache', { imageHash, bytes })
    })
    if (cancelled) {
      emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: retry.skipped })
      return
    }
    measured = await requestMeasurement(outName, targetBytes)
    if (!measured.imagesValid) throw new Error(t('export.imagesMissing'))
  }

  if (measured.pdfBytes <= 0) {
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: first.skipped })
    return
  }

  const fixed = fixedBytes(measured.pdfBytes, measured.pdfOwnImageBytes)
  const baselineProbe = await probeBytes(
    order,
    PROFILE_LADDER[BASELINE_INDEX],
    settings.cropToVisible
  )
  const baselineBytes = baselineProbe ?? measured.imageBytes
  const ratio = calibrationRatio(measured.pdfOwnImageBytes, baselineBytes)

  const probes = await runProbes(
    order,
    fixed,
    targetBytes,
    baselineBytes,
    ratio,
    settings.cropToVisible
  )
  const outcome = chooseProfile(probes, fixed, targetBytes, baselineBytes, ratio)
  const chosenProfile =
    outcome.kind === 'already-small' ? PROFILE_LADDER[BASELINE_INDEX] : outcome.profile
  const fit: FitReport = {
    targetBytes,
    outcome: outcome.kind,
    predictedBytes: outcome.predicted,
    profile: { ...chosenProfile },
    calibration: {
      fixed,
      ratio,
      baselineMeasured: baselineBytes,
      pdfImageBytes: measured.pdfImageBytes,
      pdfOwnImageBytes: measured.pdfOwnImageBytes,
      pdfBytes: measured.pdfBytes
    },
    probes: probes.map((probe) => ({
      ...probe.profile,
      predicted: Math.round(predictSize(fixed, probe.bytes, ratio))
    }))
  }
  console.log(
    '[fit] target',
    targetBytes,
    'fixed',
    fixed,
    'ratio',
    ratio.toFixed(3),
    'baseline measured',
    measured.pdfBytes,
    'baseline images(export raw/pdf/pdf own)',
    `${measured.imageBytes}/${measured.pdfImageBytes}/${measured.pdfOwnImageBytes}`,
    'chosen',
    describeProfile(chosenProfile),
    'predicted',
    outcome.predicted,
    probes.map(
      (probe) => `${describeProfile(probe.profile)} → ${predictSize(fixed, probe.bytes, ratio)}`
    )
  )

  const keepBaseline =
    outcome.kind === 'already-small' ||
    sameProfile(outcome.profile, PROFILE_LADDER[BASELINE_INDEX]) ||
    cancelled
  if (keepBaseline) {
    if (!cancelled) {
      const decision = decideFit(
        targetBytes,
        { profile: PROFILE_LADDER[BASELINE_INDEX], actual: measured.pdfBytes },
        [],
        false,
        outcome.kind
      )
      fit.outcome = decision.outcome
    }
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: first.skipped, fit })
    return
  }

  const baselineActual: FitAttempt = {
    profile: PROFILE_LADDER[BASELINE_INDEX],
    actual: measured.pdfBytes
  }
  const direct = await tryDirectFit(
    order,
    settings.cropToVisible,
    outName,
    targetBytes,
    baselineActual,
    outcome.profile,
    outcome.kind
  )
  if (cancelled) {
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped: first.skipped, fit })
    return
  }
  if (direct !== null) {
    fit.outcome = direct.outcome
    fit.profile = { ...direct.profile }
    fit.attempts = direct.attempts.map((attempt) => ({
      ...attempt.profile,
      actual: attempt.actual
    }))
    emit<DoneHandler>('done', {
      fileName: outName,
      cancelled: false,
      skipped: first.skipped,
      fit,
      saveBest: direct.saveBest
    })
    return
  }

  const plan = fitAttemptPlan(outcome.profile)
  const attempts: FitAttempt[] = []
  let skipped: DoneReport['skipped'] = []
  let measureFailed = false
  let reusedBaseline = false
  let failedProfile: CompressionProfile | null = null
  for (let index = 0; index < plan.length; index += 1) {
    const profile = plan[index]
    if (sameProfile(profile, PROFILE_LADDER[BASELINE_INDEX])) {
      attempts.push(baselineActual)
      skipped = first.skipped
      reusedBaseline = true
      console.log('[fit] reused verified baseline instead of duplicate Figma export')
      break
    }
    reportProgress(
      index === 0
        ? t('progress.refine')
        : t('progress.retry', { current: index, total: MAX_FIT_RETRIES }),
      0,
      FIT_FINAL
    )
    const pass = await runPass(order, applyProfile(settings, profile), FIT_FINAL)
    skipped = pass.skipped
    if (cancelled) break
    reportProgress(t('progress.measure'), 1, FIT_FINAL)
    let check = await requestMeasurement(outName, targetBytes)
    if (!check.imagesValid) {
      reportProgress(t('progress.renderRetry'), 0, FIT_FINAL)
      await waitForImageRenderer()
      const retry = await runPass(order, applyProfile(settings, profile), FIT_FINAL)
      skipped = retry.skipped
      if (cancelled) break
      check = await requestMeasurement(outName, targetBytes)
      if (!check.imagesValid) throw new Error(t('export.imagesMissing'))
    }
    if (check.pdfBytes <= 0) {
      measureFailed = true
      failedProfile = profile
      break
    }
    attempts.push({ profile, actual: check.pdfBytes })
    console.log(
      '[fit] attempt',
      index,
      describeProfile(profile),
      'actual',
      check.pdfBytes,
      'target',
      targetBytes
    )
    if (check.pdfBytes <= targetBytes) break
  }
  if (cancelled) {
    emit<DoneHandler>('done', { fileName: outName, cancelled, skipped, fit })
    return
  }
  const decision = decideFit(
    targetBytes,
    baselineActual,
    attempts,
    retryCandidates(outcome.profile).length > 0,
    outcome.kind
  )
  const keptFits =
    baselineActual.actual <= targetBytes ||
    attempts.some((attempt) => attempt.actual <= targetBytes)
  const save = resolveSave(decision, measureFailed, keptFits, failedProfile)
  const saveBaseline =
    reusedBaseline && !save.saveBest && sameProfile(save.profile, PROFILE_LADDER[BASELINE_INDEX])
  fit.outcome = decision.outcome
  fit.profile = { ...save.profile }
  fit.attempts = attempts.map((attempt) => ({ ...attempt.profile, actual: attempt.actual }))
  console.log(
    '[fit] decision',
    save.saveBest ? 'best' : 'last',
    describeProfile(save.profile),
    decision.outcome,
    measureFailed ? '(measure failed)' : ''
  )
  emit<DoneHandler>('done', {
    fileName: outName,
    cancelled,
    skipped,
    fit,
    saveBest: save.saveBest,
    saveBaseline
  })
}

type DirectFitDone = {
  attempts: FitAttempt[]
  saveBest: boolean
  profile: CompressionProfile
  outcome: FitReport['outcome']
}

async function tryDirectFit(
  order: string[],
  cropToVisible: boolean,
  outName: string,
  targetBytes: number,
  baseline: FitAttempt,
  chosen: CompressionProfile,
  predicted: 'fits' | 'already-small' | 'unreachable'
): Promise<DirectFitDone | null> {
  const baselinePages = await probeItemsForPages(
    order,
    PROFILE_LADDER[BASELINE_INDEX],
    cropToVisible
  )
  const attempts: FitAttempt[] = []

  for (const [index, profile] of fitAttemptPlan(chosen).entries()) {
    if (cancelled) return null
    reportProgress(
      index === 0
        ? t('progress.refine')
        : t('progress.retry', { current: index, total: MAX_FIT_RETRIES }),
      0,
      FIT_FINAL
    )

    const pagesFor = async (): Promise<DirectFitPage[]> => {
      const targetPages = await probeItemsForPages(order, profile, cropToVisible)
      const targetByIndex = new Map(targetPages.map((page) => [page.index, page.items]))
      return baselinePages.map((page) => ({
        index: page.index,
        baseline: page.items,
        target: targetByIndex.get(page.index) ?? []
      }))
    }

    let pages = await pagesFor()
    let check =
      index === 0
        ? await requestDirectMeasurement(
            outName,
            targetBytes,
            PROFILE_LADDER[BASELINE_INDEX],
            profile,
            pages
          )
        : null
    if (
      check === null ||
      (!check.ok &&
        (check.reason.includes('missing baseline/candidate') ||
          check.reason.includes('missing crop candidate')))
    ) {
      const probed = await probeBytes(order, profile, cropToVisible)
      if (probed === null) return null
      pages = await pagesFor()
      check = await requestDirectMeasurement(
        outName,
        targetBytes,
        PROFILE_LADDER[BASELINE_INDEX],
        profile,
        pages
      )
    }
    if (!check.ok) return null
    if (!canUseDirectFitResult(check.pdfBytes, targetBytes, check.complete)) {
      console.log('[fit] incomplete direct result exceeded target; using full Figma export')
      return null
    }

    attempts.push({ profile, actual: check.pdfBytes })
    console.log(
      '[fit] direct attempt',
      index,
      describeProfile(profile),
      'actual',
      check.pdfBytes,
      'target',
      targetBytes
    )
    if (check.pdfBytes <= targetBytes) break
  }

  const decision = decideFit(
    targetBytes,
    baseline,
    attempts,
    retryCandidates(chosen).length > 0,
    predicted
  )
  console.log(
    '[fit] direct decision',
    decision.save,
    describeProfile(decision.profile),
    decision.outcome
  )
  return {
    attempts,
    saveBest: decision.save === 'best',
    profile: decision.profile,
    outcome: decision.outcome
  }
}

async function runProbes(
  order: string[],
  fixed: number,
  targetBytes: number,
  baselineBytes: number,
  ratio: number,
  cropToVisible: boolean
): Promise<Probe[]> {
  const probes: Probe[] = []
  const baselineFits = predictSize(fixed, baselineBytes, ratio) <= targetBytes
  const rungs = probeOrder(BASELINE_INDEX, baselineFits, cropToVisible).map(
    (index) => PROFILE_LADDER[index]
  )
  const total = rungs.length + 2
  let step = 0

  const probe = async (profile: CompressionProfile): Promise<boolean | null> => {
    step += 1
    reportProgress(t('progress.probe', { current: step, total }), step / total, FIT_PROBE)
    const bytes = await probeBytes(order, profile, cropToVisible)
    if (bytes === null) return null
    probes.push({ profile, bytes })
    return predictSize(fixed, bytes, ratio) <= targetBytes
  }

  let fitted: CompressionProfile | undefined
  for (const rung of rungs) {
    if (cancelled) return probes
    const fits = await probe(rung)
    if (fits === null) return probes
    if (fits) {
      fitted = rung
      break
    }
  }
  if (fitted === undefined && baselineFits) fitted = PROFILE_LADDER[BASELINE_INDEX]
  if (fitted === undefined) return probes

  for (const variant of sharperVariants(fitted)) {
    if (cancelled) break
    const fits = await probe(variant)
    if (fits === null || fits) break
  }

  return probes
}

async function probeBytes(
  order: string[],
  profile: CompressionProfile,
  cropToVisible: boolean
): Promise<number | null> {
  const items = await probeItemsFor(order, profile, cropToVisible)
  if (items.length === 0) return null
  const reqId = nextRequestId('probe')
  const promise = awaitResponse<{ totalBytes: number; failed: number }>(reqId, PROBE_TIMEOUT_MS)
  emit<ImageProbeHandler>('image:probe', {
    reqId,
    items,
    quality: profile.quality,
    reencodeOpaquePng: profile.reencodeOpaquePng
  })
  const result = await promise
  return result.totalBytes
}

async function probeItemsFor(
  order: string[],
  profile: CompressionProfile,
  cropToVisible: boolean
): Promise<ImageProbeItem[]> {
  return (await probeItemsForPages(order, profile, cropToVisible)).flatMap((page) => page.items)
}

async function probeItemsForPages(
  order: string[],
  profile: CompressionProfile,
  cropToVisible: boolean
): Promise<Array<{ index: number; items: ImageProbeItem[] }>> {
  const pages: Array<{ index: number; items: ImageProbeItem[] }> = []
  for (let index = 0; index < order.length; index += 1) {
    const id = order[index]
    const node = await figma.getNodeByIdAsync(id)
    const items =
      node === null || node.removed || !('absoluteTransform' in node)
        ? []
        : probeItemsOf(node as SceneNode, profile, cropToVisible)
    pages.push({ index, items })
  }
  return pages
}

type Measured = {
  pdfBytes: number
  imageBytes: number
  pdfImageBytes: number
  pdfOwnImageBytes: number
  imagesValid: boolean
}

const IMAGE_RENDER_RETRY_DELAY_MS = 1_500

async function waitForImageRenderer(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, IMAGE_RENDER_RETRY_DELAY_MS))
}

async function requestMeasurement(outName: string, keepUnder?: number): Promise<Measured> {
  const reqId = nextRequestId('fit')
  const promise = awaitResponse<Measured>(reqId, MEASURE_TIMEOUT_MS)
  emit<DoneHandler>('done', {
    reqId,
    measureOnly: true,
    keepUnder,
    fileName: outName,
    cancelled: false,
    skipped: []
  })
  return await promise
}

type DirectMeasured =
  | {
      ok: true
      pdfBytes: number
      pdfImageBytes: number
      pdfOwnImageBytes: number
      complete: boolean
    }
  | { ok: false; reason: string }

async function requestDirectMeasurement(
  outName: string,
  targetBytes: number,
  baselineProfile: CompressionProfile,
  profile: CompressionProfile,
  pages: DirectFitPage[]
): Promise<DirectMeasured> {
  const reqId = nextRequestId('direct')
  const promise = awaitResponse<DirectMeasured>(reqId, MEASURE_TIMEOUT_MS)
  emit<FitDirectHandler>('fit:direct', {
    reqId,
    fileName: outName,
    targetBytes,
    baselineProfile,
    profile,
    pages
  })
  return await promise
}

async function requestTextValidation(
  sources: TextRunSource[]
): Promise<{ eligible: string[]; rejected: Array<{ nodeId: string; reason: Reason }> }> {
  if (sources.length === 0) return { eligible: [], rejected: [] }

  const reqId = nextRequestId('text')
  const promise = awaitResponse<TextValidateResult>(reqId)
  emit<TextValidateHandler>('text:validate', { reqId, sources })

  try {
    const result = await promise
    return { eligible: result.eligible, rejected: result.rejected }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const reason: Reason = { code: 'reason.raw', params: { message } }
    return {
      eligible: [],
      rejected: sources.map((source) => ({ nodeId: source.nodeId, reason }))
    }
  }
}

async function sendSettings(): Promise<void> {
  const stored = (await figma.clientStorage.getAsync(SETTINGS_KEY)) as Settings | undefined
  const value =
    stored !== undefined && stored.version === DEFAULT_SETTINGS.version
      ? snapSettings(stored)
      : DEFAULT_SETTINGS
  emit<SettingsHandler>('settings', value)
}

let squelchSelectionEvents = 0

async function focusFrame(id: string): Promise<void> {
  const node = await figma.getNodeByIdAsync(id)
  if (node === null || node.type === 'DOCUMENT' || node.type === 'PAGE') return
  figma.viewport.scrollAndZoomIntoView([node as SceneNode])
}

async function focusNodes(ids: string[]): Promise<void> {
  const nodes: SceneNode[] = []
  for (const id of ids) {
    const node = await figma.getNodeByIdAsync(id)
    if (node !== null && node.type !== 'DOCUMENT' && node.type !== 'PAGE') {
      nodes.push(node as SceneNode)
    }
  }
  if (nodes.length === 0) return

  const current = figma.currentPage.selection
  const same =
    current.length === nodes.length && current.every((node, index) => node.id === nodes[index].id)
  if (!same) {
    squelchSelectionEvents += 1
    try {
      figma.currentPage.selection = nodes
    } catch {
      squelchSelectionEvents -= 1
      return
    }
  }
  figma.viewport.scrollAndZoomIntoView(nodes)
}

const SELECTION_DEBOUNCE_MS = 60
let selectionTimer: ReturnType<typeof setTimeout> | null = null
let selectionGeneration = 0
let selectionSignature = ''
let selectionNodes: ExportableNode[] = []

function scheduleSelection(): void {
  if (selectionTimer !== null) clearTimeout(selectionTimer)
  selectionTimer = setTimeout(() => {
    selectionTimer = null
    void sendSelection()
  }, SELECTION_DEBOUNCE_MS)
}

async function sendSelection(force = false): Promise<void> {
  const nodes = exportableSelection()
  const signature = nodes.map((node) => node.id).join('\n')
  if (!force && signature === selectionSignature) return
  selectionSignature = signature
  selectionNodes = nodes

  selectionGeneration += 1
  const generation = selectionGeneration
  const isStale = (): boolean => generation !== selectionGeneration

  emit<SelectionHandler>('selection', listItems(nodes))
  await sendScan(nodes, isStale)
}

async function sendScan(nodes: ExportableNode[], isStale: () => boolean): Promise<void> {
  const scan = await scanSelection(nodes, isStale)
  if (scan === null) return
  emit<FrameMetaHandler>(
    'frames:meta',
    scan.items.map((item) => ({
      id: item.id,
      imageCount: item.imageCount,
      textCount: item.textCount
    }))
  )
  emit<FontsHandler>('fonts', scan.fonts)

  const hashes = scan.frames.flatMap((frame) => frame.images.map((usage) => usage.imageHash))
  const preflightWith = (sizes: Record<string, PixelSize>, sizing: boolean): void => {
    const edges: Record<string, number> = {}
    for (const [hash, size] of Object.entries(sizes)) {
      edges[hash] = Math.max(size.width, size.height)
    }
    emit<PreflightHandler>('preflight', {
      frames: scan.frames,
      imageEdges: edges,
      imageSizes: sizes,
      textRejects: scan.textRejects,
      sizing
    })
  }
  const edges = await imageEdges(hashes, isStale, (partial) => {
    if (!isStale()) preflightWith(partial, true)
  })
  if (isStale()) return
  preflightWith(edges, false)
}

const CONTENT_DEBOUNCE_MS = 400
let contentTimer: ReturnType<typeof setTimeout> | null = null

function scheduleContentRefresh(): void {
  if (contentTimer !== null) clearTimeout(contentTimer)
  contentTimer = setTimeout(() => {
    contentTimer = null
    void refreshPreflight()
  }, CONTENT_DEBOUNCE_MS)
}

async function refreshPreflight(): Promise<void> {
  if (exporting) return
  const nodes = selectionNodes.filter((node) => !node.removed)
  if (nodes.length === 0) return
  selectionGeneration += 1
  const generation = selectionGeneration
  await sendScan(nodes, () => generation !== selectionGeneration)
}

function watchContentChanges(): void {
  let watched: PageNode | null = null
  const onChange = (event: NodeChangeEvent): void => {
    if (exporting || selectionNodes.length === 0) return
    const selected = new Set(selectionNodes.map((node) => node.id))
    if (event.nodeChanges.some((change) => touchesSelection(change, selected))) {
      scheduleContentRefresh()
    }
  }
  const attach = (): void => {
    if (watched !== null) watched.off('nodechange', onChange)
    watched = figma.currentPage
    watched.on('nodechange', onChange)
  }
  attach()
  figma.on('currentpagechange', attach)
}

function touchesSelection(change: NodeChange, selected: ReadonlySet<string>): boolean {
  if (change.type === 'DELETE' || change.node.removed) return true
  for (let node: BaseNode | null = change.node as SceneNode; node !== null; node = node.parent) {
    if (node.type === 'PAGE' || node.type === 'DOCUMENT') return false
    if (selected.has(node.id)) return true
  }
  return false
}

async function sendThumbs(ids: readonly string[]): Promise<void> {
  const generation = selectionGeneration
  const isStale = (): boolean => generation !== selectionGeneration
  const byId = new Map(selectionNodes.map((node) => [node.id, node]))
  const nodes = ids
    .map((id) => byId.get(id))
    .filter((node): node is ExportableNode => node !== undefined)
  await renderThumbs(nodes, isStale, (batch) => {
    if (isStale()) return
    emit<FrameThumbsHandler>('frames:thumbs', batch)
  })
}

async function cleanupOrphanFonts(): Promise<void> {
  try {
    const removed = await pruneOrphanFonts()
    if (removed > 0) {
      figma.notify(t('main.orphanCleaned', { count: removed }))
    }
  } catch {
    // Clean-up only, so the next start tries again
  }
}

async function sendStoredFonts(): Promise<void> {
  emit<StoredFontsHandler>('fonts:stored', await listFonts())
}

async function storeFont(
  font: StoredFont,
  bytes: Uint8Array,
  quiet: boolean,
  reqId?: string
): Promise<void> {
  try {
    emit<StoredFontsHandler>('fonts:stored', await saveFont(font, bytes))
    if (!quiet) figma.notify(t('main.fontSaved', { family: font.family, style: font.style }))
    if (reqId !== undefined) emit<FontSaveResultHandler>('font:save:result', { reqId, ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (reqId === undefined) {
      emit<NoticeHandler>('notice', {
        message: t('main.fontSaveFailed', { error: message }),
        error: true
      })
    } else {
      emit<FontSaveResultHandler>('font:save:result', { reqId, ok: false, error: message })
    }
    void sendStoredFonts()
  }
}

async function recordFontFacts(ref: FontRef, facts: FontFileFacts): Promise<void> {
  try {
    emit<StoredFontsHandler>('fonts:stored', await setFontFacts(ref, facts))
  } catch {
    // Only the font list needs this, so an export can go on without it
  }
}

async function dropFont(ref: FontRef): Promise<void> {
  try {
    emit<StoredFontsHandler>('fonts:stored', await deleteFont(ref))
  } catch (error) {
    emit<NoticeHandler>('notice', {
      message: t('main.fontDeleteFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      error: true
    })
  }
}

async function dropAllFonts(): Promise<void> {
  try {
    emit<StoredFontsHandler>('fonts:stored', await clearFonts())
    figma.notify(t('main.fontsCleared'))
  } catch (error) {
    emit<NoticeHandler>('notice', {
      message: t('main.fontDeleteFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      error: true
    })
  }
}

async function cleanupLeftovers(): Promise<void> {
  try {
    const removed = removeLeftoverClones()
    if (removed > 0) {
      figma.notify(t('main.leftoverCleaned', { count: removed }))
    }
  } catch {
    // Clean-up only, so the next start tries again
  }
}
