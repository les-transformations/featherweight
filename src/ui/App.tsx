import { Banner, Container, Divider, IconWarning16, VerticalSpace } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { Component, ComponentChildren, Fragment, JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { suggestFileName } from '../lib/fileName'
import { fontStops, neededFonts } from '../lib/fontStops'
import { MessageKey, t } from '../lib/i18n'
import { outlinedTexts } from '../lib/preflight'
import { DEFAULT_SETTINGS, FrameThumbsRequestHandler } from '../lib/types'
import { PLUGIN_VERSION } from './buildInfo'
import { ExportFooter, ExportHold } from './ExportFooter'
import { FontFamilyPage } from './FontFamilyPage'
import { FontPanel } from './FontPanel'
import { FontStoragePage } from './FontStoragePage'
import { FontStops } from './FontStops'
import { FramesScreen } from './FramesScreen'
import { ImagesPanel } from './ImagesPanel'
import { MainScreen } from './MainScreen'
import { OptionsPanel } from './OptionsPanel'
import { PAGES_SHOWN } from './PageStrip'
import { PreviewPanel } from './PreviewPanel'
import { ResultScreen } from './ResultScreen'
import { ScreenHeader } from './Screen'
import { TabBar, TabId, TAB_IDS } from './TabBar'
import { TextScreen } from './TextScreen'
import { useExport } from './useExport'
import { useFontDownloads } from './useFontDownloads'
import { useFrameOrder } from './useFrameOrder'
import { useMainState } from './useMainState'

export function App(): JSX.Element {
  return (
    <ErrorBoundary>
      <AppBody />
    </ErrorBoundary>
  )
}

class ErrorBoundary extends Component<{ children: ComponentChildren }, { crashed: boolean }> {
  state = { crashed: false }

  componentDidCatch(): void {
    this.setState({ crashed: true })
  }

  render(): ComponentChildren {
    if (this.state.crashed) {
      return (
        <Container space="medium">
          <VerticalSpace space="large" />
          <Banner icon={<IconWarning16 />} variant="warning">
            {t('app.crashed')}
          </Banner>
        </Container>
      )
    }
    return this.props.children
  }
}

type Subpage = 'outline' | 'extracted' | 'family' | 'storage' | null

const SUB_TITLES: Record<Exclude<Subpage, null | 'family'>, MessageKey> = {
  outline: 'screen.text',
  extracted: 'screen.preview',
  storage: 'screen.storage'
}

function initialSubpage(): Subpage {
  if (initialFamily() !== null) return 'family'
  const preset = (window as { __PREVIEW_SUB__?: string }).__PREVIEW_SUB__
  return preset === 'storage' || preset === 'outline' || preset === 'extracted' ? preset : null
}

function initialFamily(): string | null {
  const preset = (window as { __PREVIEW_FAMILY__?: string }).__PREVIEW_FAMILY__
  return preset === undefined || preset === '' ? null : preset
}

function initialTab(): TabId {
  const preset = (window as { __PREVIEW_SCREEN__?: string }).__PREVIEW_SCREEN__
  return preset !== undefined && (TAB_IDS as readonly string[]).includes(preset)
    ? (preset as TabId)
    : 'start'
}

function AppBody(): JSX.Element {
  const [tab, setTab] = useState<TabId>(initialTab)
  const [subpage, setSubpage] = useState<Subpage>(initialSubpage)
  const [family, setFamilyName] = useState<string | null>(initialFamily)
  const [firstPage, setFirstPage] = useState<Uint8Array | undefined>(undefined)

  const setFamily = (name: string): void => {
    setFamilyName(name)
    setSubpage('family')
  }

  const main = useMainState()
  const { items, fonts, storedFonts, settings, preflight, showNotice } = main
  const order = useFrameOrder(items, main.selectionSerial)
  const exporter = useExport(
    storedFonts,
    settings.embedText,
    settings.keepLinks,
    settings.glyphFallback
  )

  const knowsSelection = main.selectionSerial > 0
  const orderDisabled = knowsSelection && items.length < 2
  const disabledTabs: TabId[] = orderDisabled ? ['order'] : []

  // Kept only while the plugin is open, so that nobody gets outlines they did not ask for this time
  const [outlinedFamilies, setOutlinedFamilies] = useState<ReadonlySet<string>>(new Set())
  const needed = settings.embedText ? neededFonts(fonts, preflight?.textRejects ?? []) : []
  const downloads = useFontDownloads(needed, preflight !== null)
  const stops = fontStops(needed, storedFonts, downloads.failed, outlinedFamilies)
  const open = stops.filter((stop) => !stop.outlined)
  const outlineFonts = stops.filter((stop) => stop.outlined).flatMap((stop) => stop.fonts)
  const problemTabs: TabId[] = open.length > 0 ? ['fonts'] : []
  const hold: ExportHold =
    open.length > 0
      ? { kind: 'fonts', first: open[0].family, rest: open.length - 1 }
      : downloads.waiting > 0
        ? {
            kind: 'downloads',
            ready: downloads.total - downloads.waiting,
            total: downloads.total
          }
        : null

  useEffect(() => {
    if (orderDisabled && tab === 'order') setTab('start')
  }, [orderDisabled, tab])

  useEffect(() => {
    if (main.selectionSerial > 0 && items.length === 0 && subpage === 'outline') setSubpage(null)
  }, [main.selectionSerial, items.length, subpage])

  const shownFirstPage = firstPage ?? order.visible[0]?.thumb

  const goTab = (next: TabId): void => {
    setSubpage(null)
    setTab(next)
  }

  const thumbsAsked = useRef<{ serial: number; ids: Set<string> }>({ serial: -1, ids: new Set() })
  useEffect(() => {
    const wanted =
      tab === 'order' ? order.visible : tab === 'start' ? order.visible.slice(0, PAGES_SHOWN) : []
    if (wanted.length === 0) return
    if (thumbsAsked.current.serial !== main.selectionSerial) {
      thumbsAsked.current = { serial: main.selectionSerial, ids: new Set() }
    }
    const asked = thumbsAsked.current.ids
    const ids = wanted.map((item) => item.id).filter((id) => !asked.has(id))
    if (ids.length === 0) return
    for (const id of ids) asked.add(id)
    emit<FrameThumbsRequestHandler>('frames:thumbs:request', ids)
  }, [tab, main.selectionSerial, order.visible])

  useEffect(() => {
    if (exporter.report !== null) {
      setSubpage((current) => (current === 'extracted' ? current : null))
      setTab('result')
    }
  }, [exporter.report])

  function handleExport(): void {
    setFirstPage(order.visible[0]?.thumb)
    exporter.start({
      order: order.visible.map((item) => item.id),
      settings,
      fileName: suggestFileName(
        order.visible.map((item) => item.name),
        main.docName,
        new Date()
      ),
      outlineFonts: outlineFonts.map(({ family, style }) => ({ family, style }))
    })
  }

  return (
    <div class="appRoot">
      <TabBar active={tab} problems={problemTabs} disabled={disabledTabs} onSelect={goTab} />

      {subpage === null ? null : (
        <ScreenHeader
          title={subpage === 'family' ? (family ?? '') : t(SUB_TITLES[subpage])}
          onBack={() => setSubpage(null)}
        />
      )}

      <div class="appScroll">
        {subpage === 'outline' ? (
          <TextScreen rejects={outlinedTexts(preflight?.textRejects ?? [], outlineFonts)} />
        ) : null}

        {subpage === 'extracted' ? (
          <PreviewPanel lines={exporter.report?.extractable ?? []} />
        ) : null}

        {subpage === 'storage' ? (
          <FontStoragePage stored={storedFonts} fonts={fonts} disabled={exporter.busy} />
        ) : null}

        {subpage === 'family' && family !== null ? (
          <FontFamilyPage
            family={family}
            fonts={fonts}
            stored={storedFonts}
            disabled={exporter.busy}
            onNotice={showNotice}
          />
        ) : null}

        {subpage !== null ? null : (
          <Fragment>
            {tab === 'start' ? (
              <MainScreen
                items={items}
                order={order}
                preflight={preflight}
                needed={needed}
                stops={stops}
                settings={settings}
                editor={main.editor}
                disabled={exporter.busy}
                onChangeSettings={main.applySettings}
                onOpen={(target) => {
                  if (target === 'outline') setSubpage('outline')
                  else if (target === 'frames') setTab('order')
                  else if (target === 'images') setTab('images')
                  else if (target === 'options') setTab('options')
                  else setTab('fonts')
                }}
              />
            ) : null}

            {tab === 'order' ? <FramesScreen order={order} disabled={exporter.busy} /> : null}

            {tab === 'fonts' ? (
              <FontPanel
                fonts={fonts}
                needed={needed}
                outlined={outlinedFamilies}
                top={
                  <FontStops
                    stops={stops}
                    disabled={exporter.busy}
                    onOutline={(name, on) =>
                      setOutlinedFamilies((previous) => {
                        const next = new Set(previous)
                        if (on) next.add(name)
                        else next.delete(name)
                        return next
                      })
                    }
                    onOpenFamily={setFamily}
                    onRetry={downloads.retry}
                  />
                }
                stored={storedFonts}
                disabled={exporter.busy}
                onOpenFamily={setFamily}
                onOpenStorage={() => setSubpage('storage')}
              />
            ) : null}

            {tab === 'images' ? (
              <ImagesPanel
                settings={settings}
                preflight={preflight}
                disabled={exporter.busy}
                onChange={main.applySettings}
                onGoOptions={() => setTab('options')}
              />
            ) : null}

            {tab === 'options' ? (
              <OptionsPanel
                settings={settings}
                disabled={exporter.busy}
                onChange={main.applySettings}
                onReset={() => main.applySettings(DEFAULT_SETTINGS)}
                version={PLUGIN_VERSION}
              />
            ) : null}

            {tab === 'result' ? (
              <ResultScreen
                report={exporter.report}
                firstPage={shownFirstPage}
                error={exporter.error}
                onOpenPreview={() => setSubpage('extracted')}
              />
            ) : null}
          </Fragment>
        )}

        <VerticalSpace space="small" />
      </div>

      <div class="appFooter">
        <Divider />
        <VerticalSpace space="small" />
        <ExportFooter
          exporter={exporter}
          hold={hold}
          onOpenFonts={() => goTab('fonts')}
          notice={main.notice}
          pageCount={order.visible.length}
          onExport={handleExport}
        />
        <VerticalSpace space="small" />
      </div>
    </div>
  )
}
