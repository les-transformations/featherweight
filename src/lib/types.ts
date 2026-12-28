export const TMP_NODE_NAME = '__sheaf_tmp__'
export const TMP_MARK_KEY = 'sheaf.tmp'
import type { MessageKey } from './i18n'
import type { PixelSize } from './imageDensity'
import type { PdfDetails } from './pdfDetails'

export const SETTINGS_KEY = 'sheaf.settings.v1'

export type Reason = {
  code: MessageKey
  params?: Record<string, string | number>
}

export const CLIENT_STORAGE_LIMIT = 5 * 1024 * 1024

export type Settings = {
  version: 2
  quality: number // 0.5–1.0
  multiplier: 1 | 1.25 | 1.5 | 1.75 | 2 | 2.5 | 3 | 3.5 | 4
  maxEdge: 1280 | 1920 | 2560 | 3840 | 5120 | 7680
  minEdge: 480 | 640 | 800 | 1024 | 1280 | 1600 | 2048
  reencodeOpaquePng: boolean
  embedText: boolean // Phase 2
  keepLinks: boolean
  glyphFallback: boolean
  cropToVisible: boolean
  fitToSize: boolean
  fitTargetMb: number
}

export const DEFAULT_SETTINGS: Settings = {
  version: 2,
  quality: 0.8,
  multiplier: 1.5,
  maxEdge: 1920,
  minEdge: 640,
  reencodeOpaquePng: true,
  embedText: true,
  keepLinks: true,
  glyphFallback: true,
  cropToVisible: true,
  fitToSize: false,
  fitTargetMb: 5
}

export type SortMode = 'position' | 'name' | 'layer'

export type FrameItem = {
  id: string
  name: string
  width: number
  height: number
  x: number
  y: number
  layerIndex: number
  /** Which page of the Figma file it is on */
  canvas: number
  /** Goes up when something on the page changes */
  version: number
}

/** What is on one page: everything needed to say how its export will turn out */
export type PageScan = {
  id: string
  longEdge: number
  images: ImageUsage[]
  textCount: number
  fonts: FontUsage[]
  textRejects: TextReject[]
}

export type PageSource = 'all' | 'selection'

/** How many pages there are to bring in, and how many of them are not in the list yet */
export type Available = Record<PageSource, { total: number; fresh: number }>

export type RGBA = { r: number; g: number; b: number; a: number }

export type FontRef = { family: string; style: string }

export type RawFontSegment = FontRef & {
  nodeId: string
  charCount: number
  codePoints?: number[]
  fontSize?: number
}

export type FontUsage = FontRef & {
  weight: number
  italic: boolean
  nodeCount: number
  charCount: number
  nodeIds: string[]
  codePoints?: number[]
  size?: number
}

export type TextSegment = {
  start: number
  end: number
  fontName: { family: string; style: string }
  fontSize: number
  fills: RGBA[]
  letterSpacing: { unit: 'PIXELS' | 'PERCENT'; value: number }
  textDecoration: string
  /** Underline leaves gaps around descenders (Figma: Skip ink) */
  underlineSkipInk?: boolean
  textCase: string
  /** NODE is a link to another layer, by its id */
  hyperlink: { type: 'URL' | 'NODE'; value: string } | null
  features: Record<string, boolean>
  listType: 'ORDERED' | 'UNORDERED' | 'NONE'
  indentation: number
}

export type TextRunSource = {
  nodeId: string
  characters: string
  svg: string
  /** Place in the reading order of the page */
  order?: number
  /** The same layer with its text as shapes, only for numbered lists */
  outline?: string
  /** The same layer drawn by Figma, for the layer that shows what a font has to look like */
  sample?: string
  /** One key for each font, size and axis setting in the layer */
  looks?: string[]
  /** Text that does not fit is cut short with an ellipsis */
  truncates?: true
  offset: { x: number; y: number }
  inkWidth?: number
  segments: TextSegment[]
}

export type FontFileFacts = {
  tables: readonly string[]
  axes: readonly string[]
  weightClass?: number
  italic?: boolean
  defaultWeight?: number
  version?: string
  embedding?: 'installable' | 'editable' | 'preview' | 'restricted' | 'bitmap-only'
  noSubsetting?: boolean
  read?: number
}

