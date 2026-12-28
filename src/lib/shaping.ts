const COMPLEX: ReadonlyArray<readonly [number, number]> = [
  [0x0590, 0x08ff],
  [0x0900, 0x0dff],
  [0x0e00, 0x0eff],
  [0x0f00, 0x0fff],
  [0x1000, 0x109f],
  [0x1780, 0x17ff],
  [0x1800, 0x18af],
  [0xfb50, 0xfdff],
  [0xfe70, 0xfeff]
]

export function needsShaping(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    for (const [from, to] of COMPLEX) if (code >= from && code <= to) return true
  }
  return false
}

const LETTER = /\p{L}|\p{M}/u

/** Which script a letter belongs to. Null for digits, spaces and punctuation, which go with any script */
function scriptOf(char: string): number | null {
  const code = char.codePointAt(0) ?? 0
  if (code === 0x0964 || code === 0x0965 || !LETTER.test(char)) return null
  // The scripts of South Asia sit in blocks of 128
  if (code >= 0x0900 && code <= 0x0dff) return 0x0900 + Math.floor((code - 0x0900) / 0x80)
  const block = COMPLEX.findIndex(([from, to]) => code >= from && code <= to)
  return block < 0 ? -1 : block
}

/** Where a new script starts. A font shapes one script at a time */
export function scriptStarts(text: string): number[] {
  const starts = [0]
  let current: number | null = null
  let at = 0
  for (const char of text) {
    const script = scriptOf(char)
    if (script !== null) {
      if (current !== null && script !== current) starts.push(at)
      current = script
    }
    at += char.length
  }
  return starts
}

/** OpenType names of the scripts, newest first */
const TAGS: ReadonlyMap<number, string | readonly string[]> = new Map([
  [0x0900, ['dev3', 'dev2', 'deva']],
  [0x0980, ['bng3', 'bng2', 'beng']],
  [0x0a00, ['gur3', 'gur2', 'guru']],
  [0x0a80, ['gjr3', 'gjr2', 'gujr']],
  [0x0b00, ['ory3', 'ory2', 'orya']],
  [0x0b80, ['tml3', 'tml2', 'taml']],
  [0x0c00, ['tel3', 'tel2', 'telu']],
  [0x0c80, ['knd3', 'knd2', 'knda']],
  [0x0d00, ['mlm3', 'mlm2', 'mlym']]
] as Array<[number, readonly string[]]>)

function tagsOf(char: string): string | readonly string[] | undefined {
  const code = char.codePointAt(0) ?? 0
  if (code >= 0x0590 && code <= 0x05ff) return 'hebr'
  if (code >= 0x0600 && code <= 0x08ff) return 'arab'
  if (code >= 0xfb50 && code <= 0xfeff) return 'arab'
  if (code >= 0x0900 && code <= 0x0dff) return TAGS.get(scriptOf(char) ?? 0)
  return undefined
}

/**
 * The script of a stretch without letters of its own, such as a number: that of the letter before it, or
 * after it at the start. Undefined when the stretch has letters, which speak for themselves.
 */
export function borrowedScript(
  text: string,
  from: number,
  to: number
): string | readonly string[] | undefined {
  const lettersIn = (part: string): string[] => [...part].filter((char) => scriptOf(char) !== null)
  if (lettersIn(text.slice(from, to)).length > 0) return undefined
  const before = lettersIn(text.slice(0, from))
  const neighbour = before[before.length - 1] ?? lettersIn(text.slice(to))[0]
  return neighbour === undefined ? undefined : tagsOf(neighbour)
}

/**
 * Order in which fonts expect the marks on one letter. Unicode sorts them differently, so text that is
 * typed or normalised correctly can still arrive the other way round. Same order as HarfBuzz, which
 * browsers and Figma use.
 */
const MARK_ORDER: ReadonlyMap<number, number> = new Map([
  // Arabic: the doubling mark comes before the vowels
  [0x0654, 1],
  [0x0655, 1],
  [0x0651, 27],
  [0x064b, 28],
  [0x064c, 29],
  [0x064d, 30],
  [0x064e, 31],
  [0x064f, 32],
  [0x0650, 33],
  [0x0652, 34],
  [0x0670, 35],
  // Hebrew: the dots that make a different letter come before the vowels
  [0x05c1, 10],
  [0x05c2, 11],
  [0x05bc, 12],
  [0x05bf, 13],
  [0x05b9, 14],
  [0x05ba, 14],
  [0x05b1, 15],
  [0x05b2, 16],
  [0x05b3, 17],
  [0x05b4, 18],
  [0x05b5, 19],
  [0x05b6, 20],
  [0x05b7, 21],
  [0x05b8, 22],
  [0x05c7, 22],
  [0x05bb, 23],
  [0x05b0, 24],
  [0x05bd, 25]
])

/** The text in the order a font's rules expect */
export function forFont(text: string): string {
  let out = ''
  let marks: string[] = []
  const flush = (): void => {
    marks.sort(
      (a, b) => (MARK_ORDER.get(a.charCodeAt(0)) ?? 0) - (MARK_ORDER.get(b.charCodeAt(0)) ?? 0)
    )
    out += marks.join('')
    marks = []
  }
  for (const char of text) {
    if (MARK_ORDER.has(char.codePointAt(0) ?? 0)) {
      marks.push(char)
      continue
    }
    flush()
    out += char
  }
  flush()
  // Thai and Lao "am" is a ring above the letter, below any tone mark, and a vowel after it
  return out
    .replace(/([\u0e47-\u0e4e]*)\u0e33/g, '\u0e4d$1\u0e32')
    .replace(/([\u0ec8-\u0ecd]*)\u0eb3/g, '\u0ecd$1\u0eb2')
}
