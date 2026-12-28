import { emit, on } from '@create-figma-plugin/utilities'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'

import { PixelSize } from '../lib/imageDensity'
import { Scans } from '../lib/pageScans'
import {
  Available,
  AvailableHandler,
  DEFAULT_SETTINGS,
  DocNameHandler,
  EditorHandler,
  EditorKind,
  FontBytesResultHandler,
  FontSaveResultHandler,
  FrameItem,
  FrameThumbsHandler,
  ImageCacheHandler,
  ImageProbeHandler,
  ImageProbeResultHandler,
  ImageResizeHandler,
  ImageResizeManyHandler,
  ImageResizeManyResultHandler,
  ImageResizeResultHandler,
  ImageSizesHandler,
  NoticeHandler,
  PageScan,
  PageScanHandler,
  PagesHandler,
  Settings,
  SettingsHandler,
  SettingsSaveHandler,
  StoredFont,
  StoredFontsHandler,
  TextValidateBusyHandler,
  TextValidateHandler,
  TextValidateResultHandler,
  ToastHandler,
  UiReadyHandler
} from '../lib/types'
import { settleResponse } from './bridge'
import { backfillFontFacts } from './fontFacts'
import { resetFontCache } from './fontSource'
import {
  forgetOriginals,
  imageCacheGeneration,
  probeImageBytes,
  rememberOriginal,
  rememberOwnSize,
  resizeImageCached,
  resizeManyCached
} from './imageCache'
import { forgetLooks, ValidationOutcome, validateSources } from './validateText'

export type Notice = { message: string; error: boolean } | null

const SAVE_DEBOUNCE_MS = 200
const STILL_BUSY_MS = 5_000

export type MainState = {
  /** The pages the user added, in the order they did */
  items: FrameItem[]
  available: Available | null
  scans: Scans
  imageSizes: Record<string, PixelSize>
  thumbs: ReadonlyMap<string, Uint8Array>
  storedFonts: StoredFont[]
  editor: EditorKind
  notice: Notice
  settings: Settings
  docName: string
  applySettings: (next: Settings) => void
  showNotice: (next: Notice) => void
}

/** Leaves out what belongs to pages that are no longer in the list */
function onlyIds<T>(all: ReadonlyMap<string, T>, ids: ReadonlySet<string>): ReadonlyMap<string, T> {
  const kept = [...all].filter(([id]) => ids.has(id))
  return kept.length === all.size ? all : new Map(kept)
}

