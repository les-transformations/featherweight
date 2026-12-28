/** Document properties the user can set. macOS shows them under More Info */
export type PdfDetails = {
  title: string
  author: string
  subject: string
  keywords: string
}

export const DEFAULT_AUTHOR = 'Creatives at Suraasa'

/** What was typed. Null is a field nobody touched, which shows what the plugin suggests */
export type TypedDetails = {
  fileName: string | null
  title: string | null
  author: string | null
  subject: string
  keywords: string
}

export const NOTHING_TYPED: TypedDetails = {
  fileName: null,
  title: null,
  author: null,
  subject: '',
  keywords: ''
}

function typedOr(typed: string | null, suggestion: string): string {
  const value = typed?.trim() ?? ''
  return value === '' ? suggestion : value
}

/** A field that was emptied goes back to the suggestion, so a PDF never ends up without a name or title */
export function resolveDetails(
  typed: TypedDetails,
  suggestedName: string
): { fileName: string; details: PdfDetails } {
  return {
    fileName: typedOr(typed.fileName, suggestedName),
    details: {
      title: typedOr(typed.title, suggestedName),
      author: typedOr(typed.author, DEFAULT_AUTHOR),
      subject: typed.subject.trim(),
      keywords: typed.keywords
        .split(',')
        .map((word) => word.trim())
        .filter((word) => word !== '')
        .join(', ')
    }
  }
}
