import {
  Button,
  IconButton,
  IconClose24,
  IconFolder16,
  IconWarning16,
  Muted,
  Text
} from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Fragment, JSX } from 'preact'
import { useRef, useState } from 'preact/hooks'

import { t } from '../lib/i18n'
import { fontKey } from '../lib/fontInventory'
import { fontFamilies } from '../lib/fontFamilies'
import { missingFonts, uploadedProblems } from '../lib/fontStatus'
import { fitsWithin, formatBytes, remainingBytes, upsertFont, usedBytes } from '../lib/fontStore'
import { CLIENT_STORAGE_LIMIT, FontSaveHandler, FontUsage, StoredFont } from '../lib/types'
import { findFontFiles } from './fontFolder'
import { screenUpload } from './fontScreen'
import { packFont } from './fontPack'
import { FontFamilyRow } from './FontFamilyRow'
import { Section } from './Section'
import { awaitResponse, nextRequestId } from './bridge'
import { saveFoundFonts, SaveReply, SaveRequest, scanIncompleteLine } from './fontScanSave'
import {
  abortScan,
  beginRetry,
  buildScanDisplay,
  clearScan,
  countOutcomes,
  failScan,
  finishScan,
  RowOutcome,
  ScanDisplay,
  setScanProgress,
  settleRetry,
  startScan,
  useFontScanState
} from './fontScanState'

type Props = {
  fonts: FontUsage[]
  stored: StoredFont[]
  disabled: boolean
  onOpenFamily: (family: string) => void
  onOpenStorage: () => void
}