export function useMainState(): MainState {
  const [items, setItems] = useState<FrameItem[]>([])
  const [available, setAvailable] = useState<Available | null>(null)
  const [scans, setScans] = useState<ReadonlyMap<string, PageScan>>(new Map())
  const [imageSizes, setImageSizes] = useState<Record<string, PixelSize>>({})
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, Uint8Array>>(new Map())
  const [storedFonts, setStoredFonts] = useState<StoredFont[]>([])
  const [notice, setNotice] = useState<Notice>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [docName, setDocName] = useState('')
  const [editor, setEditor] = useState<EditorKind>('figma')

  const storedFontsRef = useRef<StoredFont[]>(storedFonts)
  storedFontsRef.current = storedFonts
  const settingsRef = useRef<Settings>(settings)
  settingsRef.current = settings

  const showNotice = useCallback((next: Notice): void => {
    if (next !== null && !next.error) emit<ToastHandler>('toast', next.message)
    else setNotice(next)
  }, [])

  useEffect(() => {
    const offAvailable = on<AvailableHandler>('pages:available', setAvailable)
    const offPages = on<PagesHandler>('pages', (next) => {
      const ids = new Set(next.map((item) => item.id))
      setItems(next)
      setScans((previous) => onlyIds(previous, ids))
      setThumbs((previous) => onlyIds(previous, ids))
    })
    const offScan = on<PageScanHandler>('pages:scan', (scan) => {
      setScans((previous) => new Map(previous).set(scan.id, scan))
    })
    const offSizes = on<ImageSizesHandler>('images:sizes', setImageSizes)
    const offThumbs = on<FrameThumbsHandler>('frames:thumbs', (batch) => {
      setThumbs((previous) => {
        const next = new Map(previous)
        for (const { id, thumb } of batch) next.set(id, thumb)
        return next
      })
    })
    const offDocName = on<DocNameHandler>('doc:name', setDocName)
    const offEditor = on<EditorHandler>('editor', setEditor)
    const offStored = on<StoredFontsHandler>('fonts:stored', (next) => {
      resetFontCache()
      forgetLooks()
      setStoredFonts(next)
      void backfillFontFacts(next)
    })
    const offNotice = on<NoticeHandler>('notice', showNotice)
    const offSettings = on<SettingsHandler>('settings', setSettings)

    const offFontBytes = on<FontBytesResultHandler>('font:bytes:result', (payload) => {
      settleResponse(payload.reqId, payload)
    })
    const offSaveResult = on<FontSaveResultHandler>('font:save:result', (payload) => {
      settleResponse(payload.reqId, payload)
    })

    const offResize = on<ImageResizeHandler>('image:resize', (payload) => {
      const generation = imageCacheGeneration()
      if (payload.keepOriginal === true && payload.imageHash !== undefined)
        rememberOriginal(payload.imageHash, payload.bytes)
      void resizeImageCached(payload).then((result) => {
        if (result.ok && payload.enlarge === undefined)
          rememberOwnSize(result.width, result.height, generation)
        emit<ImageResizeResultHandler>('image:resize:result', { reqId: payload.reqId, ...result })
      })
    })

    const offResizeMany = on<ImageResizeManyHandler>('image:resizeMany', (payload) => {
      const generation = imageCacheGeneration()
      void resizeManyCached(payload).then((result) => {
        if (result.ok)
          for (const piece of result.results) rememberOwnSize(piece.width, piece.height, generation)
        emit<ImageResizeManyResultHandler>('image:resizeMany:result', {
          reqId: payload.reqId,
          ...result
        })
      })
    })

    const offCache = on<ImageCacheHandler>('image:cache', (payload) => {
      rememberOriginal(payload.imageHash, payload.bytes)
    })

    const offProbe = on<ImageProbeHandler>('image:probe', (payload) => {
      void probeImageBytes(payload.items, payload.quality, payload.reencodeOpaquePng)
        .catch(() => ({
          totalBytes: payload.items.reduce((sum, item) => sum + item.originalBytes, 0),
          failed: payload.items.length
        }))
        .then((result) => {
          emit<ImageProbeResultHandler>('image:probe:result', { reqId: payload.reqId, ...result })
        })
    })

    const offValidate = on<TextValidateHandler>('text:validate', (payload) => {
      const busy = setInterval(() => {
        emit<TextValidateBusyHandler>('text:validate:busy', { reqId: payload.reqId })
      }, STILL_BUSY_MS)
      void validateSources(payload.sources, storedFontsRef.current, {
        glyphFallback: settingsRef.current.glyphFallback
      })
        .catch((error: unknown): ValidationOutcome => ({
          eligible: [],
          rejected: payload.sources.map((source) => ({
            nodeId: source.nodeId,
            reason: {
              code: 'reason.raw',
              params: { message: error instanceof Error ? error.message : String(error) }
            }
          }))
        }))
        .then((outcome) => {
          clearInterval(busy)
          emit<TextValidateResultHandler>('text:validate:result', {
            reqId: payload.reqId,
            ...outcome
          })
        })
    })

    emit<UiReadyHandler>('ui:ready')

    return () => {
      offAvailable()
      offPages()
      offScan()
      offSizes()
      offThumbs()
      offDocName()
      offEditor()
      offStored()
      offNotice()
      offSettings()
      offFontBytes()
      offSaveResult()
      offResize()
      offResizeMany()
      offCache()
      offProbe()
      offValidate()
      forgetOriginals()
    }
  }, [])

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const applySettings = useCallback((next: Settings): void => {
    setSettings(next)
    if (saveTimer.current !== null) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      emit<SettingsSaveHandler>('settings:save', next)
    }, SAVE_DEBOUNCE_MS)
  }, [])

  return {
    items,
    available,
    scans,
    imageSizes,
    thumbs,
    storedFonts,
    editor,
    notice,
    settings,
    docName,
    applySettings,
    showNotice
  }
}
