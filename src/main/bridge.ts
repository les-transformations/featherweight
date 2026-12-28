import { t } from '../lib/i18n'

const DEFAULT_TIMEOUT_MS = 30_000

type Pending = {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  restart: () => ReturnType<typeof setTimeout>
}

const pending = new Map<string, Pending>()
let counter = 0

export function nextRequestId(prefix: string): string {
  counter += 1
  return `${prefix}-${counter}`
}

export function awaitResponse<T>(reqId: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const restart = (): ReturnType<typeof setTimeout> =>
      setTimeout(() => {
        pending.delete(reqId)
        reject(new Error(t('bridge.timeout', { seconds: Math.round(timeoutMs / 1000), reqId })))
      }, timeoutMs)

    pending.set(reqId, {
      resolve: resolve as (value: unknown) => void,
      reject,
      timer: restart(),
      restart
    })
  })
}

/** The other side is still at work, so the wait starts over */
export function keepWaiting(reqId: string): void {
  const found = pending.get(reqId)
  if (found === undefined) return
  clearTimeout(found.timer)
  found.timer = found.restart()
}

export function settleResponse(reqId: string, value: unknown): void {
  const found = pending.get(reqId)
  if (found === undefined) return
  clearTimeout(found.timer)
  pending.delete(reqId)
  found.resolve(value)
}

export function rejectAllPending(reason: string): void {
  for (const [reqId, found] of pending) {
    clearTimeout(found.timer)
    found.reject(new Error(`${reason} (${reqId})`))
  }
  pending.clear()
}
