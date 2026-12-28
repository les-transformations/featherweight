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
  AvailableHandler,
  CancelHandler,
  CloseHandler,
  DEFAULT_SETTINGS,
  DoneHandler,
  ErrorHandler,
  ExportHandler,
  ExportProblem,
  ExportRequest,
  FontClearHandler,
  FontDeleteHandler,
  FontFactsHandler,
  FontFileFacts,
  FontRef,
  FontSaveHandler,
  FontSaveResultHandler,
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
  PagesAddHandler,
  PageSource,
  PageScan,
  PageScanHandler,
  PagesHandler,
  PagesRemoveHandler,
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
  ImageSizesHandler,
  FrameFocusHandler,
  FrameThumbsHandler,
  FrameThumbsRequestHandler,
  NodesFocusHandler,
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
  SETTINGS_KEY,
  Settings,
  SettingsHandler,
  SettingsSaveHandler,
  UiReadyHandler
} from './lib/types'
import { formatReason, t } from './lib/i18n'
import { canvasOf, Pages } from './main/pages'
import {
  ExportableNode,
  framesOnCanvas,
  imageEdges,
  renderThumbs,
  scanPage,
  selectedPages
} from './main/selection'

export default async function main(): Promise<void> {
  await cleanupLeftovers()
  await cleanupOrphanFonts()

  on<UiReadyHandler>('ui:ready', () => {
    emit<DocNameHandler>('doc:name', figma.root.name)
    emit<EditorHandler>('editor', figma.editorType === 'slides' ? 'slides' : 'figma')
    void sendSettings()
    void loadEdgeCache()
    void sendStoredFonts()
    sendAvailable()
  })

  on<PagesAddHandler>('pages:add', (source) => {
    if (pages.add(findPages[source]())) sendPages()
    sendAvailable()
    void scanPages()
  })

  on<PagesRemoveHandler>('pages:remove', (ids) => {
    pages.remove(ids)
    sendPages()
    sendAvailable()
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
    for (const id of ids) thumbQueue.add(id)
    void drawThumbs()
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

  on<CloseHandler>('close', () => {
    figma.closePlugin()
  })

  figma.on('selectionchange', scheduleAvailable)

  watchContentChanges()

  showUI({ width: WINDOW_WIDTH, height: WINDOW_HEIGHT })
}

let cancelled = false
let exporting = false
let pendingExport: ExportRequest | null = null
let outlineFonts: ReadonlySet<string> = new Set()

const WINDOW_WIDTH = 440
const WINDOW_HEIGHT = 640

const PROGRESS_TOTAL = 1000

type ProgressWindow = { start: number; span: number }

/** The window needs the rest to put the pages together */
const FULL_WINDOW: ProgressWindow = { start: 0, span: 0.9 }
const FIT_BASELINE: ProgressWindow = { start: 0, span: 0.45 }
const FIT_PROBE: ProgressWindow = { start: 0.45, span: 0.15 }
const FIT_FINAL: ProgressWindow = { start: 0.6, span: 0.4 }

const PROBE_TIMEOUT_MS = 180_000
const MEASURE_TIMEOUT_MS = 180_000

function reportProgress(
  label: string,
  fraction: number,
  window: ProgressWindow,
  page?: number
): void {
  const clamped = Math.min(1, Math.max(0, fraction))
  emit<ProgressHandler>('progress', {
    label,
    current: Math.round((window.start + window.span * clamped) * PROGRESS_TOTAL),
    total: PROGRESS_TOTAL,
    ...(page === undefined ? {} : { page })
  })
}

/** Ends the export with a sentence written for people */
class ExportStop extends Error {
  constructor(
    message: string,
    readonly detail?: string
  ) {
    super(message)
  }
}

function problemOf(error: unknown): ExportProblem {
  if (error instanceof ExportStop) return { message: error.message, detail: error.detail }
  return {
    message: t('export.failed'),
    detail: error instanceof Error ? error.message : String(error)
  }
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

    await runPass(order, settings, FULL_WINDOW)
    emit<DoneHandler>('done', { fileName: outName, cancelled })
  } catch (error) {
    if (cancelled) emit<DoneHandler>('done', { fileName: '', cancelled: true })
    else emit<ErrorHandler>('error', problemOf(error))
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

async function runPass(
  order: string[],
  settings: Settings,
  window: ProgressWindow,
  keepOriginal?: OriginalSink
): Promise<void> {
  for (let index = 0; index < order.length; index += 1) {
    if (cancelled) break

    const at = (within: number): number => (index + within) / order.length
    const page = index + 1
    reportProgress(t('progress.page'), at(0), window, page)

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
        reportProgress(t('progress.images'), at(total === 0 ? 0 : current / total), window, page)
      },
      validateText: (sources: TextRunSource[]) => requestTextValidation(sources),
      isCancelled: () => cancelled,
      order,
      outlineFonts
    })

    if (cancelled) break

    // A PDF that lacks a page can go unnoticed, so there is none at all
    if (!result.ok) {
      throw new ExportStop(
        t('export.pageFailed', { page, name: result.name }),
        formatReason(result.reason)
      )
    }
    emit<PdfPartHandler>('pdf:part', result.part)
  }
}

