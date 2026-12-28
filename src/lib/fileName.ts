const MAX_LENGTH = 120

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g
const RESERVED_CHARS = /[/\\:*?"<>|]/g
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const TRIM_EDGES = /^[.\s]+|[.\s]+$/g

export function sanitizeFileName(name: string, fallback = 'Featherweight'): string {
  const cleaned = [
    ...name
      .replace(CONTROL_CHARS, '')
      .replace(RESERVED_CHARS, ' ')
      .replace(/\s+/g, ' ')
      .replace(TRIM_EDGES, '')
  ]
    .slice(0, MAX_LENGTH)
    .join('')
    .replace(TRIM_EDGES, '')

  if (cleaned === '') return fallback
  return RESERVED_NAMES.test(cleaned) ? `${cleaned}_` : cleaned
}

export function pdfFileName(documentName: string): string {
  return `${sanitizeFileName(documentName)}.pdf`
}

export function suggestFileName(
  frameNames: readonly string[],
  documentName: string,
  now: Date
): string {
  const base = frameNames.length === 1 ? frameNames[0] : documentName
  return `${sanitizeFileName(base)}_${timeStamp(now)}`
}

/** The PDF's title: the file name without its extension and the timestamp suggestFileName adds */
export function pdfTitle(fileName: string): string {
  const name = fileName.replace(/\.pdf$/i, '')
  return name.replace(/_\d{14}$/, '') || name
}

export function timeStamp(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  )
}
