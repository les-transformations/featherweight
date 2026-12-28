import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PORT = Number(process.env.FEATHERWEIGHT_UI_PORT ?? process.env.SHEAF_UI_PORT ?? 9138)

const FIGMA_VARS = `
:root {
  color-scheme: light;
  --figma-color-bg: #ffffff;
  --figma-color-bg-secondary: #f5f5f5;
  --figma-color-bg-hover: #f5f5f5;
  --figma-color-bg-brand: #0d99ff;
  --figma-color-bg-disabled: #f0f0f0;
  --figma-color-border: #e6e6e6;
  --figma-color-border-strong: #2c2c2c;
  --figma-color-text: #000000e5;
  --figma-color-text-secondary: #00000080;
  --figma-color-text-disabled: #0000004d;
  --figma-color-text-onbrand: #ffffff;
  --figma-color-text-brand: #007be5;
  --figma-color-text-warning: #b86200;
  --figma-color-text-success: #009951;
  --figma-color-icon: #000000e5;
  --figma-color-icon-secondary: #00000080;
  --figma-color-icon-brand: #007be5;
  --figma-color-icon-onbrand: #ffffff;
  --figma-color-icon-success: #14ae5c;
  --figma-color-icon-warning: #ffcd29;
  --figma-color-bg-warning-tertiary: #fff1c2;
  --figma-color-bg-success-tertiary: #cff7d3;
}
body { margin: 0; background: var(--figma-color-bg); }
`

const FIGMA_VARS_DARK = `
:root {
  color-scheme: dark;
  --figma-color-bg: #2c2c2c;
  --figma-color-bg-secondary: #383838;
  --figma-color-bg-hover: #3f3f3f;
  --figma-color-bg-brand: #0d99ff;
  --figma-color-bg-disabled: #3a3a3a;
  --figma-color-border: #444444;
  --figma-color-border-strong: #5c5c5c;
  --figma-color-text: #ffffff;
  --figma-color-text-secondary: #a8a8a8;
  --figma-color-text-disabled: #6a6a6a;
  --figma-color-text-onbrand: #ffffff;
  --figma-color-icon: #cccccc;
  --figma-color-icon-secondary: #8c8c8c;
  --figma-color-bg-warning-tertiary: #4a3a12;
  --figma-color-bg-warning-secondary: #5c4917;
  --figma-color-text-warning: #f3c11b;
  --figma-color-text-danger: #ff8a80;
  --figma-color-text-brand: #7cc4f8;
  --figma-color-icon-brand: #7cc4f8;
  --figma-color-border-brand: #7cc4f8;
  --figma-color-border-brand-strong: #4aa8f0;
  --figma-color-bg-brand-tertiary: #1e3a55;
  --figma-color-icon-success: #79d297;
  --figma-color-icon-warning: #ffcd29;
  --figma-color-text-success: #79d297;
}
body { margin: 0; background: var(--figma-color-bg); }
`

