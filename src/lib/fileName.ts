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

export function pdfFileName(name: string): string {
  return `${sanitizeFileName(name.replace(/\.pdf$/i, ''))}.pdf`
}

/** What a PDF is called unless the user names it: one page goes by its own name, more by the document's */
export function suggestName(pageNames: readonly string[], documentName: string): string {
  return sanitizeFileName(pageNames.length === 1 ? pageNames[0] : documentName)
}
