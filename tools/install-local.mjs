import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const TARGET =
  process.env.FEATHERWEIGHT_INSTALL_DIR ??
  process.env.SHEAF_INSTALL_DIR ??
  join(homedir(), 'figma-plugins', 'featherweight')

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

const manifest = join(ROOT, 'manifest.json')
const build = join(ROOT, 'build')

if (!(await exists(manifest)) || !(await exists(build))) {
  console.error('No build found. Run `npm run build` first.')
  process.exit(1)
}

const firstInstall = !(await exists(join(TARGET, 'manifest.json')))

await mkdir(TARGET, { recursive: true })
await rm(join(TARGET, 'build'), { recursive: true, force: true })
await mkdir(join(TARGET, 'build'), { recursive: true })
await Promise.all(
  ['main.js', 'ui.js'].map((file) => cp(join(build, file), join(TARGET, 'build', file)))
)
await cp(manifest, join(TARGET, 'manifest.json'))

const { name } = JSON.parse(await readFile(manifest, 'utf8'))
console.log(`${name} installed: ${TARGET}`)

if (firstInstall) {
  console.log('')
  console.log('Once, in the Figma desktop app:')
  console.log('  Plugins → Development → Import plugin from manifest…')
  console.log(`  → ${join(TARGET, 'manifest.json')}`)
  console.log('')
  console.log('After that, run this command again to update. No need to import again.')
} else {
  console.log('Updated. Run the plugin again in Figma to see it.')
}
