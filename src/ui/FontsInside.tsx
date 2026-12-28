import { IconCheck16, IconClose16, IconFolder16 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'
import { useRef, useState } from 'preact/hooks'

import { fontFamilies } from '../lib/fontFamilies'
import { FontStop } from '../lib/fontStops'
import { fitsWithin, formatBytes, remainingBytes, upsertFont, usedBytes } from '../lib/fontStore'
import { t } from '../lib/i18n'
import { CLIENT_STORAGE_LIMIT, FontSaveHandler, FontUsage, StoredFont } from '../lib/types'
import { awaitResponse, nextRequestId } from './bridge'
import { findFontFiles } from './fontFolder'
import { packFont } from './fontPack'
import { saveFoundFonts, SaveReply, SaveRequest, scanDetailLines } from './fontScanSave'
import {
  abortScan,
  beginRetry,
  buildScanDisplay,
  clearScan,
  countOutcomes,
  failScan,
  finishScan,
  getScanState,
  RowOutcome,
  setScanProgress,
  settleRetry,
  startScan,
  useFontScanState
} from './fontScanState'
import { screenUpload } from './fontScreen'
import { Button, IconButton, LinkButton, Option } from './parts'

type Props = {
  /** The fonts that go into the PDF, the most used first */
  fonts: FontUsage[]
  /** The pages each family is on */
  pages: ReadonlyMap<string, number[]>
  pageCount: number
  stops: FontStop[]
  stored: StoredFont[]
  onOutline: (family: string, outlined: boolean) => void
  onOpenFamily: (family: string) => void
  onOpenStorage: () => void
  onRetryDownloads: () => void
}

/** More than this many fonts make a list nobody reads */
const FONTS_SHOWN = 6

export function FontsInside(props: Props): JSX.Element {
  const { fonts, stops, stored } = props
  const [all, setAll] = useState(false)
  const scan = useFontScanState()
  const open = stops.filter((stop) => !stop.outlined)
  const outlined = stops.filter((stop) => stop.outlined)
  const stopped = new Set(stops.map((stop) => stop.family))
  const order = [...new Set(fonts.map((font) => font.family))]
  const families = fontFamilies(fonts, stored)
    .filter((row) => !stopped.has(row.family))
    .sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family))
  const shown =
    all || families.length <= FONTS_SHOWN + 1 ? families : families.slice(0, FONTS_SHOWN)
  const rest = families.length - shown.length
  const onPages = (family: string): string => whereUsed(props.pages.get(family), props.pageCount)
  const busy = scan.progress !== null
  const canFind = open.some((stop) => stop.why !== 'failed')

  const look = (family: string | null, files: File[]): void => {
    const wanted = open.filter(
      (stop) => stop.why !== 'failed' && (family === null || stop.family === family)
    )
    void lookThrough(
      files,
      wanted.flatMap((stop) => stop.fonts),
      stored
    )
  }
  const folder = (
    <FilePicker folder disabled={busy} onPick={(files) => look(null, files)}>
      {t('fonts.chooseFolder')}
    </FilePicker>
  )

  return (
    <Fragment>
      {open.map((stop) => (
        <StopCard
          key={stop.family}
          stop={stop}
          where={onPages(stop.family)}
          busy={busy}
          folder={open.length === 1 && canFind ? folder : null}
          onPick={(files) => look(stop.family, files)}
          onOutline={props.onOutline}
          onOpenFamily={props.onOpenFamily}
          onRetry={props.onRetryDownloads}
        />
      ))}
      {open.length > 1 && canFind ? <div class="panel-actions">{folder}</div> : null}
      {scan.progress === null ? null : (
        <p class="note">
          {t('fonts.scanning', { current: scan.progress.done, total: scan.progress.total })}
        </p>
      )}
      <ScanResult stored={stored} />
      {outlined.map((stop) => (
        <Option
          key={stop.family}
          ticked
          label={t('stops.outlineNamed', { family: stop.family })}
          help={`${stylesOf(stop)} · ${onPages(stop.family)}`}
          onChange={(value) => props.onOutline(stop.family, value)}
        />
      ))}

      {fonts.length === 0 ? <p class="note">{t('fonts.none')}</p> : null}
      {families.length === 0 ? null : open.length > 0 ? (
        <p class="note">
          {t('fonts.ready', { families: shown.map((row) => row.family).join(', '), rest })}
        </p>
      ) : (
        <div class="font-rows">
          {shown.map((row) => (
            <button
              key={row.family}
              type="button"
              class="font-row"
              onClick={() => props.onOpenFamily(row.family)}
            >
              <span class="medium">{row.family}</span>
              <span class="grow cut soft">
                {row.styles.map((style) => style.usage.style).join(', ')}
              </span>
              <span class="soft">{onPages(row.family)}</span>
              <span class="good">
                <IconCheck16 />
              </span>
            </button>
          ))}
        </div>
      )}
      {rest === 0 || open.length > 0 ? null : (
        <div>
          <LinkButton onClick={() => setAll(true)}>
            {t('fonts.showRest', { count: rest })}
          </LinkButton>
        </div>
      )}
      {stored.length === 0 ? null : (
        <div>
          <LinkButton onClick={props.onOpenStorage}>
            {t('fonts.storage', {
              used: (usedBytes(stored) / 1024 / 1024).toFixed(1),
              limit: CLIENT_STORAGE_LIMIT / 1024 / 1024
            })}
          </LinkButton>
        </div>
      )}
    </Fragment>
  )
}

