import { FrameItem } from '../lib/types'
import { ExportableNode, ScannedPage } from './selection'

export type Page = {
  node: ExportableNode
  /** Goes up when something on the page changes */
  version: number
  /** The version that was last looked through, 0 for none */
  scanned: number
  inside: ReadonlySet<string>
  imageHashes: string[]
}

/** The pages of the PDF. The list only changes when the user adds or removes one, or deletes it in Figma */
export class Pages {
  private pages: Page[] = []

  /** False when all of them were in the list already */
  add(nodes: readonly ExportableNode[]): boolean {
    const fresh = nodes.filter((node) => !this.has(node.id))
    for (const node of fresh) {
      this.pages.push({ node, version: 1, scanned: 0, inside: new Set(), imageHashes: [] })
    }
    return fresh.length > 0
  }

  remove(ids: readonly string[]): void {
    this.pages = this.pages.filter((page) => !ids.includes(page.node.id))
  }

  /** True when a page is gone from the Figma file */
  dropDeleted(): boolean {
    const before = this.pages.length
    this.pages = this.pages.filter((page) => !page.node.removed)
    return this.pages.length < before
  }

  has(id: string): boolean {
    return this.pages.some((page) => page.node.id === id)
  }

  find(id: string): ExportableNode | undefined {
    return this.pages.find((page) => page.node.id === id)?.node
  }

  /** The pages a change in Figma has to do with */
  touchedBy(change: { id: string; node: SceneNode | RemovedNode }): string[] {
    if (change.node.removed) {
      return this.pages
        .filter((page) => page.node.id === change.id || page.inside.has(change.id))
        .map((page) => page.node.id)
    }
    const touched: string[] = []
    let node: BaseNode | null = change.node as SceneNode
    while (node !== null && node.type !== 'PAGE' && node.type !== 'DOCUMENT') {
      if (this.has(node.id)) touched.push(node.id)
      node = node.parent
    }
    return touched
  }

  markChanged(ids: ReadonlySet<string>): void {
    for (const page of this.pages) if (ids.has(page.node.id)) page.version += 1
  }

  nextToScan(): Page | undefined {
    return this.pages.find((page) => page.scanned !== page.version)
  }

  /** What was found belongs to `version`. If the page changed since, it is looked through again */
  settle(page: Page, version: number, found: ScannedPage): void {
    page.scanned = version
    page.inside = found.inside
    page.imageHashes = [...new Set(found.scan.images.map((usage) => usage.imageHash))]
  }

  imageHashes(): Set<string> {
    return new Set(this.pages.flatMap((page) => page.imageHashes))
  }

  items(): FrameItem[] {
    return this.pages.map(({ node, version }) => ({
      id: node.id,
      name: node.name,
      width: Math.round(node.width),
      height: Math.round(node.height),
      // Where it is on the whole canvas. In a section, x and y count from the section's corner
      x: node.absoluteTransform[0][2],
      y: node.absoluteTransform[1][2],
      layerIndex: layerIndexOf(node),
      canvas: canvasIndexOf(node),
      version
    }))
  }
}

/** Place in the layers panel, from the top. A frame in a section sorts right after the section's own place */
function layerIndexOf(node: SceneNode): number {
  const path: number[] = []
  let at: BaseNode = node
  while (at.parent !== null && at.type !== 'PAGE') {
    const siblings: readonly BaseNode[] = at.parent.children
    path.unshift(siblings.length - 1 - indexById(siblings, at))
    at = at.parent
  }
  return path.reduce((sum, index, depth) => sum + index / 10_000 ** depth, 0)
}

/** The page of the Figma file a layer is on */
export function canvasOf(node: BaseNode): PageNode | null {
  let at: BaseNode | null = node
  while (at !== null && at.type !== 'PAGE') at = at.parent
  return at
}

function canvasIndexOf(node: SceneNode): number {
  const canvas = canvasOf(node)
  return canvas === null ? 0 : indexById(figma.root.children, canvas)
}

function indexById(nodes: readonly BaseNode[], { id }: BaseNode): number {
  return nodes.findIndex((node) => node.id === id)
}
