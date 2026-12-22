import { useEffect, useRef, useState } from 'react'

export function Field({ label, hint, htmlFor, children, className = '', required = false }) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={htmlFor} className="label mb-1.5">
          {label}
          {required ? <span className="ml-0.5 text-warning">*</span> : null}
        </label>
      ) : null}
      {children}
      {hint ? <p className="mt-1 text-[10.5px] leading-relaxed text-muted/85">{hint}</p> : null}
    </div>
  )
}

/**
 * Numeric input that tolerates intermediate text ("-", "1.", "1e-") while editing
 * and only emits a finite number (or '' when empty).
 */
export function NumericInput({ value, onChange, className = 'input', ...props }) {
  const toText = (input) => (input === null || input === undefined || input === '' ? '' : String(input))
  const [text, setText] = useState(() => toText(value))
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setText(toText(value))
  }, [value])

  const handleChange = (event) => {
    const raw = event.target.value.replace(/,/g, '.')
    setText(raw)
    if (raw.trim() === '') {
      onChange('')
      return
    }
    if (raw === '-' || raw === '+' || raw === '.' || raw === '-.' || raw === '+.') return
    const number = Number(raw)
    if (Number.isFinite(number)) onChange(number)
  }

  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      className={className}
      value={text}
      onChange={handleChange}
      onFocus={(event) => {
        focused.current = true
        props.onFocus?.(event)
      }}
      onBlur={(event) => {
        focused.current = false
        setText(toText(value))
        props.onBlur?.(event)
      }}
    />
  )
}

export function NumberField({ label, value, onChange, unit, hint, className = '', inputClassName = 'input', id, ...props }) {
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <div className="relative">
        <NumericInput
          id={id}
          value={value}
          onChange={onChange}
          className={`${inputClassName} ${unit ? 'pr-9' : ''}`}
          {...props}
        />
        {unit ? (
          <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[10.5px] text-muted">
            {unit}
          </span>
        ) : null}
      </div>
    </Field>
  )
}

export function TextField({ label, value, onChange, hint, className = '', inputClassName = 'input', id, ...props }) {
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <input
        id={id}
        type="text"
        className={inputClassName}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    </Field>
  )
}

export function TextAreaField({ label, value, onChange, hint, className = '', inputClassName = 'input min-h-[68px] resize-y', id, ...props }) {
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <textarea
        id={id}
        className={inputClassName}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    </Field>
  )
}

export function SelectField({ label, value, onChange, options = [], hint, className = '', inputClassName = 'input', id, ...props }) {
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <select id={id} className={inputClassName} value={value ?? ''} onChange={(event) => onChange(event.target.value)} {...props}>
        {options.map((option) => {
          const normalized = typeof option === 'object' ? option : { value: option, label: String(option) }
          return (
            <option key={normalized.value} value={normalized.value}>
              {normalized.label}
            </option>
          )
        })}
      </select>
    </Field>
  )
}