function stylesOf(stop: FontStop): string {
  return stop.fonts.map((font) => font.style).join(', ')
}

const PAGES_NAMED = 3

function whereUsed(pages: readonly number[] = [], pageCount: number): string {
  if (pages.length === pageCount && pageCount > 1) return t('fonts.everyPage')
  if (pages.length > PAGES_NAMED) return t('pages.many', { count: pages.length })
  return t('pages.numbers', { count: pages.length, list: pages.join(', '), rest: 0 })
}

function StopCard({
  stop,
  where,
  busy,
  folder,
  onPick,
  onOutline,
  onOpenFamily,
  onRetry
}: {
  stop: FontStop
  where: string
  busy: boolean
  folder: JSX.Element | null
  onPick: (files: File[]) => void
  onOutline: Props['onOutline']
  onOpenFamily: Props['onOpenFamily']
  onRetry: () => void
}): JSX.Element {
  return (
    <div class="panel panel-warn">
      <div>
        <div class="strong warn">{stop.family}</div>
        <p>
          {stylesOf(stop)} · {where}
          <br />
          {t(`stops.${stop.why}`)}{' '}
          {stop.why === 'failed' ? null : (
            <LinkButton onClick={() => onOpenFamily(stop.family)}>{t('stops.byStyle')}</LinkButton>
          )}
        </p>
      </div>
      <div class="panel-actions">
        {stop.why === 'failed' ? (
          <Button wide disabled={busy} onClick={onRetry}>
            {t('app.retry')}
          </Button>
        ) : (
          <FilePicker disabled={busy} onPick={onPick}>
            {t('stops.addFile')}
          </FilePicker>
        )}
        {folder}
      </div>
      <Option
        ticked={false}
        label={t('stops.outline')}
        help={t('stops.outlineSays')}
        onChange={(value) => onOutline(stop.family, value)}
      />
    </div>
  )
}

/** A button that opens the computer's window for picking files, or one folder with all that is in it */
function FilePicker({
  folder,
  disabled,
  onPick,
  children
}: {
  folder?: boolean
  disabled: boolean
  onPick: (files: File[]) => void
  children: string
}): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  return (
    <Fragment>
      <Button
        wide
        icon={folder ? <IconFolder16 /> : undefined}
        disabled={disabled}
        onClick={() => {
          if (folder) {
            input.current?.setAttribute('webkitdirectory', '')
            input.current?.setAttribute('directory', '')
          }
          input.current?.click()
        }}
      >
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={folder ? undefined : '.ttf,.otf,.ttc,.otc'}
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])]
          event.currentTarget.value = ''
          if (files.length > 0) onPick(files)
        }}
      />
    </Fragment>
  )
}

