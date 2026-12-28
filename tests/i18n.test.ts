import { describe, expect, it } from 'vitest'

import { formatNumber, MESSAGE_KEYS, t } from '../src/lib/i18n'

describe('t', () => {
  it('fills in the {name} placeholders', () => {
    expect(t('report.skipped', { name: 'Cover', reason: 'x' })).toContain('Cover')
  })

  it('handles singular and plural', () => {
    expect(t('app.pageCount', { count: 1 })).toBe('1 page')
    expect(t('app.pageCount', { count: 4 })).toBe('4 pages')
    expect(t('app.export', { count: 3 })).toBe('Export PDF (3 pages)')
  })

  it('keeps the placeholder of a missing value instead of leaving a blank', () => {
    expect(t('image.warn', { hash: 'h' })).toBe('Image h: {detail}')
  })

  it('font.loadFailed: the reason in brackets, or nothing without one', () => {
    expect(t('font.loadFailed', { family: 'A', style: 'Bold', why: '' })).toBe(
      'Could not load the font file for A Bold.'
    )
    expect(t('font.loadFailed', { family: 'A', style: 'Bold', why: 'HTTP 404' })).toBe(
      'Could not load the font file for A Bold. (HTTP 404)'
    )
  })
})

describe('progress.pageImages', () => {
  it('shows which image it is on when there are several', () => {
    expect(t('progress.pageImages', { page: 3, pages: 11, current: 2, total: 5 })).toContain('2/5')
  })

  it('leaves out "1/1" for a single image', () => {
    expect(t('progress.pageImages', { page: 3, pages: 11, current: 1, total: 1 })).toBe(
      'Page 3/11 · optimizing image'
    )
  })
})

describe('formatNumber', () => {
  it('uses English separators whatever the system language', () => {
    expect(formatNumber(18901)).toBe('18,901')
  })
})

describe('messages', () => {
  const PARAMS = {
    max: 1920,
    min: 640,
    scale: 1.5,
    count: 2,
    quality: 74,
    png: 'yes',
    list: '1.1×1280·74% 4,900,000✓',
    error: 'NotAllowedError',
    missing: 1,
    total: 3,
    done: 1,
    kinds: 2,
    pages: 2,
    page: 1,
    seconds: '1.0',
    size: '1MB',
    used: '1MB',
    limit: '5MB',
    need: '2MB',
    free: '1MB',
    status: 'no file',
    font: 'Helvetica Neue Bold',
    before: '2MB',
    after: '1MB',
    actual: '6MB',
    build: '3.19',
    faces: 'Helvetica Regular, Helvetica Bold',
    version: '4.001',
    percent: 5.2,
    width: 100,
    height: 50,
    images: 1,
    texts: 2,
    multiplier: 1.5,
    maxEdge: 2048,
    original: 3000,
    file: 'a.ttf',
    chars: '10',
    name: 'Cover',
    reason: 'x',
    family: 'F',
    style: 'S',
    styles: 'S1, S2',
    label: 'L',
    reqId: 'r1',
    hash: 'h',
    detail: 'detail',
    target: '5.0MB',
    lines: 42,
    fileStyle: '400',
    first: 'Nexa Heavy',
    minEdge: 640,
    frame: 1920,
    rest: 2,
    times: 2.1,
    slotStyle: 'Bold',
    floor: '7.2MB',
    sample: 'x',
    type: 'SLICE',
    why: 'w',
    message: 'm',
    names: 'Nexa Heavy',
    current: 2,
    shrink: 1,
    fhd: 'same as FHD',
    found: 1,
    more: 1,
    auto: 2,
    wanted: 2880,
    effective: 1920,
    unit: 'frame',
    units: 'frames',
    Unit: 'Frame'
  }

  it('every message has text, all placeholders filled, in English', () => {
    for (const key of MESSAGE_KEYS) {
      const message = t(key, PARAMS)
      expect(message.length, key).toBeGreaterThan(0)
      expect(message, `${key} has an unfilled placeholder`).not.toMatch(/\{\w+\}/)
      expect(message, key).not.toMatch(/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/)
    }
  })
})