const FIXTURE = {
  settings: {
    version: 1,
    quality: 0.8,
    multiplier: 1.5,
    maxEdge: 1920,
    minEdge: 640,
    reencodeOpaquePng: true,
    embedText: true,
    keepLinks: true,
    glyphFallback: true,
    fitToSize: false,
    fitTargetMb: 5
  },
  selection: [
    {
      id: '1',
      name: '01 Cover',
      width: 595,
      height: 842,
      x: 0,
      y: 0,
      imageCount: 2,
      textCount: 24
    },
    {
      id: '2',
      name: '02 About me and the very long frame name that overflows',
      width: 595,
      height: 842,
      x: 700,
      y: 0,
      imageCount: 1,
      textCount: 22
    },
    {
      id: '3',
      name: '03 Project',
      width: 595,
      height: 842,
      x: 0,
      y: 900,
      imageCount: 8,
      textCount: 86
    }
  ],
  fonts: [
    {
      family: 'Pretendard Variable',
      style: 'Regular',
      weight: 400,
      italic: false,
      nodeCount: 128,
      charCount: 18901,
      nodeIds: ['1:1']
    },
    {
      family: 'Pretendard Variable',
      style: 'SemiBold',
      weight: 600,
      italic: false,
      nodeCount: 21,
      charCount: 718,
      nodeIds: ['1:1']
    },
    {
      family: 'Pretendard Variable',
      style: 'ExtraBold',
      weight: 800,
      italic: false,
      nodeCount: 30,
      charCount: 695,
      nodeIds: ['1:1']
    },
    {
      family: 'Pretendard Variable',
      style: 'Bold',
      weight: 700,
      italic: false,
      nodeCount: 16,
      charCount: 261,
      nodeIds: ['1:1']
    },
    {
      family: 'Nexa',
      style: 'Heavy',
      weight: 800,
      italic: false,
      nodeCount: 3,
      charCount: 42,
      nodeIds: ['t1', 't4', 't5']
    }
  ],
  preflight: {
    imageEdges: {
      cover: 3000,
      logo: 400,
      shot0: 2400,
      shot1: 2400,
      shot2: 2400,
      shot3: 2400,
      icon0: 320,
      icon1: 320,
      icon2: 320,
      icon3: 320
    },
    textRejects: [
      { nodeId: 't1', name: 'Headline', reason: { code: 'reject.stroked' } },
      { nodeId: 't2', name: 'Subtitle', reason: { code: 'reject.stroked' } },
      { nodeId: 't3', name: 'Badge', reason: { code: 'reject.nonSolidFill' } }
    ]
  },
  report: {
    fileName: 'portfolio_20260902143012.pdf',
    byteLength: 4404019,
    pageCount: 3,
    elapsedMs: 8300,
    skipped: [],
    imagesProcessed: 5,
    imageHashes: [],
    textDrawn: 127,
    substitutions: [{ family: 'Inter', chars: ['—', '–', '\u2009'] }],
    fallbacks: [
      { nodeId: 't1', reason: { code: 'reject.stroked' } },
      { nodeId: 't2', reason: { code: 'reject.stroked' } },
      { nodeId: 't4', reason: { code: 'font.noFile', params: { family: 'Nexa', style: 'Heavy' } } },
      { nodeId: 't5', reason: { code: 'font.noFile', params: { family: 'Nexa', style: 'Heavy' } } },
      { nodeId: 't3', reason: { code: 'reject.nonSolidFill' } }
    ],
    imageWarnings: [],
    textEmbedded: true,
    fit: null,
    outlines: { fonts: 2, vectorBytes: 183000 },
    images: { count: 10, bytes: 3040000 },
    extractable: [
      'Learner Handbook',
      'Professional Graduate Certificate in Teaching',
      'Course Duration and Mode of Delivery',
      'Look through every page before you share it.'
    ]
  },
  storedFonts: [
    {
      family: 'Pretendard Variable',
      style: 'Regular',
      weight: 400,
      italic: false,
      byteLength: 611200,
      numGlyphs: 3607,
      codePoints: 2966,
      fileName: 'Pretendard-Regular.ttf'
    },
    {
      family: 'Pretendard Variable',
      style: 'Bold',
      weight: 700,
      italic: false,
      byteLength: 614704,
      numGlyphs: 3607,
      codePoints: 2966,
      fileName: 'Pretendard-Bold.ttf'
    }
  ]
}

