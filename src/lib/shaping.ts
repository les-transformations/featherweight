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
