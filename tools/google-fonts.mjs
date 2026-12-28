// Rebuilds src/lib/googleFontsData.ts, the list of every free Google font the plugin can download.
//   node tools/google-fonts.mjs
// The names and styles come from Expo's packages, which carry each Google font as plain files.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'

const REGISTRY = 'https://registry.npmjs.org/@expo-google-fonts'
const GALLERY = 'https://raw.githubusercontent.com/expo/google-fonts/main/GALLERY.md'
const OUT = new URL('../src/lib/googleFontsData.ts', import.meta.url)

/** jsDelivr does not serve packages above 150 MB */
const PACKAGE_LIMIT = 145_000_000
const AT_ONCE = 16

async function get(url, as) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url)
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`${response.status} ${url}`)
      return await response[as]()
    } catch (error) {
      if (attempt === 4) throw error
      await setTimeout(1000 * 2 ** attempt)
    }
  }
}

async function listOfStyles() {
  const { dist } = await get(`${REGISTRY}/dev/latest`, 'json')
  const folder = mkdtempSync(join(tmpdir(), 'google-fonts-'))
  writeFileSync(join(folder, 'dev.tgz'), Buffer.from(await get(dist.tarball, 'arrayBuffer')))
  execFileSync('tar', ['xzf', 'dev.tgz'], { cwd: folder })
  return readFileSync(join(folder, 'package/index.js'), 'utf8')
}

const styles = new Map()
for (const [, prefix, weight, italic] of (await listOfStyles()).matchAll(
  /export const (\w+?)_([1-9])00[A-Za-z]+(_Italic)? =/g
)) {
  const found = styles.get(prefix) ?? 0
  // One bit per weight: 100 to 900 upright, then 100 to 900 italic
  styles.set(prefix, found | (1 << (Number(weight) - 1 + (italic === undefined ? 0 : 9))))
}

const slugs = new Map()
for (const [, prefix, slug] of (await get(GALLERY, 'text')).matchAll(
  /!\[(\w+?)_[1-9]00\w*\]\([^)]*\)\]\([^)]*font-packages\/([a-z0-9-]+)/g
)) {
  slugs.set(prefix, slug)
}

// Families Google has renamed or retired are not in the gallery, but older designs still use them
const slugOf = (prefix) =>
  slugs.get(prefix) ??
  prefix
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

const wanted = [...styles.keys()].sort()
const rows = []
const left = { noPackage: [], tooBig: [], empty: [] }
let next = 0
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    while (next < wanted.length) {
      const prefix = wanted[next++]
      const slug = slugOf(prefix)
      const found = await get(`${REGISTRY}/${slug}/latest`, 'json')
      if (found === null) left.noPackage.push(slug)
      // 0.0 releases hold no font files
      else if (found.version.startsWith('0.0.')) left.empty.push(slug)
      else if (found.dist.unpackedSize > PACKAGE_LIMIT) left.tooBig.push(slug)
      else rows.push([prefix, slug, found.version, styles.get(prefix).toString(36)])
    }
  })
)
rows.sort(([a], [b]) => (a < b ? -1 : 1))

const lines = rows.map((row) => row.join(' '))
writeFileSync(
  OUT,
  `// Made by tools/google-fonts.mjs. Do not edit by hand.\n// File name, package, version, and one bit per style (100 to 900, then 100 to 900 italic) in base 36\nexport const GOOGLE_FONTS_DATA = \`\n${lines.join('\n')}\n\`\n`
)
console.log(`${rows.length} fonts`, JSON.stringify(left))
