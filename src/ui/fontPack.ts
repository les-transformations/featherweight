const MAGIC = new Uint8Array([0x53, 0x46, 0x5a, 0x31]) // "SFZ1"

function hasMagic(bytes: Uint8Array): boolean {
  return bytes.length >= MAGIC.length && MAGIC.every((value, index) => bytes[index] === value)
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const source = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(source).arrayBuffer())
}

export async function packFont(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined' || hasMagic(bytes)) return bytes
  try {
    const deflated = await pipe(bytes, new CompressionStream('deflate-raw'))
    const out = new Uint8Array(MAGIC.length + deflated.length)
    out.set(MAGIC, 0)
    out.set(deflated, MAGIC.length)
    return out
  } catch {
    return bytes
  }
}

export async function unpackFont(stored: Uint8Array): Promise<Uint8Array> {
  if (!hasMagic(stored)) return stored
  return pipe(stored.subarray(MAGIC.length), new DecompressionStream('deflate-raw'))
}