async function runFitExport(order: string[], settings: Settings, outName: string): Promise<void> {
  const targetBytes = mbToBytes(clampTargetMb(settings.fitTargetMb))
  const baseline = applyProfile(settings, PROFILE_LADDER[BASELINE_INDEX])

  await runPass(order, baseline, FIT_BASELINE, (imageHash, bytes) => {
    emit<ImageCacheHandler>('image:cache', { imageHash, bytes })
  })
  if (cancelled) {
    emit<DoneHandler>('done', { fileName: outName, cancelled })
    return
  }

  reportProgress(t('progress.measure'), 1, FIT_BASELINE)
  let measured = await requestMeasurement(outName, targetBytes)
  if (!measured.imagesValid) {
    reportProgress(t('progress.renderRetry'), 0, FIT_BASELINE)
    await waitForImageRenderer()
    await runPass(order, baseline, FIT_BASELINE, (imageHash, bytes) => {
      emit<ImageCacheHandler>('image:cache', { imageHash, bytes })
    })
    if (cancelled) {
      emit<DoneHandler>('done', { fileName: outName, cancelled })
      return
    }
    measured = await requestMeasurement(outName, targetBytes)
    if (!measured.imagesValid) throw new ExportStop(t('export.imagesMissing'))
  }

  if (measured.pdfBytes <= 0) {
    emit<DoneHandler>('done', { fileName: outName, cancelled })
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
    emit<DoneHandler>('done', { fileName: outName, cancelled, fit })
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
    emit<DoneHandler>('done', { fileName: outName, cancelled, fit })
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
      fit,
      saveBest: direct.saveBest
    })
    return
  }

  const plan = fitAttemptPlan(outcome.profile)
  const attempts: FitAttempt[] = []
  let measureFailed = false
  let reusedBaseline = false
  let failedProfile: CompressionProfile | null = null
  for (let index = 0; index < plan.length; index += 1) {
    const profile = plan[index]
    if (sameProfile(profile, PROFILE_LADDER[BASELINE_INDEX])) {
      attempts.push(baselineActual)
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
    await runPass(order, applyProfile(settings, profile), FIT_FINAL)
    if (cancelled) break
    reportProgress(t('progress.measure'), 1, FIT_FINAL)
    let check = await requestMeasurement(outName, targetBytes)
    if (!check.imagesValid) {
      reportProgress(t('progress.renderRetry'), 0, FIT_FINAL)
      await waitForImageRenderer()
      await runPass(order, applyProfile(settings, profile), FIT_FINAL)
      if (cancelled) break
      check = await requestMeasurement(outName, targetBytes)
      if (!check.imagesValid) throw new ExportStop(t('export.imagesMissing'))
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
    emit<DoneHandler>('done', { fileName: outName, cancelled, fit })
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
    cancelled: false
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

async function focusFrame(id: string): Promise<void> {
  const node = await figma.getNodeByIdAsync(id)
  if (node === null || node.type === 'DOCUMENT' || node.type === 'PAGE') return
  await openCanvasOf(node)
  figma.viewport.scrollAndZoomIntoView([node])
}

async function focusNodes(ids: string[]): Promise<void> {
  const found = await Promise.all(ids.map((id) => figma.getNodeByIdAsync(id)))
  const nodes = found.filter(
    (node): node is SceneNode => node !== null && node.type !== 'DOCUMENT' && node.type !== 'PAGE'
  )
  if (nodes.length === 0) return
  await openCanvasOf(nodes[0])
  // Figma can only select on the page that is open
  const here = nodes.filter((node) => canvasOf(node)?.id === figma.currentPage.id)
  try {
    figma.currentPage.selection = here
  } catch {
    // Some layers can't be selected. Showing where they are still helps
  }
  figma.viewport.scrollAndZoomIntoView(here)
}

async function openCanvasOf(node: BaseNode): Promise<void> {
  const canvas = canvasOf(node)
  if (canvas !== null && canvas.id !== figma.currentPage.id) await figma.setCurrentPageAsync(canvas)
}

const pages = new Pages()

const findPages: Record<PageSource, () => ExportableNode[]> = {
  all: framesOnCanvas,
  selection: selectedPages
}

function sendPages(): void {
  emit<PagesHandler>('pages', pages.items())
}

function sendAvailable(): void {
  const count = (nodes: readonly ExportableNode[]): { total: number; fresh: number } => ({
    total: nodes.length,
    fresh: nodes.filter((node) => !pages.has(node.id)).length
  })
  emit<AvailableHandler>('pages:available', {
    all: count(findPages.all()),
    selection: count(findPages.selection())
  })
}

const AVAILABLE_DEBOUNCE_MS = 60
let availableTimer: ReturnType<typeof setTimeout> | null = null

function scheduleAvailable(): void {
  if (availableTimer !== null) clearTimeout(availableTimer)
  availableTimer = setTimeout(() => {
    availableTimer = null
    sendAvailable()
  }, AVAILABLE_DEBOUNCE_MS)
}

let scanning = false

/** Looks through every page that is new or has changed, one after the other */
async function scanPages(): Promise<void> {
  if (scanning) return
  scanning = true
  try {
    for (let page = pages.nextToScan(); page !== undefined; page = pages.nextToScan()) {
      const { node, version } = page
      const isStale = (): boolean => page?.version !== version || !pages.has(node.id)
      const found = await scanPage(node, isStale).catch((error: unknown) => {
        console.warn('[Featherweight] could not look through a page', error)
        const empty: PageScan = {
          id: node.id,
          longEdge: 0,
          images: [],
          textCount: 0,
          fonts: [],
          textRejects: []
        }
        return { scan: empty, inside: new Set<string>() }
      })
      if (found === null) continue
      pages.settle(page, version, found)
      emit<PageScanHandler>('pages:scan', found.scan)
    }
  } finally {
    scanning = false
  }
  void sizeImages()
}

let sizing = false
let sizeAgain = false

async function sizeImages(): Promise<void> {
  sizeAgain = true
  if (sizing) return
  sizing = true
  try {
    while (sizeAgain) {
      sizeAgain = false
      const send = (sizes: Parameters<ImageSizesHandler['handler']>[0]): void =>
        emit<ImageSizesHandler>('images:sizes', sizes)
      send(await imageEdges(pages.imageHashes(), () => false, send))
    }
  } finally {
    sizing = false
  }
}

const CONTENT_DEBOUNCE_MS = 400
let contentTimer: ReturnType<typeof setTimeout> | null = null
const touched = new Set<string>()

function refreshPages(): void {
  contentTimer = null
  const deleted = pages.dropDeleted()
  pages.markChanged(touched)
  if (deleted || touched.size > 0) sendPages()
  touched.clear()
  sendAvailable()
  void scanPages()
}

function watchContentChanges(): void {
  let watched: PageNode | null = null
  const onChange = ({ nodeChanges }: NodeChangeEvent): void => {
    for (const change of nodeChanges) {
      for (const id of pages.touchedBy(change)) touched.add(id)
    }
    // An export makes and removes copies all the time, which changes nothing for the list
    const recount = !exporting && nodeChanges.some((change) => change.type !== 'PROPERTY_CHANGE')
    if (touched.size === 0 && !recount) return
    if (contentTimer !== null) clearTimeout(contentTimer)
    contentTimer = setTimeout(refreshPages, CONTENT_DEBOUNCE_MS)
  }
  const attach = (): void => {
    if (watched !== null) watched.off('nodechange', onChange)
    watched = figma.currentPage
    watched.on('nodechange', onChange)
    scheduleAvailable()
  }
  attach()
  figma.on('currentpagechange', attach)
}

const THUMBS_AT_ONCE = 6
const thumbQueue = new Set<string>()
let drawing = false

async function drawThumbs(): Promise<void> {
  if (drawing) return
  drawing = true
  try {
    while (thumbQueue.size > 0) {
      const ids = [...thumbQueue].slice(0, THUMBS_AT_ONCE)
      for (const id of ids) thumbQueue.delete(id)
      const nodes = ids
        .map((id) => pages.find(id))
        .filter((node): node is ExportableNode => node !== undefined && !node.removed)
      const thumbs = await renderThumbs(nodes)
      if (thumbs.length > 0) emit<FrameThumbsHandler>('frames:thumbs', thumbs)
    }
  } finally {
    drawing = false
  }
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
