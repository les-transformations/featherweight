import { IconClose16, IconWarning16 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Component, ComponentChildren, JSX } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { suggestName } from '../lib/fileName'
import { fontStops, neededFonts } from '../lib/fontStops'
import { t } from '../lib/i18n'
import { issuesOf, pageNotices } from '../lib/pageIssues'
import { fontsOf, preflightOf } from '../lib/pageScans'
import { DEFAULT_AUTHOR, NOTHING_TYPED, resolveDetails, TypedDetails } from '../lib/pdfDetails'
import { forecastImages } from '../lib/preflight'
import { DEFAULT_SETTINGS, FrameItem, FrameThumbsRequestHandler } from '../lib/types'
import { AllImages } from './AllImages'
import { Done, DoneLine, Stopped, Working } from './ExportStep'
import { FontFamilyPage } from './FontFamilyPage'
import { FontsInside } from './FontsInside'
import { FontStoragePage } from './FontStoragePage'
import { OutlinedTexts } from './OutlinedTexts'
import { PagesStep } from './PagesStep'
import { Behind, IconButton } from './parts'
import { Hold, SettingsLine, SettingsStep } from './SettingsStep'
import { Step, StepHeader } from './StepHeader'
import { TextInside } from './TextInside'
import { useExport } from './useExport'
import { useFontDownloads } from './useFontDownloads'
import { useMainState } from './useMainState'
import { usePages } from './usePages'

export function App(): JSX.Element {
  return (
    <ErrorBoundary>
      <AppBody />
    </ErrorBoundary>
  )
}

class ErrorBoundary extends Component<{ children: ComponentChildren }, { crashed: boolean }> {
  state = { crashed: false }

  componentDidCatch(error: unknown): void {
    console.error('[Featherweight]', error)
    this.setState({ crashed: true })
  }

  render(): ComponentChildren {
    return this.state.crashed ? <p class="crashed">{t('app.crashed')}</p> : this.props.children
  }
}

/** A screen behind a link, on top of the step it was opened from */
type Subpage =
  { kind: 'outlined' | 'images' | 'storage' | 'inside' } | { kind: 'family'; family: string }

function toggled<T>(all: ReadonlySet<T>, one: T): ReadonlySet<T> {
  const next = new Set(all)
  if (!next.delete(one)) next.add(one)
  return next
}