export const FACTS_VERSION = 3

export type StoredFont = FontRef & {
  weight: number
  italic: boolean
  byteLength: number
  numGlyphs: number
  codePoints: number
  fileName: string
  facts?: FontFileFacts
}

export type PartStats = {
  imagesProcessed: string[]
  imagesCropped: string[]
  imagesRecovered: string[]
  imageHashes: string[]
  bytesBefore: number
  bytesAfter: number
  bytesUntouched: number
  fallbacks: Array<{ nodeId: string; reason: Reason }>
  imageWarnings: Array<{ nodeId: string; reason: Reason }>
}

import type { EventHandler } from '@create-figma-plugin/utilities'
import type { Transform } from './imageTarget'

export interface UiReadyHandler extends EventHandler {
  name: 'ui:ready'
  handler: () => void
}

export type EditorKind = 'figma' | 'slides'

export interface EditorHandler extends EventHandler {
  name: 'editor'
  handler: (editor: EditorKind) => void
}

export interface SettingsHandler extends EventHandler {
  name: 'settings'
  handler: (value: Settings) => void
}

export interface SettingsSaveHandler extends EventHandler {
  name: 'settings:save'
  handler: (value: Settings) => void
}

export interface AvailableHandler extends EventHandler {
  name: 'pages:available'
  handler: (available: Available) => void
}

export interface PagesAddHandler extends EventHandler {
  name: 'pages:add'
  handler: (source: PageSource) => void
}

export interface PagesRemoveHandler extends EventHandler {
  name: 'pages:remove'
  handler: (ids: string[]) => void
}

/** The whole list, in the order the pages were added */
export interface PagesHandler extends EventHandler {
  name: 'pages'
  handler: (items: FrameItem[]) => void
}

export interface PageScanHandler extends EventHandler {
  name: 'pages:scan'
  handler: (scan: PageScan) => void
}

export interface ImageSizesHandler extends EventHandler {
  name: 'images:sizes'
  handler: (sizes: Record<string, PixelSize>) => void
}

export interface FrameThumbsHandler extends EventHandler {
  name: 'frames:thumbs'
  handler: (thumbs: Array<{ id: string; thumb: Uint8Array }>) => void
}

export interface FrameThumbsRequestHandler extends EventHandler {
  name: 'frames:thumbs:request'
  handler: (ids: string[]) => void
}

export type ImageUsage = {
  nodeId: string
  imageHash: string
  name: string
  width: number
  height: number
  localSize?: { width: number; height: number }
  scaleMode: 'FILL' | 'FIT' | 'CROP' | 'TILE'
  crop?: { x: number; y: number }
  fillIndex?: number
  cropTransform?: Transform
  /** Size of one pixel of a tiled picture on the page */
  tileScale?: number
  paintRotation?: number
  visible: number
}

export type PreflightFrame = {
  id: string
  longEdge: number
  images: ImageUsage[]
}

export type TextReject = { nodeId: string; name: string; reason: Reason }

export type Preflight = {
  frames: PreflightFrame[]
  imageEdges: Record<string, number>
  imageSizes?: Record<string, PixelSize>
  textRejects: TextReject[]
}

export type ExportRequest = {
  order: string[]
  settings: Settings
  fileName: string
  details: PdfDetails
  /** Fonts the user chose to export as outlines */
  outlineFonts?: FontRef[]
}

export interface ExportHandler extends EventHandler {
  name: 'export'
  handler: (request: ExportRequest) => void
}

export interface CancelHandler extends EventHandler {
  name: 'cancel'
  handler: () => void
}

export type Progress = {
  /** What it is doing right now */
  label: string
  current: number
  total: number
  /** The page it is on, from 1 */
  page?: number
}

export interface ProgressHandler extends EventHandler {
  name: 'progress'
  handler: (progress: Progress) => void
}

