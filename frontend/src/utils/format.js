/**
 * Display formatting helpers. All numeric display in STRUCTURA goes through these
 * so that snapshots, tables and exported reports stay consistent.
 */

const MINUS = '\u2212'

/** Replace an ASCII hyphen-minus with a typographic minus for display. */
export function withMinus(text) {
  return String(text).replace(/^-/, MINUS).replace(/e-/, `e${MINUS}`)
}

function powerOfTen(exponent) {
  const value = Number(exponent)
  return `×10^${value < 0 ? MINUS : ''}${Math.abs(value)}`
}

/** Round to a fixed number of significant digits (avoids 0.30000000000000004). */
export function roundTo(value, digits = 6) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value
  if (value === 0) return 0
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor
}

/**
 * Human-friendly number formatting.
 * - |x| < 5e-13 → "0"
 * - very large / very small → scientific notation with 3 decimals
 * - otherwise fixed decimals with trailing zeros removed
 */
export function formatNumber(value, { digits = 6, trim = true } = {}) {
  if (value === null || value === undefined || value === '') return '—'
  const number = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(number)) return 'NaN'
  if (!Number.isFinite(number)) return number > 0 ? '∞' : `${MINUS}∞`
  if (Math.abs(number) < 5e-13) return '0'
  const abs = Math.abs(number)
  if (abs >= 1e7 || abs < 1e-5) {
    const [mantissa, exponent] = number.toExponential(3).split('e')
    const cleanMantissa = trim ? mantissa.replace(/\.?0+$/, '') : mantissa
    return `${withMinus(cleanMantissa)}${powerOfTen(exponent)}`
  }
  let text = number.toFixed(digits)
  if (trim && text.includes('.')) text = text.replace(/\.?0+$/, '')
  if (text === '-0') text = '0'
  return withMinus(text)
}

/** Scientific notation for residuals and bounds, e.g. 4.81×10^-11. */
export function formatResidual(value) {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (Number.isNaN(number)) return 'NaN'
  if (!Number.isFinite(number)) return number > 0 ? '∞' : `${MINUS}∞`
  if (number === 0) return '0'
  if (Math.abs(number) < 1e-4) {
    const [mantissa, exponent] = number.toExponential(2).split('e')
    return `${withMinus(mantissa)}${powerOfTen(exponent)}`
  }
  return formatNumber(number, { digits: 5 })
}

/** Compact fixed-decimal display for coordinates, angles and metrics. */
export function formatFixed(value, digits = 2) {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return formatNumber(number)
  return withMinus(number.toFixed(digits))
}

export function formatPercent(value, digits = 1) {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return formatNumber(number)
  return `${withMinus((number * 100).toFixed(digits))}%`
}

/** Normalise a complex number given either as a number or as {re, im}. */
export function toComplex(value) {
  if (value && typeof value === 'object') {
    return { re: Number(value.re ?? 0), im: Number(value.im ?? 0) }
  }
  return { re: Number(value ?? 0), im: 0 }
}

/** Format a complex number: 3, 0.5 − 0.5i, i, −i, 1 + i. */
export function formatComplex(value, { digits = 6, compact = false } = {}) {
  const { re, im } = toComplex(value)
  const reZero = Math.abs(re) < 5e-13
  const imZero = Math.abs(im) < 5e-13
  const reText = formatNumber(re, { digits })
  const imAbsText = formatNumber(Math.abs(im), { digits })

  if (reZero && imZero) return '0'
  if (imZero) return reText
  const unitImag = Math.abs(Math.abs(im) - 1) < 5e-13
  const imText = unitImag ? '' : imAbsText
  if (reZero) return `${im < 0 ? MINUS : ''}${imText}i`
  const sign = im < 0 ? MINUS : '+'
  const spacer = compact ? '' : ' '
  return `${reText}${spacer}${sign}${spacer}${imText}i`
}

/** Truthiness of the imaginary part (used to choose real vs complex tables). */
export function isRealNumber(value, tol = 1e-9) {
  return Math.abs(toComplex(value).im) <= tol
}

/** Format a vector of numbers or complex numbers as (a, b, c). */
export function formatVector(values, { digits = 5, complex = false } = {}) {
  if (!Array.isArray(values)) return '—'
  const items = values.map((v) =>
    complex ? formatComplex(v, { digits, compact: true }) : formatNumber(v, { digits }),
  )
  return `(${items.join(', ')})`
}

/** Show a matrix inline for exported text / tooltips. */
export function formatMatrixText(matrix, { digits = 5 } = {}) {
  if (!Array.isArray(matrix)) return ''
  return matrix
    .map((row) => `[${row.map((v) => formatNumber(v, { digits })).join(', ')}]`)
    .join('\n')
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Turn machine status strings into readable labels. */
export const STATUS_LABELS = {
  determinate: 'Statically determinate',
  indeterminate: 'Statically indeterminate',
  unstable: 'Unstable mechanism',
  inconsistent: 'Inconsistent / no solution',
  invalid: 'Invalid structure',
  verified: 'Verified',
  unique: 'Unique solution',
  underdetermined: 'Under-determined',
  converged: 'Converged',
  not_converged: 'Not converged',
  diverged: 'Diverged',
  failed: 'Verification failed',
  error: 'Error',
  ok: 'OK',
}

export function statusLabel(status) {
  if (!status) return '—'
  return STATUS_LABELS[status] || String(status).replace(/_/g, ' ')
}

/**
 * Tone used by badges and banners. `success` is reserved for verified results and
 * stable, solved structures; `warning` marks failures, instabilities and invalid input.
 */
export function statusTone(status) {
  switch (status) {
    case 'verified':
    case 'determinate':
    case 'unique':
    case 'converged':
    case 'ok':
      return 'success'
    case 'indeterminate':
    case 'underdetermined':
    case 'not_converged':
      return 'gold'
    case 'unstable':
      return 'warning'
    case 'failed':
    case 'error':
    case 'inconsistent':
    case 'invalid':
    case 'diverged':
      return 'warning'
    default:
      return 'neutral'
  }
}

/** Trigger a client-side file download. */
export function downloadTextFile(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Give the browser a tick to start the download before releasing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function safeFileName(name, fallback = 'structura') {
  const base = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || fallback
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}