function page(uiScript, query) {
  const bare = query.get('bare') === '1'
  const screen = query.get('screen') ?? ''
  const family = query.get('family') ?? ''
  const sub = query.get('sub') ?? ''
  const lang = query.get('lang') ?? ''
  const dark = query.get('theme') === 'dark'
  const platform = query.get('platform') ?? ''
  const frames = query.get('frames')
  const allFontsReady = query.get('fonts') === 'ready'
  const badFile = query.get('fonts') === 'badfile'
  const fitToSize = query.get('fit') === '1'
  const textClean = query.get('text') === 'clean'
  const withReport = query.get('report') === '1'
  const wide = query.get('wide') === '1'
  const editor = query.get('editor') === 'slides' ? 'slides' : 'figma'
  const edge = Number(query.get('edge') ?? 0) || null
  const images = query.get('images') ?? ''
  const measure = query.get('measure') ?? ''
  const width = Number(query.get('w') ?? 400)
  const height = Number(query.get('h') ?? 560)
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Featherweight UI preview</title>
<style>
  body { margin: 0; font: 12px -apple-system, sans-serif; background: #e5e5e5; }
  .bar { padding: 8px 12px; background: #fff; border-bottom: 1px solid #ddd; display: flex; gap: 12px; align-items: center; }
  .frame { display: block; margin: 16px auto; border: 1px solid #bbb; background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,.12); }
  ${bare ? '.bar { display: none; } .frame { margin: 0; border: none; box-shadow: none; }' : ''}
</style></head>
<body>
  <div class="bar">
    <strong>Featherweight UI preview</strong>
    <label>Width <input id="w" type="number" value="400" style="width:64px"></label>
    <label>Height <input id="h" type="number" value="560" style="width:64px"></label>
    <button id="apply">Apply</button>
    <span id="note"></span>
  </div>
  <iframe class="frame" id="ui" width="${width}" height="${height}"></iframe>
<script>
const FIXTURE = ${JSON.stringify(FIXTURE)}
const UI_SCRIPT = ${JSON.stringify(uiScript)}
const VARS = ${JSON.stringify(dark ? FIGMA_VARS_DARK : FIGMA_VARS)}\nconst FRAME_COUNT = ${frames === null ? 'null' : Number(frames)}
const LANG = ${JSON.stringify(lang)}
const ALL_FONTS_READY = ${allFontsReady}
const BAD_FILE = ${badFile}
const FIT_TO_SIZE = ${fitToSize}
const TEXT_CLEAN = ${textClean}
const WIDE = ${wide} || ${editor === 'slides' ? 'true' : 'false'}
const EDITOR = ${JSON.stringify(editor)}
const EDGE = ${edge === null ? 'null' : edge}
const IMAGES = ${JSON.stringify(images)}
const MEASURE = ${JSON.stringify(measure)}

const iframe = document.getElementById('ui')
iframe.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>' + VARS +
  '</style></head><body class="figma-light"><div id="create-figma-plugin"></div>' +
  '<script>const __FIGMA_COMMAND__="";const __SHOW_UI_DATA__={};' +
  'window.__PREVIEW_SCREEN__="${screen}";' +
  'window.__PREVIEW_FAMILY__="${family}";' +
  'window.__PREVIEW_SUB__="${sub}";' +
  ('${withReport}' === 'true'
    ? 'window.__PREVIEW_REPORT__=' + JSON.stringify(FIXTURE.report) + ';'
    : '') +
  ('${platform}' === 'win'
    ? 'Object.defineProperty(navigator,"userAgent",{get:()=>"Mozilla/5.0 (Windows NT 10.0; Win64; x64)"});' +
      'Object.defineProperty(navigator,"platform",{get:()=>"Win32"});' +
      'Object.defineProperty(navigator,"userAgentData",{get:()=>({platform:"Windows"})});'
    : '') +
  ('${lang}' ? 'Object.defineProperty(navigator,"language",{get:()=>"${lang}"});' : '') +
  UI_SCRIPT + '<\\/script></body></html>'

if (MEASURE) {
  setTimeout(() => {
    const doc = iframe.contentDocument
    const out = []
    for (const raw of MEASURE.split(',')) {
      const sel = raw.trim()
      if (sel === '') continue
      doc.querySelectorAll(sel).forEach((el, i) => {
        const r = el.getBoundingClientRect()
        const range = doc.createRange()
        range.selectNodeContents(el)
        const t = range.getBoundingClientRect()
        out.push(sel + '#' + i + ' box=' + r.top.toFixed(1) + '~' + r.bottom.toFixed(1) +
          ' text=' + t.top.toFixed(1) + '~' + t.bottom.toFixed(1))
      })
    }
    document.title = 'MEASURE ' + (out.length === 0 ? '(none)' : out.join(' | '))
  }, 800)
}

window.addEventListener('message', (event) => {
  const message = event.data && event.data.pluginMessage
  if (!Array.isArray(message)) return
  const [name] = message
  document.getElementById('note').textContent = 'UI → main: ' + name

  if (name === 'ui:ready') {
    send('settings', { ...FIXTURE.settings, fitToSize: FIT_TO_SIZE, ...(EDGE ? { maxEdge: EDGE } : {}) })
    const baseSelection = FRAME_COUNT === null
      ? FIXTURE.selection
      : Array.from({ length: FRAME_COUNT }, (_, i) => ({
          ...FIXTURE.selection[i % FIXTURE.selection.length],
          id: String(i + 1),
          name: (i + 1).toString().padStart(2, '0') + ' ' + FIXTURE.selection[i % FIXTURE.selection.length].name.slice(3)
        }))
    const selection = WIDE
      ? baseSelection.map((frame) => ({ ...frame, width: 1920, height: 1080 }))
      : baseSelection
    send('editor', EDITOR)
    send('selection', selection)
    void Promise.all(selection.map((frame, i) => fakeThumb(frame, i))).then((thumbs) => {
      send('frames:thumbs', thumbs.filter((row) => row !== null))
    })
    send(
      'frames:meta',
      selection.map((f) => ({ id: f.id, imageCount: f.imageCount, textCount: f.textCount }))
    )
    send('fonts', ALL_FONTS_READY ? FIXTURE.fonts.filter((f) => f.family !== 'Nexa') : FIXTURE.fonts)
    send(
      'fonts:stored',
      BAD_FILE
        ? [
            ...FIXTURE.storedFonts,
            {
              family: 'Nexa',
              style: 'Heavy',
              weight: 900,
              italic: false,
              byteLength: 1548000,
              numGlyphs: 3000,
              codePoints: 2000,
              fileName: 'Nexa-Variable.ttf',
              facts: {
                tables: ['glyf', 'fvar'],
                axes: ['wght'],
                weightClass: 100,
                italic: false,
                defaultWeight: 100
              }
            }
          ]
        : FIXTURE.storedFonts
    )
    send('preflight', {
      frames: selection.map((frame, i) => ({
        id: frame.id,
        longEdge: Math.max(frame.width, frame.height),
        images: IMAGES === 'none' ? [] : imagesFor(i)
      })),
      imageEdges: IMAGES === 'unsized' ? {} : FIXTURE.preflight.imageEdges,
      textRejects: TEXT_CLEAN ? [] : FIXTURE.preflight.textRejects
    })
  }

  if (name === 'toast') {
    document.getElementById('note').textContent = 'TOAST: ' + message[1]
  }
})

async function fakeThumb(frame, index) {
  const long = 160
  const ratio = frame.width / frame.height
  const w = ratio >= 1 ? long : Math.round(long * ratio)
  const h = ratio >= 1 ? Math.round(long / ratio) : long
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#dfe3ea'
  ctx.fillRect(w * 0.1, h * 0.1, w * 0.55, h * 0.05)
  ctx.fillRect(w * 0.1, h * 0.2, w * 0.8, h * 0.28)
  ctx.fillStyle = '#eceff3'
  for (let row = 0; row < 5; row += 1) {
    ctx.fillRect(w * 0.1, h * (0.56 + row * 0.07), w * (row === 4 ? 0.45 : 0.8), h * 0.035)
  }
  ctx.fillStyle = '#c8ced8'
  ctx.font = String(Math.round(h * 0.12)) + 'px sans-serif'
  ctx.fillText(String(index + 1), w * 0.1, h * 0.95)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (blob === null) return null
  return { id: frame.id, thumb: new Uint8Array(await blob.arrayBuffer()) }
}

function send(name, ...args) {
  iframe.contentWindow.postMessage({ pluginMessage: [name, ...args] }, '*')
}

function imagesFor(i) {
  const use = (hash, name, width, height, visible = 1) => ({ nodeId: 'n-' + hash, imageHash: hash, name, width, height, scaleMode: 'FILL', visible })
  const cover = 'Cover photo'
  const logo = 'Logo'
  const shot = 'Screenshot 0'
  const icon = 'Icon 0'
  switch (i % 3) {
    case 0: return [use('cover', cover, 1280, 853, 0.47), use('logo', logo, 120, 40)]
    case 1: return [use('logo', logo, 120, 40)]
    default: return [0, 1, 2, 3].flatMap((k) => [
      use('shot' + k, shot + (k + 1), 260, 170),
      use('icon' + k, icon + (k + 1), 48, 48)
    ])
  }
}

document.getElementById('apply').onclick = () => {
  iframe.width = document.getElementById('w').value
  iframe.height = document.getElementById('h').value
}
<\/script>
</body></html>`
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://localhost:${PORT}`)
    const uiScript = await readFile(join(ROOT, 'build/ui.js'), 'utf8')
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(page(uiScript, url.searchParams))
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('build/ui.js is missing. Run `npm run build` first.')
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`UI preview: http://localhost:${PORT}`)
})
