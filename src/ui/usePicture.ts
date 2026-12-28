import { useEffect, useState } from 'preact/hooks'

/** An address the browser can show the picture of a page from */
export function usePicture(bytes: Uint8Array | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (bytes === undefined) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [bytes])

  return url
}