export type PdfPart = {
  index: number
  name: string
  bytes: Uint8Array
  text: TextRunSource[]
  /** Places in the reading order of the text that stays in Figma's page. Unknown when no text was looked at */
  leftover?: number[]
  /** Where links to other layers go, by the id of that layer. Only layers on an exported page */
  pageLinks?: Record<string, PageTarget>
  stats: PartStats
}

/** A place in the exported file: which page, counted in export order, and how far down */
export type PageTarget = { index: number; top: number }

export interface PdfPartHandler extends EventHandler {
  name: 'pdf:part'
  handler: (part: PdfPart) => void
}

export interface FitMeasuredHandler extends EventHandler {
  name: 'fit:measured'
  handler: (payload: {
    reqId: string
    pdfBytes: number
    imageBytes: number
    pdfImageBytes: number
    pdfOwnImageBytes: number
    imagesValid: boolean
  }) => void
}

export type FitReport = {
  targetBytes: number
  outcome: 'fits' | 'already-small' | 'unreachable' | 'missed'
  predictedBytes: number
  profile?: {
    multiplier: number
    maxEdge: number
    minEdge: number
    quality: number
    reencodeOpaquePng: boolean
  }
  calibration?: {
    fixed: number
    ratio: number
    baselineMeasured: number
    pdfImageBytes: number
    pdfOwnImageBytes: number
    pdfBytes: number
  }
  attempts?: Array<{
    multiplier: number
    maxEdge: number
    minEdge: number
    quality: number
    reencodeOpaquePng: boolean
    actual: number
  }>
  probes?: Array<{
    multiplier: number
    maxEdge: number
    minEdge: number
    quality: number
    reencodeOpaquePng: boolean
    predicted: number
  }>
}

export type DoneReport = {
  reqId?: string
  measureOnly?: boolean
  keepUnder?: number
  saveBest?: boolean
  saveBaseline?: boolean
  fit?: FitReport
  fileName: string
  cancelled: boolean
}

export interface DoneHandler extends EventHandler {
  name: 'done'
  handler: (report: DoneReport) => void
}

export interface StoredFontsHandler extends EventHandler {
  name: 'fonts:stored'
  handler: (fonts: StoredFont[]) => void
}

export interface FontFactsHandler extends EventHandler {
  name: 'font:facts'
  handler: (payload: { ref: FontRef; facts: FontFileFacts }) => void
}

export interface FontSaveHandler extends EventHandler {
  name: 'font:save'
  handler: (payload: {
    font: StoredFont
    bytes: Uint8Array
    quiet?: boolean
    reqId?: string
  }) => void
}

export interface FontSaveResultHandler extends EventHandler {
  name: 'font:save:result'
  handler: (payload: { reqId: string; ok: boolean; error?: string }) => void
}

export interface FontDeleteHandler extends EventHandler {
  name: 'font:delete'
  handler: (ref: FontRef) => void
}

export interface FontClearHandler extends EventHandler {
  name: 'fonts:clear'
  handler: () => void
}

export interface NoticeHandler extends EventHandler {
  name: 'notice'
  handler: (payload: { message: string; error: boolean }) => void
}

export type CropRect = { x0: number; y0: number; w: number; h: number }

export type ResizeRequestPayload = {
  reqId: string
  bytes: Uint8Array
  targetLongEdge: number
  quality: number
  reencodeOpaquePng: boolean
  imageHash?: string
  keepOriginal?: boolean
  /** Draw every pixel as a square of this many pixels instead */
  enlarge?: number
}

export interface ImageResizeHandler extends EventHandler {
  name: 'image:resize'
  handler: (payload: ResizeRequestPayload) => void
}

export type ResizeResultPayload =
  | {
      reqId: string
      ok: true
      bytes: Uint8Array
      mime: string
      width: number
      height: number
      changed: boolean
    }
  | { reqId: string; ok: false; reason: string }

export interface ImageResizeResultHandler extends EventHandler {
  name: 'image:resize:result'
  handler: (payload: ResizeResultPayload) => void
}

export type ResizeManyRequestPayload = {
  reqId: string
  imageHash?: string
  bytes: Uint8Array
  quality: number
  reencodeOpaquePng: boolean
  jobs: Array<{ targetLongEdge: number; crop: CropRect }>
}