function AppBody(): JSX.Element {
  const main = useMainState()
  const { items, scans, imageSizes, thumbs, storedFonts, settings } = main
  const pages = usePages(items)
  const exporter = useExport(
    storedFonts,
    settings.embedText,
    settings.keepLinks,
    settings.glyphFallback
  )

  const [step, setStep] = useState<Step>('pages')
  const [subpage, setSubpage] = useState<Subpage | null>(null)
  const [openLines, setOpenLines] = useState<ReadonlySet<SettingsLine>>(new Set())
  const [openResults, setOpenResults] = useState<ReadonlySet<DoneLine>>(new Set())
  const [typed, setTyped] = useState<TypedDetails>(NOTHING_TYPED)
  // Kept only while the plugin is open, so that nobody gets outlines they did not ask for this time
  const [outlinedFamilies, setOutlinedFamilies] = useState<ReadonlySet<string>>(new Set())

  const preflight = useMemo(
    () => preflightOf(pages.ticked, scans, imageSizes),
    [pages.ticked, scans, imageSizes]
  )
  const fonts = useMemo(() => fontsOf(pages.ticked, scans), [pages.ticked, scans])
  const needed = useMemo(
    () => (settings.embedText ? neededFonts(fonts, preflight?.textRejects ?? []) : []),
    [fonts, preflight, settings.embedText]
  )
  const downloads = useFontDownloads(needed, preflight !== null)
  const stops = fontStops(needed, storedFonts, downloads.failed, outlinedFamilies)
  const missing = stops.filter((stop) => !stop.outlined).map((stop) => stop.family)
  const outlineFonts = stops.filter((stop) => stop.outlined).flatMap((stop) => stop.fonts)
  const families = new Set(needed.map((font) => font.family))

  const issues = pages.ticked.map((page) => {
    const scan = scans.get(page.id)
    return scan === undefined || !settings.embedText
      ? { outlined: [], missing: [] }
      : issuesOf(scan, stops)
  })
  const notices = pages.ticked.length === 0 ? [] : pageNotices(settings.embedText, issues)

  const hold: Hold | null =
    pages.ticked.length === 0
      ? { kind: 'empty' }
      : preflight === null
        ? { kind: 'reading' }
        : missing.length > 0
          ? { kind: 'fonts', families: missing }
          : downloads.waiting > 0
            ? {
                kind: 'downloads',
                ready: downloads.total - downloads.waiting,
                total: downloads.total
              }
            : null

  const suggested = suggestName(
    pages.ticked.map((page) => page.name),
    main.docName
  )
  const { fileName, details } = resolveDetails(typed, suggested)

  // A missing font opens its line by itself. The user can still close it
  const missingNow = missing.join('\n')
  useEffect(() => {
    if (step === 'settings' && missingNow !== '') {
      setOpenLines((previous) => new Set(previous).add('fonts'))
    }
  }, [step, missingNow])

  const asked = useRef(new Map<string, number>())
  useEffect(() => {
    const ids = new Set(pages.all.map((page) => page.id))
    for (const id of [...asked.current.keys()]) if (!ids.has(id)) asked.current.delete(id)
    const wanted = pages.all.filter((page) => asked.current.get(page.id) !== page.version)
    if (wanted.length === 0) return
    for (const page of wanted) asked.current.set(page.id, page.version)
    emit<FrameThumbsRequestHandler>(
      'frames:thumbs:request',
      wanted.map((page) => page.id)
    )
  }, [pages.all])

  /** The pages of the running or last export. The list can change meanwhile */
  const [exported, setExported] = useState<readonly FrameItem[]>([])
  const startExport = (): void => {
    setExported(pages.ticked)
    setOpenResults(new Set())
    setStep('export')
    exporter.start({
      order: pages.ticked.map((page) => page.id),
      settings,
      fileName,
      details,
      outlineFonts: outlineFonts.map(({ family, style }) => ({ family, style }))
    })
  }

  const goTo = (next: Step): void => {
    setSubpage(null)
    setStep(next)
  }
  const openSettings = (line: SettingsLine): void => {
    setOpenLines((previous) => new Set(previous).add(line))
    goTo('settings')
  }

  const finished = step === 'export' && exporter.report !== null

  return (
    <div class="app">
      <StepHeader
        current={step}
        finished={finished}
        canOpen={(next) =>
          !exporter.busy &&
          (next === 'pages' ||
            (next === 'settings' && pages.ticked.length > 0) ||
            (next === 'export' && exporter.report !== null))
        }
        onOpen={goTo}
      />

      <PagesStep
        hidden={step !== 'pages' || subpage !== null}
        pages={pages}
        available={main.available}
        editor={main.editor}
        scans={scans}
        thumbs={thumbs}
        issues={new Map(pages.ticked.map((page, index) => [page.id, issues[index]]))}
        notices={notices}
        onNotice={(kind) => {
          if (kind === 'outlined') setSubpage({ kind: 'outlined' })
          else openSettings(kind === 'fonts' ? 'fonts' : 'text')
        }}
        onNext={() => goTo('settings')}
      />

      <SettingsStep
        hidden={step !== 'settings' || subpage !== null}
        settings={settings}
        onChange={main.applySettings}
        onReset={() => {
          main.applySettings(DEFAULT_SETTINGS)
          setTyped(NOTHING_TYPED)
          setOutlinedFamilies(new Set())
        }}
        open={openLines}
        onToggle={(line) => setOpenLines((previous) => toggled(previous, line))}
        fontCount={{
          ready: families.size - stops.length,
          missing: missing.length,
          outlined: stops.length - missing.length
        }}
        fonts={
          <FontsInside
            fonts={fonts}
            needed={needed}
            stops={stops}
            stored={storedFonts}
            onOutline={(family, outlined) =>
              setOutlinedFamilies((previous) =>
                previous.has(family) === outlined ? previous : toggled(previous, family)
              )
            }
            onOpenFamily={(family) => setSubpage({ kind: 'family', family })}
            onOpenStorage={() => setSubpage({ kind: 'storage' })}
            onRetryDownloads={downloads.retry}
          />
        }
        images={preflight === null ? null : forecastImages(preflight, settings)}
        onSeeImages={() => setSubpage({ kind: 'images' })}
        typed={typed}
        suggested={{ name: suggested, author: DEFAULT_AUTHOR }}
        fileName={fileName}
        onType={(next) => setTyped((previous) => ({ ...previous, ...next }))}
        hold={hold}
        pageCount={pages.ticked.length}
        onBack={() => goTo('pages')}
        onExport={startExport}
      />

      {step !== 'export' || subpage !== null ? null : exporter.busy ? (
        <Working
          progress={exporter.progress}
          pages={exported}
          thumbs={thumbs}
          onCancel={() => {
            exporter.cancel()
            goTo('settings')
          }}
        />
      ) : exporter.problem !== null ? (
        <Stopped
          problem={exporter.problem}
          onBack={() => goTo('settings')}
          onRetry={exporter.retry}
        />
      ) : exporter.report !== null ? (
        <Done
          report={exporter.report}
          firstPage={thumbs.get(exported[0]?.id ?? '')}
          open={openResults}
          onToggle={(line) => setOpenResults((previous) => toggled(previous, line))}
          onRead={() => setSubpage({ kind: 'inside' })}
          onBack={() => goTo('settings')}
          onAgain={() => (hold === null ? startExport() : goTo('settings'))}
        />
      ) : null}

      {subpage === null ? null : (
        <Behind
          title={subpage.kind === 'family' ? subpage.family : t(`behind.${subpage.kind}`)}
          onBack={() => setSubpage(null)}
        >
          {subpage.kind === 'outlined' ? <OutlinedTexts issues={issues} /> : null}
          {subpage.kind === 'images' && preflight !== null ? (
            <AllImages preflight={preflight} settings={settings} />
          ) : null}
          {subpage.kind === 'storage' ? (
            <FontStoragePage stored={storedFonts} fonts={fonts} />
          ) : null}
          {subpage.kind === 'inside' ? (
            <TextInside lines={exporter.report?.extractable ?? []} />
          ) : null}
          {subpage.kind === 'family' ? (
            <FontFamilyPage
              family={subpage.family}
              fonts={fonts}
              stored={storedFonts}
              onNotice={main.showNotice}
            />
          ) : null}
        </Behind>
      )}

      {main.notice === null ? null : (
        <div class="notice notice-floating" role="alert">
          <IconWarning16 />
          <span class="notice-text">{main.notice.message}</span>
          <IconButton label={t('app.close')} onClick={() => main.showNotice(null)}>
            <IconClose16 />
          </IconButton>
        </div>
      )}
    </div>
  )
}
