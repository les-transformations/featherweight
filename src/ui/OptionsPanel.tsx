import { Button, Checkbox, Muted, Text, VerticalSpace } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { t } from '../lib/i18n'
import { Settings } from '../lib/types'
import { Says } from './panelParts'
import { Section } from './Section'

type Props = {
  settings: Settings
  disabled: boolean
  onChange: (next: Settings) => void
  onReset: () => void
  version: string
}

export function OptionsPanel({
  settings,
  disabled,
  onChange,
  onReset,
  version
}: Props): JSX.Element {
  const outlineAll = !settings.embedText

  return (
    <Fragment>
      <Section title={t('settings.sectionText')}>
        <Checkbox
          disabled={disabled || outlineAll}
          onValueChange={(value: boolean) => onChange({ ...settings, keepLinks: value })}
          value={settings.keepLinks}
        >
          <Text>{t('settings.keepLinks')}</Text>
        </Checkbox>
        <Says text={t('settings.keepLinksSays')} />
        <VerticalSpace space="small" />
        <Checkbox
          disabled={disabled || outlineAll}
          onValueChange={(value: boolean) => onChange({ ...settings, glyphFallback: value })}
          value={settings.glyphFallback}
        >
          <Text>{t('settings.glyphFallback')}</Text>
        </Checkbox>
        <Says text={t('settings.glyphFallbackSays')} />
      </Section>

      <Section title={t('settings.sectionImages')}>
        <Checkbox
          disabled={disabled}
          onValueChange={(value: boolean) => onChange({ ...settings, cropToVisible: value })}
          value={settings.cropToVisible}
        >
          <Text>{t('settings.cropToVisible')}</Text>
        </Checkbox>
        <Says text={t('settings.cropToVisibleSays')} />
      </Section>

      <Section title={t('settings.sectionCareful')}>
        <div class={`dangerBox${outlineAll ? ' dangerBoxOn' : ''}`}>
          <Checkbox
            disabled={disabled}
            onValueChange={(value: boolean) => onChange({ ...settings, embedText: !value })}
            value={outlineAll}
          >
            <Text>{t('settings.outlineAll')}</Text>
          </Checkbox>
          <Says text={t('settings.outlineAllSays')} />
          {outlineAll ? (
            <div class="dangerEffect">
              <Text>{t('settings.outlineAllEffect')}</Text>
            </div>
          ) : null}
        </div>
      </Section>

      <div class="optionsTail">
        <Button disabled={disabled} onClick={onReset} secondary>
          {t('settings.reset')}
        </Button>
        <div class="optionsVersion">
          <Text>
            <Muted>Featherweight v{version}</Muted>
          </Text>
        </div>
      </div>
    </Fragment>
  )
}
