import {
  IconCheck16,
  IconChevronDown16,
  IconChevronRight16,
  IconNavigateBack24
} from '@create-figma-plugin/ui'
import { ComponentChildren, JSX } from 'preact'
import { useEffect, useRef } from 'preact/hooks'

import { t } from '../lib/i18n'

type ButtonProps = {
  kind?: 'primary' | 'secondary' | 'quiet'
  icon?: JSX.Element
  disabled?: boolean
  wide?: boolean
  danger?: boolean
  onClick: () => void
  children: ComponentChildren
}

export function Button({
  kind = 'secondary',
  icon,
  disabled,
  wide,
  danger,
  onClick,
  children
}: ButtonProps): JSX.Element {
  const names = ['button', `button-${kind}`]
  if (wide) names.push('button-wide')
  if (danger) names.push('button-danger')
  return (
    <button type="button" class={names.join(' ')} disabled={disabled} onClick={onClick}>
      {icon}
      <span class="cut">{children}</span>
    </button>
  )
}

/** A link inside the text of a screen */
export function LinkButton({
  disabled,
  danger,
  onClick,
  children
}: Pick<ButtonProps, 'disabled' | 'danger' | 'onClick' | 'children'>): JSX.Element {
  return (
    <button
      type="button"
      class={`link${danger ? ' link-danger' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label,
  disabled,
  onClick,
  children
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: JSX.Element
}): JSX.Element {
  return (
    <button
      type="button"
      class="icon-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export type Ticked = boolean | 'some'

function Box({ ticked }: { ticked: Ticked }): JSX.Element {
  return (
    <span class={`box${ticked === false ? '' : ' box-on'}`}>
      {ticked === true ? <IconCheck16 /> : ticked === 'some' ? <span class="box-dash" /> : null}
    </span>
  )
}

export function Checkbox({
  ticked,
  label,
  disabled,
  onChange
}: {
  ticked: Ticked
  label: string
  disabled?: boolean
  onChange: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="checkbox"
      class="checkbox"
      aria-checked={ticked === 'some' ? 'mixed' : ticked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onChange}
    >
      <Box ticked={ticked} />
    </button>
  )
}

/** A setting that is on or off, with a line that says what it does */
export function Option({
  ticked,
  label,
  help,
  disabled,
  onChange
}: {
  ticked: boolean
  label: string
  help?: string
  disabled?: boolean
  onChange: (ticked: boolean) => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="checkbox"
      class="option"
      aria-checked={ticked}
      disabled={disabled}
      onClick={() => onChange(!ticked)}
    >
      <Box ticked={ticked} />
      <span class="option-text">
        <span>{label}</span>
        {help === undefined ? null : <span class="option-help">{help}</span>}
      </span>
    </button>
  )
}

/** A slider over a list of choices */
export function Slider<T extends number>({
  label,
  value,
  choices,
  show,
  disabled,
  onPick,
  children
}: {
  label: string
  value: T
  choices: readonly T[]
  show: (value: T) => string
  disabled?: boolean
  onPick: (value: T) => void
  children?: ComponentChildren
}): JSX.Element {
  const last = Math.max(1, choices.length - 1)
  const index = Math.max(0, choices.indexOf(value))

  return (
    <div class={`slider${disabled ? ' slider-off' : ''}`}>
      <label>
        <span class="slider-top">
          <span>{label}</span>
          <span>{show(value)}</span>
        </span>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={index}
          disabled={disabled}
          aria-valuetext={show(value)}
          style={`--filled: ${(index / last) * 100}%`}
          onInput={(event) => {
            const picked = choices[Number(event.currentTarget.value)]
            if (picked !== undefined && picked !== value) onPick(picked)
          }}
        />
      </label>
      {children === undefined ? null : <p class="note">{children}</p>}
    </div>
  )
}

export function Field({
  label,
  value,
  placeholder,
  ending,
  onInput,
  onLeave
}: {
  label: string
  value: string
  placeholder?: string
  ending?: string
  onInput: (value: string) => void
  onLeave?: () => void
}): JSX.Element {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      <span class="field-box">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          spellcheck={false}
          onInput={(event) => onInput(event.currentTarget.value)}
          onBlur={onLeave}
        />
        {ending === undefined ? null : <span class="field-ending">{ending}</span>}
      </span>
    </label>
  )
}

/** One line of a list of settings. With something inside it opens in place, without it leads to another screen */
export function Line({
  icon,
  title,
  summary,
  warn,
  open,
  onClick,
  children
}: {
  icon: JSX.Element
  title: string
  summary?: string
  warn?: boolean
  open?: boolean
  onClick: () => void
  children?: ComponentChildren
}): JSX.Element {
  return (
    <div class="line">
      <button type="button" class="line-head" aria-expanded={open} onClick={onClick}>
        <span class="line-icon">{icon}</span>
        <span class="strong">{title}</span>
        <span class={`line-summary cut${warn ? ' warn' : ''}`}>{summary}</span>
        <span class="line-chevron">{open ? <IconChevronDown16 /> : <IconChevronRight16 />}</span>
      </button>
      {open ? <div class="line-body">{children}</div> : null}
    </div>
  )
}

/** A reason with a number, that shows the layers behind it in Figma */
export function ReasonRow({
  reason,
  detail,
  count,
  onClick
}: {
  reason: string
  detail?: string
  count: number
  onClick: () => void
}): JSX.Element {
  return (
    <button type="button" class="reason" title={t('reason.show')} onClick={onClick}>
      <span class="reason-text">
        <span>{reason}</span>
        {detail === undefined ? null : <span class="soft">{detail}</span>}
      </span>
      <span class="soft">{count}</span>
      <IconChevronRight16 />
    </button>
  )
}

export function Footer({ children }: { children: ComponentChildren }): JSX.Element {
  return <div class="footer">{children}</div>
}

/** A screen behind a link, with a way back */
export function Behind({
  title,
  onBack,
  children
}: {
  title: string
  onBack: () => void
  children: ComponentChildren
}): JSX.Element {
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => back.current?.focus({ preventScroll: true }), [])

  return (
    <div class="step">
      <div class="behind-head">
        <button
          ref={back}
          type="button"
          class="icon-button"
          aria-label={t('app.back')}
          onClick={onBack}
        >
          <IconNavigateBack24 />
        </button>
        <span class="strong cut">{title}</span>
      </div>
      <div class="scroll body">{children}</div>
    </div>
  )
}
