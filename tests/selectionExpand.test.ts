import { describe, expect, it } from 'vitest'

import { expandContainers } from '../src/main/selection'
import { TMP_MARK_KEY, TMP_NODE_NAME } from '../src/lib/types'

type Fake = {
  id: string
  name: string
  type: string
  children?: Fake[]
  getPluginData: (key: string) => string
}
const node = (id: string, type: string, children?: Fake[], name = id, temporary = false): Fake => ({
  id,
  name,
  type,
  getPluginData: (key) => (temporary && key === TMP_MARK_KEY ? '1' : ''),
  ...(children === undefined ? {} : { children })
})
const expand = (nodes: Fake[]): string[] =>
  expandContainers(nodes as unknown as SceneNode[]).map((n) => n.id)

describe('expandContainers', () => {
  it('frames inside a selected section become pages', () => {
    const section = node('s', 'SECTION', [
      node('a', 'FRAME'),
      node('b', 'FRAME'),
      node('r', 'RECTANGLE')
    ])
    expect(expand([section])).toEqual(['a', 'b'])
  })

  it('a section without pages is one page itself', () => {
    const section = node('s', 'SECTION', [node('r', 'RECTANGLE')])
    expect(expand([section])).toEqual(['s'])
  })

  it('goes into nested sections', () => {
    const inner = node('inner', 'SECTION', [node('c', 'FRAME')])
    const outer = node('outer', 'SECTION', [node('a', 'FRAME'), inner])
    expect(expand([outer])).toEqual(['a', 'c'])
  })

  it('counts once when a section and its frame are both selected', () => {
    const a = node('a', 'FRAME')
    const section = node('s', 'SECTION', [a, node('b', 'FRAME')])
    expect(expand([section, a])).toEqual(['a', 'b'])
  })

  it('a Slides row becomes its slides', () => {
    const row = node('row', 'SLIDE_ROW', [node('s1', 'SLIDE'), node('s2', 'SLIDE')])
    expect(expand([row])).toEqual(['s1', 's2'])
  })

  it('leaves out temporary clones and what cannot be exported', () => {
    expect(
      expand([node('tmp', 'FRAME', undefined, TMP_NODE_NAME, true), node('t', 'TEXT')])
    ).toEqual([])
    expect(expand([node('u', 'FRAME', undefined, TMP_NODE_NAME)])).toEqual(['u'])
  })
})
