/* global window, document, setTimeout, clearTimeout, OffscreenCanvas, atob */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { PDFDocument } from 'pdf-lib'

/*
 * The plugin's window in a normal browser, with a stand-in for Figma behind it. Run `npm run build` first.
 *
 *   ?pages=41        how many frames the pretend Figma page has (9)
 *   ?selected=2      how many of them are selected (0)
 *   ?fonts=ready     nothing missing. `missing` is one paid font (default), `many` is three, and `lots` adds
 *                    thirty free ones
 *   ?wide=1          landscape pages
 *   ?editor=slides   Figma Slides
 *   ?fail=4          page 4 can't be exported
 *   ?fit=1           Target is switched on
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PORT = Number(process.env.FEATHERWEIGHT_UI_PORT ?? 9138)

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
`

const NAMES = [
  'Cover',
  'Welcome',
  'Your programme',
  'Assessment',
  'Grading',
  'Getting support',
  'Old timeline',
  'Policies',
  'Back cover'
]

const FREE =
  `Archivo,Bebas Neue,Bungee Shade,Caveat,EB Garamond,Fraunces,Great Vibes,Hind,IBM Plex Mono,Lato,
Merriweather,Monoton,Montserrat,Nabla,Noto Sans,Open Sans,Oswald,Pacifico,Playfair Display,Roboto,Rubik,
Space Grotesk,Poppins,Nunito,Raleway,Karla,Manrope,Lora,Bitter,Cabin`
    .split(',')
    .map((name) => name.trim())

/** Plays Figma's part. Runs in the browser, so it can only use what is passed to it */
function pretendFigma(options, pdfBase64) {
  const pdf = Uint8Array.from(atob(pdfBase64), (char) => char.charCodeAt(0))
  const { count, selected, fonts, wide, editor, fail, fit } = options
  const [width, height] = wide ? [1920, 1080] : [595, 842]

  const font = (family, style, page) => ({
    family,
    style,
    weight: /bold/i.test(style) ? 700 : 400,
    italic: false,
    nodeCount: 12,
    charCount: 900,
    nodeIds: [`${page}:${family}:${style}`]
  })
  const image = (hash, name, w, h) => ({
    nodeId: `image:${hash}`,
    imageHash: hash,
    name,
    width: w,
    height: h,
    scaleMode: 'FILL',
    visible: 1
  })
  const reject = (page, index, code) => ({
    nodeId: `${page}:text:${index}`,
    name: 'Heading',
    reason: { code }
  })
  const paid =
    fonts === 'ready'
      ? []
      : fonts === 'many' || fonts === 'lots'
        ? ['Gilroy', 'Nexa', 'Times New Roman']
        : ['Times New Roman']

  const all = Array.from({ length: count }, (_, index) => ({
    id: String(index + 1),
    name: options.names[index % options.names.length],
    width,
    height,
    x: (index % 6) * (width + 100),
    y: Math.floor(index / 6) * (height + 100),
    layerIndex: index,
    canvas: 0,
    version: 1
  }))
  const scanOf = ({ id }) => {
    const page = Number(id)
    return {
      id,
      longEdge: Math.max(width, height),
      images: [
        ...(page % 3 === 1 ? [image('logo', 'Suraasa logo', 120, 40)] : []),
        ...(page % 3 === 2
          ? [
              image(`photo${page}`, `Classroom photo ${page}`, 500, 330),
              image('logo', 'Suraasa logo', 120, 40)
            ]
          : [])
      ],
      textCount: 14,
      fonts: [
        font('Inter', 'Regular', page),
        font('Inter', 'Bold', page),
        ...(page % 2 === 0 ? [font('IBM Plex Sans', 'Regular', page)] : []),
        ...(fonts === 'lots' && page === 4
          ? options.free.map((family) => ({ ...font(family, 'Regular', page), charCount: 6 }))
          : []),
        ...(page === 2
          ? paid.flatMap((family) => [font(family, 'Regular', page), font(family, 'Bold', page)])
          : [])
      ],
      textRejects:
        page === 4
          ? [
              reject(page, 1, 'reject.nonSolidFill'),
              reject(page, 2, 'reject.nonSolidFill'),
              reject(page, 3, 'reject.stroked')
            ]
          : []
    }
  }

  const frame = document.getElementById('ui')
  const note = document.getElementById('note')
  const send = (name, ...args) =>
    frame.contentWindow.postMessage({ pluginMessage: [name, ...args] }, '*')
  const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  let list = []
  let running = 0
  let stored = [
    {
      family: 'Helvetica Neue',
      style: 'Regular',
      weight: 400,
      italic: false,
      byteLength: 1258000,
      numGlyphs: 3607,
      codePoints: 2966,
      fileName: 'HelveticaNeue.ttc (Regular)'
    }
  ]

  const has = ({ id }) => list.some((page) => page.id === id)
  const sources = { all: () => all, selection: () => all.slice(0, selected) }
  const available = () => {
    const countOf = (pages) => ({
      total: pages.length,
      fresh: pages.filter((page) => !has(page)).length
    })
    send('pages:available', {
      all: countOf(sources.all()),
      selection: countOf(sources.selection())
    })
  }

  async function thumb({ id, name }) {
    const scale = 320 / Math.max(width, height)
    // Like Figma's pictures: rounded up to whole pixels, with a last row or column that is partly see-through
    const [w, h] = [width * scale, height * scale]
    const canvas = new OffscreenCanvas(Math.ceil(w), Math.ceil(h))
    const ink = canvas.getContext('2d')
    ink.fillStyle = '#ffffff'
    ink.fillRect(0, 0, w, h)
    ink.fillStyle = '#7cc4f8'
    if (/cover/i.test(name)) ink.fillRect(0, 0, w, h * 0.6)
    else if (Number(id) % 3 === 2) ink.fillRect(w * 0.12, h * 0.1, w * 0.76, h * 0.34)
    ink.fillStyle = '#c9ced6'
    ink.fillRect(w * 0.12, h * (/cover/i.test(name) ? 0.7 : 0.5), w * 0.5, h * 0.035)
    ink.fillStyle = '#e4e8ee'
    for (let row = 0; row < 5 && !/cover/i.test(name); row += 1) {
      ink.fillRect(w * 0.12, h * (0.58 + row * 0.065), w * (row === 4 ? 0.4 : 0.76), h * 0.025)
    }
    const blob = await canvas.convertToBlob()
    return { id, thumb: new Uint8Array(await blob.arrayBuffer()) }
  }

  const textOf = (page) =>
    Array.from({ length: 3 }, (_, index) => ({
      nodeId: `${page}:real:${index}`,
      characters: `Learner handbook, page ${page}, line ${index + 1}`,
      svg: `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="Inter" font-size="12"><tspan x="40" y="${60 + index * 20}">Learner handbook, page ${page}, line ${index + 1}</tspan></text></svg>`,
      offset: { x: 0, y: 0 },
      segments: [
        {
          start: 0,
          end: 40,
          fontName: { family: 'Inter', style: 'Regular' },
          fontSize: 12,
          fills: [{ r: 0, g: 0, b: 0, a: 1 }],
          letterSpacing: { unit: 'PIXELS', value: 0 },
          textDecoration: 'NONE',
          textCase: 'ORIGINAL',
          features: {},
          hyperlink: null,
          listType: 'NONE',
          indentation: 0
        }
      ]
    }))

  async function runExport({ order, settings, fileName }) {
    running += 1
    const mine = running
    for (const [index, id] of order.entries()) {
      for (const [part, label] of ['Reading the page', 'Making images smaller'].entries()) {
        if (mine !== running) return
        send('progress', {
          label,
          current: Math.round(((index + part / 2) / order.length) * 900),
          total: 1000,
          page: index + 1
        })
        await later(options.pace)
      }
      const page = list.find((item) => item.id === id)
      if (index + 1 === fail) {
        send('error', {
          message: `Page ${fail}, ${page.name}, could not be exported, so no file was saved. Try again, or go back and untick that page.`,
          detail: `${page.name} did not finish within 30 seconds.`
        })
        return
      }
      const scan = scanOf(page)
      send('pdf:part', {
        index,
        name: page.name,
        bytes: pdf,
        text: textOf(id),
        stats: {
          imagesProcessed: scan.images
            .filter((item) => item.imageHash !== 'logo')
            .map((item) => item.imageHash),
          imagesCropped: [],
          imagesRecovered: [],
          imageHashes: scan.images.map((item) => item.imageHash),
          bytesBefore: 0,
          bytesAfter: 0,
          bytesUntouched: 0,
          fallbacks: scan.textRejects.map(({ nodeId, reason }) => ({ nodeId, reason })),
          imageWarnings: []
        }
      })
    }
    if (mine !== running) return
    send('done', {
      fileName: `${fileName}.pdf`,
      cancelled: false,
      ...(settings.fitToSize
        ? {
            fit: {
              targetBytes: settings.fitTargetMb * 1024 * 1024,
              outcome: 'fits',
              predictedBytes: 0,
              profile: {
                multiplier: 2,
                maxEdge: 3840,
                minEdge: 640,
                quality: 0.9,
                reencodeOpaquePng: true
              }
            }
          }
        : {})
    })
  }

  const answers = {
    'ui:ready': () => {
      send('doc:name', "Learner's Handbook")
      send('editor', editor)
      send('settings', { ...options.settings, fitToSize: fit })
      send('fonts:stored', stored)
      available()
    },
    'pages:add': async (source) => {
      const fresh = sources[source]().filter((page) => !has(page))
      list = [...list, ...fresh]
      send('pages', list)
      available()
      await later(options.pace)
      for (const page of fresh) send('pages:scan', scanOf(page))
      const sizes = { logo: { width: 400, height: 133 } }
      for (const { id } of all) sizes[`photo${id}`] = { width: 3000, height: 2000 }
      send('images:sizes', sizes)
    },
    'pages:remove': (ids) => {
      list = list.filter((page) => !ids.includes(page.id))
      send('pages', list)
      available()
    },
    'frames:thumbs:request': async (ids) => {
      for (const page of all.filter(({ id }) => ids.includes(id))) {
        send('frames:thumbs', [await thumb(page)])
      }
    },
    'font:save': ({ font: saved, reqId }) => {
      stored = [
        ...stored.filter((one) => one.family !== saved.family || one.style !== saved.style),
        saved
      ]
      send('fonts:stored', stored)
      if (reqId) send('font:save:result', { reqId, ok: true })
    },
    'font:delete': (ref) => {
      stored = stored.filter((one) => one.family !== ref.family || one.style !== ref.style)
      send('fonts:stored', stored)
    },
    'fonts:clear': () => {
      stored = []
      send('fonts:stored', stored)
    },
    export: runExport,
    cancel: () => {
      running += 1
    }
  }

  let wipe
  window.addEventListener('message', (event) => {
    const message = event.data && event.data.pluginMessage
    if (!Array.isArray(message)) return
    const [name, ...args] = message
    note.textContent = `${name} ${JSON.stringify(args).slice(0, 80)}`
    clearTimeout(wipe)
    wipe = setTimeout(() => (note.textContent = ''), 4000)
    if (answers[name]) void answers[name](...args)
  })
}

