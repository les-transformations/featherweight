import { JSX } from 'preact'

type GlyphProps = { size?: number }

function Glyph({ size = 12, children }: GlyphProps & { children: JSX.Element }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      {children}
    </svg>
  )
}

export function ChevronGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <path d="M9 6l6 6-6 6" />
    </Glyph>
  )
}

export function ImageGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <g>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="M21 15l-5-5L5 21" />
      </g>
    </Glyph>
  )
}

export function SparkleGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" />
    </Glyph>
  )
}

export function BalanceGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <g>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 010 18z" fill="currentColor" stroke="none" />
      </g>
    </Glyph>
  )
}

export function CompressGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <g>
        <path d="M5 6l7 3 7-3" />
        <path d="M5 18l7-3 7 3" />
      </g>
    </Glyph>
  )
}

export function ResetGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <g>
        <path d="M3 4v6h6" />
        <path d="M5.5 15a8 8 0 1 0 1.9-8.3L3 10" />
      </g>
    </Glyph>
  )
}

export function TargetGlyph({ size }: GlyphProps = {}): JSX.Element {
  return (
    <Glyph size={size}>
      <g>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      </g>
    </Glyph>
  )
}
