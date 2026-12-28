import { t } from './i18n'

export type TimeoutError = Error & { timedOut: true }

export function isTimeoutError(error: unknown): error is TimeoutError {
  return error instanceof Error && (error as TimeoutError).timedOut === true
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error(
        t('timeout.notFinished', { label, seconds: Math.round(ms / 1000) })
      ) as TimeoutError
      error.timedOut = true
      reject(error)
    }, ms)

    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}
