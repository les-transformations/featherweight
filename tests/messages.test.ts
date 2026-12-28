import { readFileSync } from 'node:fs'
import { globSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function read(patterns: string[]): string {
  return patterns
    .flatMap((pattern) => globSync(pattern))
    .map((path) => readFileSync(path, 'utf8'))
    .join('\n')
}

function names(source: string, verb: 'emit' | 'on'): Set<string> {
  const found = new Set<string>()
  const pattern = new RegExp(`\\b${verb}<[A-Za-z]+>\\(\\s*'([^']+)'`, 'g')
  for (const match of source.matchAll(pattern)) found.add(match[1])
  return found
}

const ui = read(['src/ui/**/*.ts', 'src/ui/**/*.tsx'])
const main = read(['src/main.ts', 'src/main/**/*.ts'])

describe('message wiring', () => {
  it('main receives what the UI sends', () => {
    const unhandled = [...names(ui, 'emit')].filter((name) => !names(main, 'on').has(name))
    expect(unhandled, `\uba54\uc778\uc5d0 on \uc774 \uc5c6\ub2e4: ${unhandled.join(', ')}`).toEqual(
      []
    )
  })

  it('the UI receives what main sends', () => {
    const selfHandled = new Set(['toast'])
    const unhandled = [...names(main, 'emit')].filter(
      (name) => !names(ui, 'on').has(name) && !selfHandled.has(name)
    )
    expect(unhandled, `UI \uc5d0 on \uc774 \uc5c6\ub2e4: ${unhandled.join(', ')}`).toEqual([])
  })

  it('both sides send something, or this test would mean nothing', () => {
    expect(names(ui, 'emit').size).toBeGreaterThan(5)
    expect(names(main, 'on').size).toBeGreaterThan(5)
  })
})
