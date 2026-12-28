import { Muted, Text } from '@create-figma-plugin/ui'
import { JSX } from 'preact'

export function Says({ text }: { text: string }): JSX.Element {
  return (
    <div class="sectionSays">
      <Text>
        <Muted>{text}</Muted>
      </Text>
    </div>
  )
}
