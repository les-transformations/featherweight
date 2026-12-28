import { useCallback, useEffect, useState } from 'preact/hooks'

import { catalogEntry } from '../lib/fontCatalog'
import { fontKey } from '../lib/fontInventory'
import { FontUsage } from '../lib/types'
import { forgetFontFailures, loadFontBytes } from './fontSource'

const AT_ONCE = 6

export type FontDownloads = {
  /** Still on their way */
  waiting: number
  total: number
  failed: ReadonlySet<string>
  retry: () => void
}

/** Fetches the free fonts of the selected pages right away, so that they are ready when the export starts */
export function useFontDownloads(needed: readonly FontUsage[], enabled: boolean): FontDownloads {
  const wanted = enabled ? needed.filter((font) => catalogEntry(font) !== undefined) : []
  const keys = wanted.map(fontKey)
  const [state, setState] = useState<ReadonlyMap<string, 'ready' | 'failed'>>(new Map())
  const [round, setRound] = useState(0)

  useEffect(() => {
    let current = true
    const queue = wanted.filter((font) => state.get(fontKey(font)) !== 'ready')
    const work = async (): Promise<void> => {
      for (let font = queue.shift(); font !== undefined && current; font = queue.shift()) {
        const key = fontKey(font)
        const bytes = await loadFontBytes({ family: font.family, style: font.style })
        setState((previous) => new Map(previous).set(key, bytes === undefined ? 'failed' : 'ready'))
      }
    }
    for (let i = 0; i < AT_ONCE; i += 1) void work()
    return () => {
      current = false
    }
  }, [keys.join('\n'), round])

  const retry = useCallback(() => {
    forgetFontFailures()
    setState((previous) => new Map([...previous].filter(([, value]) => value === 'ready')))
    setRound((value) => value + 1)
  }, [])

  return {
    waiting: keys.filter((key) => !state.has(key)).length,
    total: keys.length,
    failed: new Set(keys.filter((key) => state.get(key) === 'failed')),
    retry
  }
}
