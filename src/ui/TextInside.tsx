import { JSX } from 'preact'
import { useState } from 'preact/hooks'

import { t } from '../lib/i18n'
import { Button } from './parts'

/** The real text of the last PDF, to read through and copy */
export function TextInside({ lines }: { lines: string[] }): JSX.Element {
  const [copied, setCopied] = useState(false)

  function copyAll(): void {
    const area = document.createElement('textarea')
    area.value = lines.join('\n')
    area.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0'
    document.body.appendChild(area)
    area.select()
    try {
      document.execCommand('copy')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } finally {
      document.body.removeChild(area)
    }
  }

  return (
    <>
      <div class="inside-head">
        <p class="note grow">{t('inside.help')}</p>
        <Button onClick={copyAll}>{t(copied ? 'inside.copied' : 'inside.copy')}</Button>
      </div>
      <div class="inside-text">
        {lines.map((line, index) => (
          <p key={index}>{line}</p>
        ))}
      </div>
    </>
  )
}
