import {
  Button,
  Checkbox,
  IconWarning16,
  Muted,
  Text,
  VerticalSpace
} from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { FontStop } from '../lib/fontStops'
import { MessageKey, t } from '../lib/i18n'

const WHY: Record<FontStop['why'], MessageKey> = {
  missing: 'stops.missing',
  style: 'stops.style',
  unusable: 'stops.unusable',
  failed: 'stops.failed'
}

type Props = {
  stops: readonly FontStop[]
  disabled: boolean
  onOutline: (family: string, outlined: boolean) => void
  onOpenFamily: (family: string) => void
  onRetry: () => void
}

/** The fonts that keep the export from starting, each with its two ways out */
export function FontStops({
  stops,
  disabled,
  onOutline,
  onOpenFamily,
  onRetry
}: Props): JSX.Element | null {
  if (stops.length === 0) return null
  const open = stops.filter((stop) => !stop.outlined).length

  return (
    <Fragment>
      {open === 0 ? null : (
        <div class="fontBanner">
          <div class="fontBannerIcon">
            <IconWarning16 />
          </div>
          <div class="fontBannerBody">
            <div class="fontBannerHead">
              <Text>{t('stops.head', { count: open })}</Text>
            </div>
            <div class="fontBannerDetail">{t('stops.detail')}</div>
          </div>
        </div>
      )}

      {stops.map((stop) => (
        <div key={stop.family} class={`styleCard${stop.outlined ? '' : ' styleCardWarn'}`}>
          <div class="styleHead">
            <span class="styleName">
              <Text>{stop.family}</Text>
            </span>
            <span class={`styleStatus${stop.outlined ? '' : ' styleStatusWarn'}`}>
              <Text>{stop.outlined ? t('stops.outlined') : t('stops.off')}</Text>
            </span>
          </div>
          <div class="styleLine">
            <Text>
              <Muted>{stop.fonts.map((font) => font.style).join(', ')}</Muted>
            </Text>
          </div>
          <div class="styleLine">
            <Text>
              <Muted>{t(WHY[stop.why])}</Muted>
            </Text>
          </div>
          <VerticalSpace space="small" />
          <Checkbox
            disabled={disabled}
            value={stop.outlined}
            onValueChange={(value: boolean) => onOutline(stop.family, value)}
          >
            <Text>{t('stops.outline')}</Text>
          </Checkbox>
          {stop.outlined ? null : (
            <div class="styleActions">
              {stop.why === 'failed' ? (
                <Button disabled={disabled} onClick={onRetry}>
                  {t('app.retry')}
                </Button>
              ) : (
                <Button disabled={disabled} onClick={() => onOpenFamily(stop.family)}>
                  {t('stops.addFile')}
                </Button>
              )}
            </div>
          )}
        </div>
      ))}
    </Fragment>
  )
}
