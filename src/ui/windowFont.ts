import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'

/** The plugin's window is drawn in Inter, like Figma itself. Without this, computers without Inter show another font */
export function loadWindowFont(): void {
  const bytes = Uint8Array.from(atob(inter), (char) => char.charCodeAt(0))
  const font = new FontFace('Inter', bytes, { weight: '100 900' })
  void font
    .load()
    .then(() => document.fonts.add(font))
    .catch(() => undefined)
}