export function FontPanel({
  fonts,
  stored,
  disabled,
  onOpenFamily,
  onOpenStorage
}: Props): JSX.Element {
  const missing = missingFonts(fonts, stored)
  const families = fontFamilies(fonts, stored)
  const scan = useFontScanState()
  const used = usedBytes(stored)
  const share = Math.min(1, used / CLIENT_STORAGE_LIMIT)
  const inUse = new Set(fonts.map((font) => fontKey(font)))
  const unused = stored.filter((font) => !inUse.has(fontKey(font)))
  const unusedBytes = unused.reduce((sum, font) => sum + font.byteLength, 0)
  const storedFamilies = [...new Set(stored.map((font) => font.family))]
  const busy = disabled || scan.progress !== null

  const files = uploadedProblems(fonts, stored)
  const banner =
    missing.length > 0
      ? {
          head: t('fonts.bannerMissing', { count: missing.length }),
          detail: t('fonts.bannerMissingDetail')
        }
      : files.length > 0
        ? {
            head: t('fonts.bannerFiles', { count: files.length }),
            detail: `${files[0].font.family} ${files[0].font.style}`
          }
        : null

  async function retry(key: string, have: readonly StoredFont[]): Promise<readonly StoredFont[]> {
    const request = scan.pending.get(key)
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

  async function retryAll(): Promise<void> {
    let have: readonly StoredFont[] = stored
    for (const key of [...scan.pending.keys()]) have = await retry(key, have)
  }

  return (
    <Fragment>
      {banner === null ? null : (
        <div class="fontBanner">
          <div class="fontBannerIcon">
            <IconWarning16 />
          </div>
          <div class="fontBannerBody">
            <div class="fontBannerHead">
              <Text>{banner.head}</Text>
            </div>
            <div class="fontBannerDetail">{banner.detail}</div>
          </div>
        </div>
      )}

      {fonts.length === 0 ? null : (
        <FolderScan missing={missing} stored={stored} disabled={busy} progress={scan.progress} />
      )}

      {scan.display === null ? null : (
        <ScanResultBox
          display={scan.display}
          pendingCount={scan.pending.size}
          free={remainingBytes(stored)}
          disabled={busy || scan.retrying.size > 0}
          onRetryAll={() => {
            void retryAll()
          }}
          onClose={clearScan}
        />
      )}

      <Section
        title={t('fonts.sectionThisFile')}
        aside={
          families.length === 0 ? undefined : (
            <Muted>{t('fonts.familyCount', { count: fonts.length })}</Muted>
          )
        }
      >
        {families.length === 0 ? (
          <Text>
            <Muted>{t('fonts.none')}</Muted>
          </Text>
        ) : (
          families.map((row) => (
            <FontFamilyRow key={row.family} row={row} onOpen={() => onOpenFamily(row.family)} />
          ))
        )}
      </Section>

      <Section
        title={t('fonts.storageSection')}
        aside={
          <Muted>
            {t('fonts.storageUsage', {
              used: formatBytes(used),
              limit: formatBytes(CLIENT_STORAGE_LIMIT)
            })}
          </Muted>
        }
      >
        <div class="storageBar">
          <div
            class={share >= 0.9 ? 'storageBarFill warn' : 'storageBarFill'}
            style={`width: ${share * 100}%`}
          />
        </div>
        <div class="storageSummary">
          <div class="storageNames">
            <Text>
              {storedFamilies.length === 0 ? (
                <Muted>{t('fonts.storedNone')}</Muted>
              ) : (
                storedFamilies.join(' · ')
              )}
            </Text>
          </div>
          {stored.length === 0 ? null : (
            <button type="button" class="linkButton" onClick={onOpenStorage}>
              {t('fonts.storageManage')}
            </button>
          )}
        </div>
        {stored.length === 0 ? null : (
          <div class="storageUnused">
            <Text>
              <Muted>
                {unused.length === 0
                  ? t('fonts.storedAllInUse')
                  : t('fonts.storageUnused', {
                      count: unused.length,
                      size: formatBytes(unusedBytes)
                    })}
              </Muted>
            </Text>
          </div>
        )}
      </Section>
    </Fragment>
  )
}

function ScanResultBox({
  display,
  pendingCount,
  free,
  disabled,
  onRetryAll,
  onClose
}: {
  display: ScanDisplay
  pendingCount: number
  free: number
  disabled: boolean
  onRetryAll: () => void
  onClose: () => void
}): JSX.Element {
  const counts = countOutcomes(display.outcomes)
  const otherFailures = counts.unsaved - counts.noRoom
  const parts: string[] = []
  if (display.saved > 0 || counts.unsaved + counts.notFound === 0) {
    parts.push(t('fonts.scanBoxSaved', { count: display.saved }))
  }
  if (counts.noRoom > 0) parts.push(t('fonts.scanBoxNoRoom', { count: counts.noRoom }))
  if (otherFailures > 0) parts.push(t('fonts.scanBoxUnsaved', { count: otherFailures }))
  if (counts.notFound > 0) parts.push(t('fonts.scanBoxNotFound', { count: counts.notFound }))
  const warn = counts.unsaved > 0 || (display.saved === 0 && counts.notFound > 0)

  return (
    <div class={warn ? 'scanBox warn' : 'scanBox'}>
      <div class="rowBetween scanBoxHead">
        <div class="ellipsis">
          <Text>
            {t('fonts.scanBoxTitle')} {parts.join(' · ')}
          </Text>
        </div>
        <IconButton
          aria-label={t('fonts.scanBoxClose')}
          onClick={onClose}
          title={t('fonts.scanBoxClose')}
        >
          <IconClose24 />
        </IconButton>
      </div>
      {counts.needBytes > 0 ? (
        <div class="scanBoxLine">
          <Muted>
            {t('fonts.scanBoxStorage', {
              need: formatBytes(counts.needBytes),
              free: formatBytes(free)
            })}
          </Muted>
        </div>
      ) : null}
      {display.lines.map((line) => (
        <div class="scanBoxLine" key={line}>
          <Muted>{line}</Muted>
        </div>
      ))}
      {pendingCount > 0 ? (
        <div class="scanBoxActions">
          <Button disabled={disabled} onClick={onRetryAll} secondary>
            {t('fonts.scanBoxRetryAll', { count: pendingCount })}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

const SAVE_TIMEOUT_MS = 30_000

async function requestSave(request: SaveRequest): Promise<SaveReply> {
  const reqId = nextRequestId('save')
  const reply = awaitResponse<{ ok: boolean; error?: string }>(reqId, SAVE_TIMEOUT_MS)
  emit<FontSaveHandler>('font:save', { ...request, quiet: true, reqId })
  return await reply
}

function FolderScan({
  missing,
  stored,
  disabled,
  progress
}: {
  missing: FontUsage[]
  stored: StoredFont[]
  disabled: boolean
  progress: { done: number; total: number } | null
}): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [helpOpen, setHelpOpen] = useState(false)

  const idle = missing.length === 0

  async function scan(files: File[]): Promise<void> {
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

      const incomplete = scanIncompleteLine(result)
      const built = buildScanDisplay(
        result,
        outcome,
        missing,
        incomplete === null ? [] : [incomplete]
      )
      finishScan(built.display, built.pending)
    } catch (error) {
      failScan(
        t('fonts.scanFailed', { error: error instanceof Error ? error.message : String(error) })
      )
      abortScan()
    } finally {
      if (input.current !== null) input.current.value = ''
    }
  }

  return (
    <Fragment>
      <div class="scanRow">
        {idle ? (
          <span />
        ) : (
          <Button
            disabled={disabled}
            onClick={() => {
              const element = input.current
              if (element === null) return
              element.setAttribute('webkitdirectory', '')
              element.setAttribute('directory', '')
              element.click()
            }}
            secondary
          >
            <span class="buttonWithIcon">
              <IconFolder16 />
              {t('fonts.scanFolder')}
            </span>
          </Button>
        )}
        {progress === null ? (
          <button
            aria-expanded={helpOpen}
            class="linkButton"
            onClick={() => setHelpOpen(!helpOpen)}
            type="button"
          >
            {t('fonts.whyFile')}
          </button>
        ) : (
          <Text>
            <Muted>{t('fonts.scanning', { current: progress.done, total: progress.total })}</Muted>
          </Text>
        )}
      </div>

      {helpOpen ? (
        <div class="scanHelp">
          <Text>
            <Muted>{t('fonts.help')}</Muted>
          </Text>
        </div>
      ) : null}
      {idle ? null : (
        <div class="scanHelp">
          <Text>
            <Muted>{t('fonts.scanHint')}</Muted>
          </Text>
        </div>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const list = (event.currentTarget as HTMLInputElement).files
          if (list !== null && list.length > 0) void scan([...list])
        }}
      />
    </Fragment>
  )
}
