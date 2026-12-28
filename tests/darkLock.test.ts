import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8')

function darkLockBlock(): string {
  const start = css.lastIndexOf(':root {', css.indexOf('color-scheme: dark'))
  const end = css.indexOf('}', start)
  return css.slice(start, end)
}

describe('dark theme lock', () => {
  it('covers every --figma-color-* the CSS uses', () => {
    const declared = new Set(
      [...darkLockBlock().matchAll(/(--figma-color-[a-z0-9-]+)\s*:/g)].map((m) => m[1])
    )
    const used = new Set([...css.matchAll(/var\((--figma-color-[a-z0-9-]+)/g)].map((m) => m[1]))
    const missing = [...used].filter((token) => !declared.has(token))
    expect(
      missing,
      `\ub2e4\ud06c \uace0\uc815\uc5d0\uc11c \ube60\uc9c4 \ud1a0\ud070: ${missing.join(', ')}`
    ).toEqual([])
  })

  it('every override is !important', () => {
    const lines = darkLockBlock()
      .split('\n')
      .filter((line) => line.includes('--figma-color-'))
    const weak = lines.filter((line) => !line.includes('!important'))
    expect(weak, `!important \uac00 \uc5c6\ub294 \uc904: ${weak.join(' / ')}`).toEqual([])
  })

  it('the preview overrides the same tokens, so captures match the real thing', () => {
    const preview = readFileSync(new URL('../tools/ui-preview.mjs', import.meta.url), 'utf8')
    const open = preview.indexOf('`', preview.indexOf('const FIGMA_VARS_DARK'))
    const block = preview.slice(open + 1, preview.indexOf('`', open + 1))
    const inPreview = new Set(
      [...block.matchAll(/(--figma-color-[a-z0-9-]+)\s*:/g)].map((m) => m[1])
    )
    const declared = [...darkLockBlock().matchAll(/(--figma-color-[a-z0-9-]+)\s*:/g)].map(
      (m) => m[1]
    )
    const missing = declared.filter((token) => !inPreview.has(token))
    expect(
      missing,
      `\ubbf8\ub9ac\ubcf4\uae30\uc5d0\uc11c \ube60\uc9c4 \ud1a0\ud070: ${missing.join(', ')}`
    ).toEqual([])
  })
})