const SAVE_TIMEOUT_MS = 30_000

async function requestSave(request: SaveRequest): Promise<SaveReply> {
  const reqId = nextRequestId('save')
  const reply = awaitResponse<{ ok: boolean; error?: string }>(reqId, SAVE_TIMEOUT_MS)
  emit<FontSaveHandler>('font:save', { ...request, quiet: true, reqId })
  return await reply
}

/** Finds the missing fonts among these files and saves them */
async function lookThrough(
  files: File[],
  missing: FontUsage[],
  stored: StoredFont[]
): Promise<void> {
  startScan()
  try {
    const result = await findFontFiles(files, missing, setScanProgress)
    const outcome = await saveFoundFonts(result, missing, stored, {
      screen: async (match, font, have) => {
        const verdict = screenUpload(
          await packFont(match.bytes),
          match.fileName,
          match.probe,
          match.facts,
          font,
          have
        )
        return verdict.ok
          ? { ok: true, save: verdict.save }
          : {
              ok: false,
              message: verdict.notice.message,
              storage: verdict.storage,
              save: verdict.save
            }
      },
      save: requestSave,
      upsert: upsertFont
    })
    const troubles = [...outcome.failures.values()].filter((failure) => !failure.storage)
    const { display, pending } = buildScanDisplay(result, outcome, missing, [
      ...scanDetailLines(result, outcome),
      ...new Set(troubles.map((failure) => failure.error))
    ])
    finishScan(display, pending)
  } catch (error) {
    failScan(
      t('fonts.scanFailed', { error: error instanceof Error ? error.message : String(error) })
    )
    abortScan()
  }
}

async function retry(key: string, have: readonly StoredFont[]): Promise<readonly StoredFont[]> {
  const request = getScanState().pending.get(key)
  if (request === undefined) return have
  const generation = beginRetry(key)
  if (generation === null) return have
  const failed = (error: string, storage: boolean): RowOutcome => ({
    kind: 'unsaved',
    fileName: request.font.fileName,
    bytes: request.bytes.length,
    error,
    storage,
    retry: true
  })
  if (!fitsWithin(have, request.font, request.bytes.length)) {
    settleRetry(key, failed(t('fonts.rowNoRoom'), true), generation)
    return have
  }
  const reply = await requestSave(request)
  if (reply?.ok === true) {
    settleRetry(key, null, generation)
    return upsertFont(have, request.font)
  }
  settleRetry(key, failed(reply?.error ?? t('fonts.saveNoReply'), false), generation)
  return have
}

/** What came of the last search for font files. It stays until it is closed or the next one starts */
function ScanResult({ stored }: { stored: StoredFont[] }): JSX.Element | null {
  const { display, pending, retrying } = useFontScanState()
  if (display === null) return null
  const counts = countOutcomes(display.outcomes)
  // Nothing left to say once every font was found
  if (counts.unsaved + counts.notFound === 0 && display.saved > 0) return null

  const retryAll = async (): Promise<void> => {
    let have: readonly StoredFont[] = stored
    for (const key of [...pending.keys()]) have = await retry(key, have)
  }

  return (
    <div class="panel">
      <div class="panel-head">
        <span class="strong grow">
          {t('fonts.found', { found: display.saved, missing: counts.unsaved + counts.notFound })}
        </span>
        <IconButton label={t('app.close')} onClick={clearScan}>
          <IconClose16 />
        </IconButton>
      </div>
      {counts.needBytes > 0 ? (
        <p>
          {t('fonts.needRoom', {
            need: formatBytes(counts.needBytes),
            free: formatBytes(remainingBytes(stored))
          })}
        </p>
      ) : null}
      {display.lines.map((line) => (
        <p key={line} class="soft">
          {line}
        </p>
      ))}
      {pending.size === 0 ? null : (
        <div>
          <Button disabled={retrying.size > 0} onClick={() => void retryAll()}>
            {t('fonts.retrySaving')}
          </Button>
        </div>
      )}
    </div>
  )
}
