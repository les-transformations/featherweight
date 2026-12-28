// 배포용 zip 을 만든다. 받는 쪽에 Node·npm·레포가 없어도 된다.
//
//   npm run package
//
// 안에 든 것
//   manifest.json      Figma 가 import 하는 파일
//   build/main.js      플러그인 본체
//   build/ui.js        플러그인 iframe
//   INSTALL.md         설치 방법
//
// 폰트는 넣지 않는다. 공개 폰트는 플러그인이 내보낼 때 CDN 에서 받고,
// 그 외 서체만 사용자가 UI 에서 넣는다. (src/lib/fontCatalog.ts)
//
// 압축은 tools/zip.mjs 로 직접 한다 — 윈도우에는 `zip` 명령이 없다.
// 만들어진 zip 은 어느 OS 에서도 풀어서 그대로 import 하면 된다.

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
  console.error('빌드 결과가 없다. `npm run build` 를 먼저 돌려라.')
  process.exit(1)
}

const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
const stem = 'featherweight-suraasa'
const stage = join(DIST, stem)

await rm(stage, { recursive: true, force: true })
await mkdir(stage, { recursive: true })
await cp(manifestPath, join(stage, 'manifest.json'))
await cp(join(ROOT, 'LICENSE'), join(stage, 'LICENSE'))
// build/에는 독립 실험 플러그인이 남을 수 있다. 저장소에는 보존하되 배포물에는 런타임만 담는다.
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

// The README links to this copy, so the download works without a GitHub release
await mkdir(join(ROOT, 'download'), { recursive: true })
await cp(zipPath, join(ROOT, 'download', `${stem}.zip`))

const size = (await stat(zipPath)).size
console.log(`${zipPath}  ${size.toLocaleString()} bytes`)
console.log('압축을 풀고 manifest.json 을 import 하면 됩니다')
