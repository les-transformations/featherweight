import { Button, Muted, Text } from '@create-figma-plugin/ui'
import { JSX } from 'preact'
import { useState } from 'preact/hooks'

import { t } from '../lib/i18n'

type Props = {
  lines: string[]
}

export function PreviewPanel({ lines }: Props): JSX.Element {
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

  if (lines.length === 0) {
    return (
      <div class="previewHead">
        <Text>
          <Muted>{t('preview.empty')}</Muted>
        </Text>
      </div>
    )
  }

  return (
    <div>
      <div class="previewHead">
        <div class="previewCount">
          <Text>
            <Muted>{t('preview.help', { lines: lines.length })}</Muted>
          </Text>
        </div>
        <Button onClick={copyAll} secondary>
          {t(copied ? 'result.copied' : 'result.copy')}
        </Button>
      </div>
      <div class="previewBody">
        {lines.map((line, index) => (
          <div key={index} class="previewLine">
            <Text>{line}</Text>
          </div>
        ))}
      </div>
    </div>
  )
}
