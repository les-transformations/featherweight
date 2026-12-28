export function kernAdjustments(
  advances: readonly number[],
  xAdvances: readonly number[],
  unitsPerEm: number
): number[] {
  const out: number[] = []
  for (let i = 0; i < advances.length - 1; i += 1) {
    const diff = advances[i] - xAdvances[i]
    out.push(Math.round((diff * 1000) / unitsPerEm))
  }
  return out
}
