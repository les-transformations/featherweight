declare module 'bidi-js' {
  type Bidi = {
    getEmbeddingLevels: (
      text: string,
      base?: 'ltr' | 'rtl'
    ) => { levels: Uint8Array; paragraphs: Array<{ start: number; end: number; level: number }> }
    getMirroredCharacter: (char: string) => string | null
  }
  export default function bidiFactory(): Bidi
}