const SETTINGS = {
  version: 2,
  quality: 0.8,
  multiplier: 1.5,
  maxEdge: 1920,
  minEdge: 640,
  reencodeOpaquePng: true,
  embedText: true,
  keepLinks: true,
  glyphFallback: true,
  cropToVisible: true,
  fitToSize: false,
  fitTargetMb: 5
}

async function page(uiScript, query) {
  const options = {
    count: Number(query.get('pages') ?? 9),
    selected: Number(query.get('selected') ?? 0),
    fonts: query.get('fonts') ?? 'missing',
    wide: query.get('wide') === '1' || query.get('editor') === 'slides',
    editor: query.get('editor') === 'slides' ? 'slides' : 'figma',
    fail: Number(query.get('fail') ?? 0),
    fit: query.get('fit') === '1',
    pace: Number(query.get('pace') ?? 250),
    names: NAMES,
    free: FREE,
    settings: SETTINGS
  }
  const sheet = await PDFDocument.create()
  sheet.addPage(options.wide ? [1920, 1080] : [595, 842])

  // Figma's own page has no doctype either, and browsers draw a few things differently without it
  const inside = `<html><head><meta charset="utf-8"><style>${FIGMA_VARS_DARK}</style></head>
<body><div id="create-figma-plugin"></div><script>const __FIGMA_COMMAND__="";const __SHOW_UI_DATA__={};${uiScript}</script></body></html>`
  const quoted = (value) => JSON.stringify(value).replaceAll('</', '<\\/')

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Featherweight UI preview</title>
<style>
  body { margin: 0; background: #1e1e1e; color: #aaaaaa; font: 11px system-ui, sans-serif; }
  iframe { display: block; border: 0; }
  p { margin: 8px; }
</style></head>
<body>
<iframe id="ui" width="440" height="640"></iframe>
<p id="note"></p>
<script>
(${pretendFigma.toString()})(${quoted(options)}, '${await sheet.saveAsBase64()}')
const inside = new Blob([${quoted(inside)}], { type: 'text/html' })
document.getElementById('ui').src = URL.createObjectURL(inside)
</script>
</body></html>`
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://localhost:${PORT}`)
    const uiScript = await readFile(join(ROOT, 'build/ui.js'), 'utf8')
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(await page(uiScript, url.searchParams))
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(`${error}\nRun \`npm run build\` first.`)
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`UI preview: http://localhost:${PORT}`)
})
