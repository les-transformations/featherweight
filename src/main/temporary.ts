import { TMP_MARK_KEY, TMP_NODE_NAME } from '../lib/types'

export function markTemporary(node: SceneNode): void {
  node.name = TMP_NODE_NAME
  node.setPluginData(TMP_MARK_KEY, '1')
}

export function isTemporary(node: BaseNode): boolean {
  return node.getPluginData(TMP_MARK_KEY) !== ''
}