export interface ImageResizeManyHandler extends EventHandler {
  name: 'image:resizeMany'
  handler: (payload: ResizeManyRequestPayload) => void
}

export type ResizeManyResultPayload =
  | {
      reqId: string
      ok: true
      results: Array<{ bytes: Uint8Array; mime: string; width: number; height: number }>
    }
  | { reqId: string; ok: false; reason: string }

export interface ImageResizeManyResultHandler extends EventHandler {
  name: 'image:resizeMany:result'
  handler: (payload: ResizeManyResultPayload) => void
}

export interface FontBytesHandler extends EventHandler {
  name: 'font:bytes'
  handler: (payload: { reqId: string; ref: FontRef }) => void
}

export interface FontBytesResultHandler extends EventHandler {
  name: 'font:bytes:result'
  handler: (payload: { reqId: string; bytes: Uint8Array | null }) => void
}

export interface TextValidateHandler extends EventHandler {
  name: 'text:validate'
  handler: (payload: { reqId: string; sources: TextRunSource[] }) => void
}

export type TextValidateResult = {
  reqId: string
  eligible: string[]
  rejected: Array<{ nodeId: string; reason: Reason }>
}

/** Sent every few seconds while fonts are still being fetched, so that a slow connection is not taken for a failure */
export interface TextValidateBusyHandler extends EventHandler {
  name: 'text:validate:busy'
  handler: (payload: { reqId: string }) => void
}

export interface TextValidateResultHandler extends EventHandler {
  name: 'text:validate:result'
  handler: (payload: TextValidateResult) => void
}

export type ImageProbeItem = {
  imageHash: string
  targetLongEdge: number
  skip: boolean
  originalBytes: number
  pieces?: Array<{ targetLongEdge: number; crop: CropRect }>
  densityGain?: number
}

export interface ImageCacheHandler extends EventHandler {
  name: 'image:cache'
  handler: (payload: { imageHash: string; bytes: Uint8Array }) => void
}

export interface ImageProbeHandler extends EventHandler {
  name: 'image:probe'
  handler: (payload: {
    reqId: string
    items: ImageProbeItem[]
    quality: number
    reencodeOpaquePng: boolean
  }) => void
}

export interface ImageProbeResultHandler extends EventHandler {
  name: 'image:probe:result'
  handler: (payload: { reqId: string; totalBytes: number; failed: number }) => void
}

export type DirectFitProfile = {
  multiplier: number
  maxEdge: number
  minEdge: number
  quality: number
  reencodeOpaquePng: boolean
}

export type DirectFitPage = {
  index: number
  baseline: ImageProbeItem[]
  target: ImageProbeItem[]
}

export interface FitDirectHandler extends EventHandler {
  name: 'fit:direct'
  handler: (payload: {
    reqId: string
    fileName: string
    targetBytes: number
    baselineProfile: DirectFitProfile
    profile: DirectFitProfile
    pages: DirectFitPage[]
  }) => void
}

export interface FitDirectResultHandler extends EventHandler {
  name: 'fit:direct:result'
  handler: (
    payload:
      | {
          reqId: string
          ok: true
          pdfBytes: number
          pdfImageBytes: number
          pdfOwnImageBytes: number
          complete: boolean
        }
      | { reqId: string; ok: false; reason: string }
  ) => void
}

export interface DocNameHandler extends EventHandler {
  name: 'doc:name'
  handler: (name: string) => void
}

export interface FrameFocusHandler extends EventHandler {
  name: 'frame:focus'
  handler: (id: string) => void
}

export interface NodesFocusHandler extends EventHandler {
  name: 'nodes:focus'
  handler: (ids: string[]) => void
}

export interface ToastHandler extends EventHandler {
  name: 'toast'
  handler: (message: string) => void
}

/** Why an export stopped, in words, and what the program itself said about it */
export type ExportProblem = { message: string; detail?: string }

export interface CloseHandler extends EventHandler {
  name: 'close'
  handler: () => void
}

export interface ErrorHandler extends EventHandler {
  name: 'error'
  handler: (problem: ExportProblem) => void
}
