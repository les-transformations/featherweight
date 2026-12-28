import { describe, expect, it } from 'vitest'

import { createSerialQueue } from '../src/lib/serialQueue'

function defer(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('createSerialQueue', () => {
  it('jobs do not overlap', async () => {
    const queue = createSerialQueue()
    let running = 0
    let maxConcurrent = 0

    const task = async (): Promise<void> => {
      running += 1
      maxConcurrent = Math.max(maxConcurrent, running)
      await defer(5)
      running -= 1
    }

    await Promise.all([queue(task), queue(task), queue(task), queue(task)])
    expect(maxConcurrent).toBe(1)
  })

  it('runs in the given order, and later jobs see earlier results', async () => {
    const queue = createSerialQueue()
    const log: string[] = []

    let store: string[] = []
    const save = (name: string, delay: number) =>
      queue(async () => {
        const current = store
        await defer(delay)
        store = [...current, name]
        log.push(name)
      })

    await Promise.all([save('R', 12), save('S', 8), save('B', 4), save('EB', 1)])

    expect(log).toEqual(['R', 'S', 'B', 'EB'])
    expect(store).toEqual(['R', 'S', 'B', 'EB'])
  })

  it('later jobs run even when one fails', async () => {
    const queue = createSerialQueue()
    const done: string[] = []

    const failing = queue(async () => {
      throw new Error('boom')
    })
    const following = queue(async () => {
      done.push('ok')
    })

    await expect(failing).rejects.toThrow('boom')
    await following
    expect(done).toEqual(['ok'])
  })

  it('each caller gets its own result', async () => {
    const queue = createSerialQueue()
    const results = await Promise.all([
      queue(async () => 1),
      queue(async () => 2),
      queue(async () => 3)
    ])
    expect(results).toEqual([1, 2, 3])
  })
})
