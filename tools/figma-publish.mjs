import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

const token = process.env.FIGMA_WEB_AUTHN_TOKEN ?? ''
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const releaseNotes = args.find((arg) => !arg.startsWith('--')) ?? ''

function fail(message) {
  console.error(`\n✖ ${message}`)
  console.error('  To publish from the desktop app: Plugins → Manage plugins → Publish new version')
  process.exit(1)
}

async function sessionCookie() {
  const response = await fetch('https://www.figma.com/login', {
    headers: { accept: 'application/json', 'x-csrf-bypass': 'yes', 'user-agent': UA }
  })
  return response.headers.get('set-cookie') ?? ''
}

function headers(cookie) {
  return {
    accept: 'application/json',
    'content-type': 'application/json',
    cookie: `__Host-figma.authn=${token}; ${cookie}`,
    'user-agent': UA,
    Referer: 'https://www.figma.com/'
  }
}

async function readJson(response, what) {
  const text = await response.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    fail(
      `${what}: the answer is not JSON (HTTP ${response.status}). The internal API may have changed.`
    )
  }
  if (!response.ok || json.error) {
    const detail = json.message ?? json.error ?? `HTTP ${response.status}`
    if (response.status === 401 || response.status === 403) {
      fail(`${what}: sign-in failed (${detail}). FIGMA_WEB_AUTHN_TOKEN may have expired.`)
    }
    fail(`${what}: ${detail}`)
  }
  return json.meta ?? json
}

async function currentPlugin(manifest, cookie) {
  const response = await fetch('https://www.figma.com/api/plugins', {
    headers: headers(cookie)
  })
  const plugins = await readJson(response, 'List plugins')
  const found = (Array.isArray(plugins) ? plugins : []).find((item) => item.id === manifest.id)
  if (found === undefined) {
    fail(`This token cannot access plugin ${manifest.id}.`)
  }
  return found
}

async function prepare(manifest, plugin, cookie) {
  const version = plugin.versions?.[plugin.current_plugin_version_id] ?? {}
  const response = await fetch(`https://www.figma.com/api/plugins/${manifest.id}/upload`, {
    method: 'POST',
    headers: headers(cookie),
    body: JSON.stringify({
      manifest,
      release_notes: releaseNotes,
      name: version.name ?? manifest.name,
      description: version.description ?? '',
      tagline: version.tagline ?? '',
      tags: version.tags ?? [],
      category_id: version.category_id ?? null,
      creator_policy: version.creator_policy ?? '',
      images_sha1: version.images_sha1 ?? []
    })
  })
  return await readJson(response, 'Prepare version')
}

async function buildBundle(manifest) {
  const main = await readFile(join(ROOT, manifest.main), 'utf8')
  const ui = await readFile(join(ROOT, manifest.ui), 'utf8')
  const escape = (value) =>
    JSON.stringify(value)
      .split(/(<!--|-->|\bimport)/g)
      .map((part, index) => (index & 1 ? `${part.slice(0, 2)}"+"${part.slice(2)}` : part))
      .join('')
  return `const __html__ = ${escape(ui)};${main}`
}

async function uploadCode(bundle, upload) {
  const form = new FormData()
  for (const [name, value] of Object.entries(upload.fields ?? {})) form.append(name, value)
  form.set('Content-Type', 'text/javascript')
  form.append('file', new Blob([bundle], { type: 'text/javascript' }))

  const response = await fetch(upload.code_path, { method: 'POST', body: form })
  if (!response.ok) fail(`Code upload failed (HTTP ${response.status})`)
}

async function publish(manifest, prepared, plugin, cookie) {
  const version = plugin.versions?.[plugin.current_plugin_version_id] ?? {}
  const response = await fetch(
    `https://www.figma.com/api/plugins/${manifest.id}/versions/${prepared.version_id}`,
    {
      method: 'PUT',
      headers: headers(cookie),
      body: JSON.stringify({
        agreed_to_tos: true,
        code_uploaded: true,
        comments_setting: version.comments_setting ?? 'enabled',
        cover_image_uploaded: false,
        icon_uploaded: false,
        snapshot_uploaded: false,
        carousel_media: version.carousel_media ?? [],
        carousel_videos: version.carousel_videos ?? [],
        playground_file_publish_type: 'noop',
        signature: prepared.signature
      })
    }
  )
  return await readJson(response, 'Publish version')
}

const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'))
const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))

if (token === '') {
  fail('FIGMA_WEB_AUTHN_TOKEN is missing. Use the `__Host-figma.authn` cookie from figma.com.')
}

const cookie = await sessionCookie()
const plugin = await currentPlugin(manifest, cookie)
const currentVersion = plugin.versions?.[plugin.current_plugin_version_id]?.version ?? '?'

console.log(`Plugin: ${plugin.name ?? manifest.name} (${manifest.id})`)
console.log(`Published version: ${currentVersion}  ·  This build: v${pkg.version}`)

if (dryRun) {
  console.log('\nStopping here because of --dry-run. Run without it to publish.')
  process.exit(0)
}

if (releaseNotes === '')
  fail(
    'Pass the release notes as an argument, for example: node tools/figma-publish.mjs "Fix: ..."'
  )

const prepared = await prepare(manifest, plugin, cookie)
console.log(`Version created (${prepared.version_id})`)

await uploadCode(await buildBundle(manifest), prepared)
console.log('Code uploaded')

const published = await publish(manifest, prepared, plugin, cookie)
const number = published.plugin?.versions?.[prepared.version_id]?.version ?? prepared.version_id
console.log(`\n✔ Version ${number} published. It can take a while to appear.`)
