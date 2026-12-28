import { ComponentChildren, JSX } from 'preact'

/** The icons Figma's own set does not have. The others come from @create-figma-plugin/ui */
function Drawn({ children }: { children: ComponentChildren }): JSX.Element {
  return (
    <svg
      width="16"
      height="16"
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

export function SharpIcon(): JSX.Element {
  return (
    <Drawn>
      <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z" />
    </Drawn>
  )
}

export function BalancedIcon(): JSX.Element {
  return (
    <Drawn>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 010 18z" fill="currentColor" stroke="none" />
    </Drawn>
  )
}

export function SmallestIcon(): JSX.Element {
  return (
    <Drawn>
      <path d="M5 6l7 3 7-3" />
      <path d="M5 18l7-3 7 3" />
    </Drawn>
  )
}

export function TargetIcon(): JSX.Element {
  return (
    <Drawn>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </Drawn>
  )
}

export function ListIcon(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-linecap="round">
      <path d="M5.5 4.5h5M5.5 8h5M5.5 11.5h5" />
    </svg>
  )
}

export function GripIcon(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      {[4, 8, 12].map((y) => (
        <g key={y}>
          <circle cx="6" cy={y} r="1" />
          <circle cx="10" cy={y} r="1" />
        </g>
      ))}
    </svg>
  )
}

export function GridIcon(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      <rect x="3" y="3" width="4" height="4" rx="1" />
      <rect x="9" y="3" width="4" height="4" rx="1" />
      <rect x="3" y="9" width="4" height="4" rx="1" />
      <rect x="9" y="9" width="4" height="4" rx="1" />
    </svg>
  )
}

/** A cover with two pages behind it, for a list without pages */
export function PagesPicture(): JSX.Element {
  const lines = (x: number, y: number, widths: readonly number[]): JSX.Element[] =>
    widths.map((width, index) => (
      <rect key={index} x={x} y={y + index * 7} width={width} height="3" fill="#c9ced6" />
    ))
  return (
    <svg width="166" height="110" viewBox="0 0 166 110" aria-hidden="true">
      <g opacity="0.5">
        <rect x="0" y="9" width="66" height="92" rx="2" fill="#ffffff" />
        <rect x="9" y="20" width="30" height="4" fill="#a8b0bc" />
        {lines(9, 33, [48, 48, 48, 48, 48, 48, 30])}
        <rect x="100" y="9" width="66" height="92" rx="2" fill="#ffffff" />
        <rect x="109" y="20" width="30" height="4" fill="#a8b0bc" />
        {lines(109, 33, [48, 48, 48, 48, 48, 48, 48])}
      </g>
      <rect x="44" y="0" width="78" height="110" rx="3" fill="#ffffff" />
      <path d="M44 3a3 3 0 013-3h72a3 3 0 013 3v62H44z" fill="#7cc4f8" />
      <rect x="54" y="75" width="42" height="5" fill="#c9ced6" />
      <rect x="54" y="86" width="26" height="4" fill="#c9ced6" />
    </svg>
  )
}
