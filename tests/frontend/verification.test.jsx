import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { VerificationBadge, verificationFlag } from '../../frontend/src/components/ui/VerificationBadge'
import { VerificationPanel } from '../../frontend/src/components/ui/VerificationPanel'

const passingChecks = [
  { name: 'Residual ‖Ax − b‖∞', value: 4.81e-11, bound: 2.53e-7, passed: true, detail: 'Relative residual below tolerance.' },
  { name: 'Agreement with NumPy', value: 3.33e-11, bound: 6.0e-6, passed: true },
]

const failingChecks = [
  { name: 'Residual ‖Ax − b‖∞', value: 0.25, bound: 2.53e-7, passed: false, detail: 'Residual exceeds the tolerance.' },
]

describe('verificationFlag', () => {
  it('reads the flag from bare blocks, wrapped results and statuses', () => {
    expect(verificationFlag({ verified: true })).toBe(true)
    expect(verificationFlag({ verified: false })).toBe(false)
    expect(verificationFlag({ verification: { verified: true } })).toBe(true)
    expect(verificationFlag({ verification: { verified: false } })).toBe(false)
    expect(verificationFlag({ status: 'verified' })).toBe(true)
    expect(verificationFlag({ status: 'failed' })).toBe(false)
    expect(verificationFlag({ status: 'invalid' })).toBe(false)
    expect(verificationFlag({ status: 'error' })).toBe(false)
    expect(verificationFlag({ status: 'diverged' })).toBe(false)
    expect(verificationFlag({ verification: { status: 'failed' } })).toBe(false)
  })

  it('stays neutral when the result does not explicitly claim verification', () => {
    expect(verificationFlag(null)).toBeNull()
    expect(verificationFlag(undefined)).toBeNull()
    expect(verificationFlag({})).toBeNull()
    // A structural classification is not a verification result.
    expect(verificationFlag({ status: 'determinate', verified_members: 3 })).toBeNull()
    expect(verificationFlag({ status: 'ok' })).toBeNull()
    expect(verificationFlag({ status: 'indeterminate' })).toBeNull()
  })

  it('never returns true when any listed check failed, even if verified is true', () => {
    expect(verificationFlag({ verified: true, checks: passingChecks })).toBe(true)
    expect(verificationFlag({ verified: true, checks: [...passingChecks, failingChecks[0]] })).toBe(false)
    expect(verificationFlag({ verification: { verified: true, checks: failingChecks } })).toBe(false)
    // Malformed check entries are ignored rather than treated as failures.
    expect(verificationFlag({ verified: true, checks: [null, { name: 'no boolean' }] })).toBe(true)
  })
})

describe('<VerificationBadge />', () => {
  it('shows a success badge only for explicit success', () => {
    const { container } = render(<VerificationBadge source={{ verification: { verified: true, checks: passingChecks } }} />)
    const badge = screen.getByText('Verified')
    expect(badge).toBeInTheDocument()
    expect(badge).toHaveAttribute('title', 'Independent numerical verification passed')
    expect(badge.className).toContain('text-success')
    expect(container.textContent).not.toContain('failed')
  })

  it('shows a warning badge for failed verification', () => {
    render(<VerificationBadge source={{ verification: { verified: false, checks: failingChecks } }} />)
    const badge = screen.getByText('Verification failed')
    expect(badge.className).toContain('text-warning')
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })

  it('stays neutral when verification is unknown or missing', () => {
    const { container } = render(<VerificationBadge source={{ status: 'determinate' }} />)
    const badge = screen.getByText('Not verified')
    expect(badge.className).toContain('text-muted')
    expect(badge.className).not.toContain('text-success')
    expect(container.textContent).not.toContain('Verified')
  })

  it('accepts an explicit verified prop and custom labels', () => {
    const { container, rerender } = render(<VerificationBadge verified label="A⁺ verified" />)
    expect(screen.getByText('A⁺ verified').className).toContain('text-success')
    rerender(<VerificationBadge verified={false} label="A⁺ not verified" />)
    expect(screen.getByText('A⁺ not verified').className).toContain('text-warning')
    rerender(<VerificationBadge verified={null} />)
    expect(container.textContent).toContain('Not verified')
  })
})

describe('<VerificationPanel />', () => {
  it('renders every passing check with its residual bound and a verified badge', () => {
    render(
      <VerificationPanel
        title="Independent SVD verification"
        source={{ verification: { verified: true, checks: passingChecks, residual_inf: 4.81e-11, tolerance: 1e-8 } }}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Independent SVD verification' })).toBeInTheDocument()
    expect(screen.getByText('2/2 checks')).toBeInTheDocument()
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('Residual ‖Ax − b‖∞')).toBeInTheDocument()
    expect(screen.getByText('Agreement with NumPy')).toBeInTheDocument()
    expect(screen.getAllByText('4.81×10^−11').length).toBeGreaterThanOrEqual(1)
  })

  it('marks the panel as failed when the backend reports failed verification', () => {
    const { container } = render(
      <VerificationPanel source={{ verified: false, checks: [{ name: 'Check A', passed: true }, failingChecks[0]] }} title="Compare" />,
    )
    expect(screen.getByText('Verification failed')).toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
    expect(screen.getByText('1/2 checks')).toBeInTheDocument()
    expect(screen.getByText('Residual exceeds the tolerance.')).toBeInTheDocument()
    expect(container.firstChild.className).toContain('border-warning')
  })

  it('downgrades to failed when verified is true but one check failed', () => {
    render(<VerificationPanel source={{ verification: { verified: true, checks: [...passingChecks, failingChecks[0]] } }} />)
    expect(screen.getByText('Verification failed')).toBeInTheDocument()
    expect(screen.queryByText('Verified')).not.toBeInTheDocument()
  })

  it('falls back to a neutral message when no verification data or checks exist', () => {
    const { container, rerender } = render(<VerificationPanel source={{ message: 'No verification block returned.' }} />)
    expect(screen.getByText('Not verified')).toBeInTheDocument()
    expect(screen.getByText('No verification block returned.')).toBeInTheDocument()
    expect(container.innerHTML).not.toContain('text-success')

    rerender(<VerificationPanel source={null} />)
    expect(screen.getByText(/Treat the numbers as unverified/)).toBeInTheDocument()
    expect(screen.getByText('Not verified')).toBeInTheDocument()
  })
})
