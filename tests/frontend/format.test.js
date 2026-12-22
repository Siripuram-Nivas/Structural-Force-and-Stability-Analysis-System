import { describe, expect, it } from 'vitest'
import {
  formatComplex,
  formatFixed,
  formatMatrixText,
  formatNumber,
  formatPercent,
  formatResidual,
  formatVector,
  roundTo,
  safeFileName,
  statusLabel,
  statusTone,
  toComplex,
  withMinus,
} from '../../frontend/src/utils/format'

describe('format utilities', () => {
  it('snaps tiny floating point dust to zero and keeps real values', () => {
    expect(formatNumber(0.1 + 0.2 - 0.3)).toBe('0')
    expect(formatNumber(1e-14)).toBe('0')
    expect(formatNumber(0.30000000000000004)).toBe('0.3')
    expect(formatNumber(-0.5)).toBe('−0.5')
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('∞')
  })

  it('uses scientific notation for very small and very large magnitudes', () => {
    expect(formatNumber(1.234e-9)).toMatch(/^1\.234×10\^−9$/)
    expect(formatNumber(2.5e9)).toMatch(/^2\.5×10\^9$/)
    expect(formatResidual(1e-12)).toBe('1.00×10^−12')
    expect(formatResidual(-2.5e-9)).toBe('−2.50×10^−9')
    expect(formatResidual(0)).toBe('0')
    expect(formatResidual(undefined)).toBe('—')
    expect(formatResidual(0.25)).toBe('0.25')
  })

  it('formats fixed decimals, percentages and typographic minus signs', () => {
    expect(formatFixed(3.14159, 2)).toBe('3.14')
    expect(formatFixed(-2, 3)).toBe('−2.000')
    expect(formatFixed(null)).toBe('—')
    expect(formatPercent(0.125, 1)).toBe('12.5%')
    expect(formatPercent(-0.5, 0)).toBe('−50%')
    expect(withMinus('-1')).toBe('−1')
    expect(roundTo(0.30000000000000004, 6)).toBe(0.3)
    expect(roundTo(1 / 3, 1)).toBe(0.3)
  })

  it('formats real and complex numbers in textbook notation', () => {
    expect(formatComplex(3)).toBe('3')
    expect(formatComplex({ re: 2, im: 3 })).toBe('2 + 3i')
    expect(formatComplex({ re: 2, im: -3 })).toBe('2 − 3i')
    expect(formatComplex({ re: 0, im: -1 })).toBe('−i')
    expect(formatComplex({ re: 0, im: 1 })).toBe('i')
    expect(formatComplex({ re: 4, im: 0 })).toBe('4')
    expect(formatComplex({ re: 0, im: 0 })).toBe('0')
    expect(formatComplex({ re: 1.5, im: 2 }, { digits: 2, compact: true })).toBe('1.5+2i')
    expect(toComplex(5)).toEqual({ re: 5, im: 0 })
    expect(toComplex({ re: '2', im: '-1' })).toEqual({ re: 2, im: -1 })
  })

  it('renders vectors and matrices consistently', () => {
    expect(formatVector([1, 2, 3])).toBe('(1, 2, 3)')
    expect(formatVector([{ re: 1, im: 1 }, { re: 0, im: -1 }], { complex: true })).toBe('(1+i, −i)')
    expect(formatVector(null)).toBe('—')
    expect(formatMatrixText([[1, 2], [3, 4]])).toBe('[1, 2]\n[3, 4]')
  })

  it('maps machine statuses to human labels and tones', () => {
    expect(statusLabel('determinate')).toBe('Statically determinate')
    expect(statusLabel('not_converged')).toBe('Not converged')
    expect(statusLabel('')).toBe('—')
    expect(statusTone('verified')).toBe('success')
    expect(statusTone('determinate')).toBe('success')
    expect(statusTone('indeterminate')).toBe('gold')
    expect(statusTone('unstable')).toBe('warning')
    expect(statusTone('failed')).toBe('warning')
    expect(statusTone('unknown-state')).toBe('neutral')
  })

  it('builds safe filenames for report exports', () => {
    expect(safeFileName('Triangle Truss — 10 kN!')).toBe('triangle-truss-10-kn')
    expect(safeFileName('   ')).toBe('structura')
    expect(safeFileName('Warren Bridge', 'fallback')).toBe('warren-bridge')
  })
})
