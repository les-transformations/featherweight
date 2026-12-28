export function isIgnorable(codePoint: number): boolean {
  return (
    codePoint === 0x00ad ||
    codePoint === 0x034f ||
    codePoint === 0x180e ||
    (codePoint >= 0x200b && codePoint <= 0x200f) ||
    (codePoint >= 0x2060 && codePoint <= 0x2064) ||
    codePoint === 0xfeff ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
  )
}

export function splitIgnorable(raw: string): { text: string; gaps: number[] } {
  let text = ''
  const gaps: number[] = []
  let pending = 0
  for (const char of raw) {
    if (isIgnorable(char.codePointAt(0) ?? 0)) {
      pending += 1
      continue
    }
    gaps.push(pending)
    pending = 0
    text += char
  }
  gaps.push(pending)
  return { text, gaps }
}

export function stripIgnorable(text: string): string {
  let out = ''
  for (const char of text) {
    if (!isIgnorable(char.codePointAt(0) ?? 0)) out += char
  }
  return out
}
