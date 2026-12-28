import { IconChevronDown16, IconChevronRight16, Text } from '@create-figma-plugin/ui'
import { ComponentChildren, JSX } from 'preact'
import { useState } from 'preact/hooks'

export function Fold({
  title,
  summary,
  defaultOpen = false,
  children
}: {
  title: string
  summary: ComponentChildren
  defaultOpen?: boolean
  children: ComponentChildren
}): JSX.Element {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div class="fold">
      <button type="button" aria-expanded={open} class="foldHead" onClick={() => setOpen(!open)}>
        <span class="foldCaret">{open ? <IconChevronDown16 /> : <IconChevronRight16 />}</span>
        <span class="foldTitle">
          <Text>{title}</Text>
        </span>
        <span class="foldSummary">{summary}</span>
      </button>
      {open ? <div class="foldBody">{children}</div> : null}
    </div>
  )
}
