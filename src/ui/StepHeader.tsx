import { IconCheck16 } from '@create-figma-plugin/ui'
import { Fragment, JSX } from 'preact'

import { t } from '../lib/i18n'

export const STEPS = ['pages', 'settings', 'export'] as const
export type Step = (typeof STEPS)[number]

type Props = {
  current: Step
  /** The PDF is saved, so the last step is behind the user as well */
  finished: boolean
  canOpen: (step: Step) => boolean
  onOpen: (step: Step) => void
}

export function StepHeader({ current, finished, canOpen, onOpen }: Props): JSX.Element {
  const at = finished ? STEPS.length : STEPS.indexOf(current)
  return (
    <nav class="steps">
      {STEPS.map((step, index) => {
        const state = index < at ? 'past' : index === at ? 'now' : 'next'
        return (
          <Fragment key={step}>
            {index === 0 ? null : <span class={`steps-line${index <= at ? ' steps-past' : ''}`} />}
            <button
              type="button"
              class={`steps-step steps-${state}`}
              aria-current={step === current ? 'step' : undefined}
              disabled={step === current || !canOpen(step)}
              onClick={() => onOpen(step)}
            >
              <span class="steps-badge">
                {state === 'past' ? <IconCheck16 /> : <span>{index + 1}</span>}
              </span>
              {t(`step.${step}`)}
            </button>
          </Fragment>
        )
      })}
    </nav>
  )
}
