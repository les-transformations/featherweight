import { describe, expect, it } from 'vitest'

import { trueTypeOutline } from '../src/lib/trueTypeOutline'

const line = (command: string, ...args: number[]) => ({ command, args })

describe('trueTypeOutline', () => {
  it('writes the points as steps from the one before, in the shortest form', () => {
    const bytes = trueTypeOutline({
      commands: [
        line('moveTo', 10, 0),
        line('lineTo', 310, 0),
        line('quadraticCurveTo', 310, 100, 10, 100),
        line('lineTo', 10, 0),
        line('closePath')
      ]
    })
    const view = new DataView((bytes ?? new Uint8Array()).buffer)
    const header = [0, 2, 4, 6, 8, 10, 12].map((at) => view.getInt16(at))
    // One contour, its box, its last point and no hints
    expect(header).toEqual([1, 10, 0, 310, 100, 3, 0])
    const flags = [...(bytes ?? [])].slice(14, 18)
    // Only the control point of the curve is not on the line
    expect(flags.map((flag) => flag & 1)).toEqual([1, 1, 0, 1])
    // x: +10, +300, 0, -300. y: 0, 0, +100, 0
    expect([...(bytes ?? [])].slice(18, 24)).toEqual([10, 0x01, 0x2c, 0xfe, 0xd4, 100])
    expect(bytes?.length).toBe(24)
  })

  it('is empty for a space, and refuses the curves of other fonts', () => {
    expect(trueTypeOutline({ commands: [] })).toEqual(new Uint8Array())
    const cubic = [line('moveTo', 0, 0), line('bezierCurveTo', 1, 1, 2, 2, 3, 3)]
    expect(trueTypeOutline({ commands: cubic })).toBeNull()
  })
})
