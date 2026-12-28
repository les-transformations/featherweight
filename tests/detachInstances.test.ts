import { describe, expect, it } from 'vitest'

import { detachInstances } from '../src/main/text'

type Fake = {
  type: string
  removed: boolean
  parent: Fake | null
  children: Fake[]
  findAll: (fn: (n: Fake) => boolean) => Fake[]
  detachInstance: () => Fake
}

function make(type: string, children: Fake[] = []): Fake {
  const node: Fake = {
    type,
    removed: false,
    parent: null,
    children,
    findAll(fn) {
      const out: Fake[] = []
      const walk = (n: Fake): void => {
        for (const child of n.children) {
          if (fn(child)) out.push(child)
          walk(child)
        }
      }
      walk(node)
      return out
    },
    detachInstance() {
      let up = node.parent
      while (up !== null) {
        if (up.type === 'INSTANCE') throw new Error('nested instance')
        up = up.parent
      }
      node.type = 'FRAME'
      return node
    }
  }
  for (const child of children) child.parent = node
  return node
}

describe('detachInstances', () => {
  it('turns every inner instance into a frame, nested ones on the next round', () => {
    const inner = make('INSTANCE', [make('TEXT')])
    const outer = make('INSTANCE', [inner])
    const root = make('FRAME', [outer, make('INSTANCE')])
    detachInstances(root as unknown as SceneNode)
    expect(root.findAll((n) => n.type === 'INSTANCE')).toEqual([])
    expect(inner.type).toBe('FRAME')
  })

  it('returns the detached frame when the root is an instance', () => {
    const root = make('INSTANCE', [make('TEXT')])
    const result = detachInstances(root as unknown as SceneNode) as unknown as Fake
    expect(result.type).toBe('FRAME')
  })

  it('unchanged without instances', () => {
    const root = make('FRAME', [make('TEXT')])
    expect(detachInstances(root as unknown as SceneNode)).toBe(root as unknown as SceneNode)
  })
})
