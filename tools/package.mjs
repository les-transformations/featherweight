import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { zipDirectory } from './zip.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DIST = join(ROOT, 'dist')

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

const manifestPath = join(ROOT, 'manifest.json')
if (!(await exists(manifestPath)) || !(await exists(join(ROOT, 'build')))) {
  console.error('No build found. Run `npm run build` first.')
  process.exit(1)
}

const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
const stem = 'featherweight-suraasa'
const stage = join(DIST, stem)

await rm(stage, { recursive: true, force: true })
await mkdir(stage, { recursive: true })
await cp(manifestPath, join(stage, 'manifest.json'))
await cp(join(ROOT, 'LICENSE'), join(stage, 'LICENSE'))
await mkdir(join(stage, 'build'), { recursive: true })
await Promise.all(
  ['main.js', 'ui.js'].map((file) => cp(join(ROOT, 'build', file), join(stage, 'build', file)))
)

await writeFile(
  join(stage, 'INSTALL.md'),
  `# Featherweight (Suraasa)

Exports Figma frames and slides as small PDFs with real fonts.
Version ${pkg.version}, based on Featherweight ${pkg.version.split('-')[0]}.

## Add it to Figma

You need the Figma desktop app.

1. Move this folder somewhere permanent, such as Documents. Figma remembers where it is, so the plugin
   stops working if the folder moves.
2. Open any design file in the Figma desktop app.
3. In the menu, choose Plugins > Development > Import plugin from manifest…
4. Pick \`manifest.json\` in this folder.

The plugin is now under Plugins > Development > Featherweight (Suraasa).

## Update it

Replace this folder with the new one, in the same place. You don't need to import it again.

## Before you share a PDF

Look through every page and click every link. Text is redrawn with real fonts and can differ slightly
from Figma.

Guide and latest download: https://github.com/les-transformations/featherweight

## Credits

Featherweight was created by Wonseok Jang (coffeequickly) and is MIT licensed. See LICENSE.
Original project: https://github.com/coffeequickly/featherweight
`,
  'utf8'
)

await mkdir(DIST, { recursive: true })
const zipPath = join(DIST, `${stem}.zip`)
await rm(zipPath, { force: true })
await zipDirectory(stage, zipPath, stem)

const size = (await stat(zipPath)).size
console.log(`${zipPath}  ${size.toLocaleString()} bytes`)
console.log('Unzip it and import manifest.json in Figma')
