import { Text } from '@create-figma-plugin/ui'
import { ComponentChildren, JSX } from 'preact'

export function Section({
  title,
  aside,
  children
}: {
  title: string
  aside?: ComponentChildren
  children: ComponentChildren
}): JSX.Element {
  return (
    <div class="section">
      <div class="sectionTitle rowBetween">
        <Text>{title}</Text>
        {aside === undefined ? null : <Text>{aside}</Text>}
      </div>
      {children}
    </div>
  )
}
