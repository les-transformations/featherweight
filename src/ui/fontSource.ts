import { emit } from '@create-figma-plugin/utilities'

import { catalogEntry } from '../lib/fontCatalog'
import { embeddingForbidden } from '../lib/fontFile'
import { fallbackCouldHave, fallbackFontsFor } from '../lib/glyphFallback'
import { isIgnorable } from '../lib/ignorable'
import { unpackFont } from './fontPack'
import { matchFont } from '../lib/fontMatch'
import { FontBytesHandler, FontRef, Reason, StoredFont } from '../lib/types'
import { awaitResponse, nextRequestId } from './bridge'
import { createProbe, factsOf, FontProbe } from './fontkitAdapter'

const FETCH_TIMEOUT_MS = 60_000
const FAILURE_TTL_MS = 60_000

const bytesCache = new Map<string, Uint8Array>()
const probeCache = new Map<string, FontProbe>()
const failed = new Map<string, string>()
const failedAt = new Map<string, number>()
const downloaded = new Set<string>()
const inflight = new Map<string, Promise<Uint8Array | undefined>>()
let generation = 0

function keyOf(ref: FontRef): string {
  return `${ref.family} ${ref.style}`
}

async function fetchFromCatalog(ref: FontRef): Promise<Uint8Array | undefined> {
  const entry = catalogEntry(ref)
  if (entry === undefined) return undefined

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(entry.url, { signal: controller.signal })
    if (!response.ok) {
      failed.set(keyOf(ref), `HTTP ${response.status}`)
      return undefined
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    downloaded.add(keyOf(ref))
    return bytes
  } catch (error) {
    failed.set(keyOf(ref), error instanceof Error ? error.message : String(error))
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

export function loadStoredFontBytes(ref: FontRef): Promise<Uint8Array | undefined> {
  return fetchFromStorage(ref)
}

async function fetchFromStorage(ref: FontRef): Promise<Uint8Array | undefined> {
  const reqId = nextRequestId('font')
  const promise = awaitResponse<{ bytes: Uint8Array | null }>(reqId)
  emit<FontBytesHandler>('font:bytes', { reqId, ref })
  const response = await promise
  if (response === undefined || response.bytes === null) return undefined
  return unpackFont(response.bytes)
}

export function loadFontBytes(ref: FontRef): Promise<Uint8Array | undefined> {
  const key = keyOf(ref)
  const cached = bytesCache.get(key)
  if (cached !== undefined) return Promise.resolve(cached)

  const pending = inflight.get(key)
  if (pending !== undefined) return pending

  const lastFailure = failedAt.get(key)
  if (lastFailure !== undefined && Date.now() - lastFailure < FAILURE_TTL_MS) {
    return Promise.resolve(undefined)
  }

  const started = generation
  const promise = (async (): Promise<Uint8Array | undefined> => {
    try {
      const bytes = (await fetchFromCatalog(ref)) ?? (await fetchFromStorage(ref))
      if (bytes === undefined) {
        failedAt.set(key, Date.now())
        return undefined
      }
      if (started === generation) bytesCache.set(key, bytes)
      return bytes
    } catch (error) {
      failed.set(key, error instanceof Error ? error.message : String(error))
      failedAt.set(key, Date.now())
      return undefined
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, promise)
  return promise
}

export async function probeFont(ref: FontRef): Promise<FontProbe | undefined> {
  const key = keyOf(ref)
  const cached = probeCache.get(key)
  if (cached !== undefined) return cached

  const bytes = await loadFontBytes(ref)
  if (bytes === undefined) return undefined

  try {
    const probe = createProbe(bytes)
    probeCache.set(key, probe)
    return probe
  } catch (error) {
    failed.set(key, error instanceof Error ? error.message : String(error))
    return undefined
  }
}

export function missingCodePoints(probe: FontProbe, codePoints: readonly number[]): number[] {
  return codePoints.filter((point) => !isIgnorable(point) && !probe.hasGlyphForCodePoint(point))
}

export async function checkCoverage(
  ref: FontRef,
  codePoints: readonly number[],
  available: readonly StoredFont[],
  options: { glyphFallback: boolean } = { glyphFallback: true }
): Promise<{ ok: true } | { ok: false; reason: Reason }> {
  const inCatalog = catalogEntry(ref) !== undefined
  if (!inCatalog && !matchFont(ref, available).ok) {
    return {
      ok: false,
      reason: { code: 'font.needUpload', params: { family: ref.family, style: ref.style } }
    }
  }

  const probe = await probeFont(ref)
  if (probe === undefined) {
    const why = failed.get(keyOf(ref))
    return {
      ok: false,
      reason: {
        code: 'font.loadFailed',
        params: { family: ref.family, style: ref.style, why: why ?? '' }
      }
    }
  }

  const forbidden = embeddingForbidden(factsOf(probe))
  if (forbidden !== null) return { ok: false, reason: forbidden }

  const missing = missingCodePoints(probe, codePoints)
  if (missing.length === 0) return { ok: true }

  if (options.glyphFallback && fallbackCouldHave(missing)) {
    for (const candidate of fallbackFontsFor(ref.style)) {
      const fallback = await probeFont(candidate)
      if (fallback === undefined) continue
      if (embeddingForbidden(factsOf(fallback)) !== null) continue
      if (missingCodePoints(fallback, missing).length === 0) return { ok: true }
    }
  }

  const sample = missing
    .slice(0, 6)
    .map((point) => String.fromCodePoint(point))
    .join('')
  return {
    ok: false,
    reason: { code: 'font.missingGlyphs', params: { count: missing.length, sample } }
  }
}

/** Forgets every added font file. Downloaded fonts can't have changed */
export function resetFontCache(): void {
  generation += 1
  for (const cache of [bytesCache, probeCache]) {
    for (const key of [...cache.keys()]) if (!downloaded.has(key)) cache.delete(key)
  }
  failed.clear()
  failedAt.clear()
  inflight.clear()
}

/** Lets the next request try a failed download again right away */
export function forgetFontFailures(): void {
  failed.clear()
  failedAt.clear()
}
