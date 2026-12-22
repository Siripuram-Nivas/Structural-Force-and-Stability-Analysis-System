import { Badge } from './Badge'

const FAILED_STATUSES = ['failed', 'invalid', 'error', 'diverged']

/** Extract the verification block from either a bare block or a wrapped result. */
function blockOf(source) {
  if (source.verification && typeof source.verification === 'object') return source.verification
  return source
}

/**
 * Resolve the verification flag from any of the shapes the engine returns:
 *   { verified, checks, … }                 — a verification block
 *   { verification: { verified, … }, … }    — an endpoint result
 *   { verified: true, … }                   — compare / iterative entries
 *   { status: "verified" | "failed" }
 *
 * Success is granted only when the backend explicitly reports `verified: true`
 * AND no listed check has `passed: false`. `null` means "not verified" (never
 * claim success when the flag is unknown).
 */
export function verificationFlag(source) {
  if (!source || typeof source !== 'object') return null
  const block = blockOf(source)
  let flag = null

  if (typeof block.verified === 'boolean') {
    flag = block.verified
  } else if (typeof source.verified === 'boolean') {
    flag = source.verified
  } else {
    const status =
      typeof source.status === 'string' ? source.status : block !== source && typeof block.status === 'string' ? block.status : null
    if (status === 'verified') flag = true
    else if (FAILED_STATUSES.includes(status)) flag = false
  }

  // Defensive honesty rule: a failed check always defeats a success flag.
  if (flag === true && Array.isArray(block.checks) && block.checks.some((check) => check && check.passed === false)) {
    return false
  }
  return flag
}

export function VerificationBadge({ source, verified, label, className = '' }) {
  const flag = typeof verified === 'boolean' ? verified : verificationFlag(source)
  if (flag === true) {
    return (
      <Badge tone="success" dot className={className} title="Independent numerical verification passed">
        {label || 'Verified'}
      </Badge>
    )
  }
  if (flag === false) {
    return (
      <Badge tone="warning" dot className={className} title="Independent numerical verification failed">
        {label || 'Verification failed'}
      </Badge>
    )
  }
  return (
    <Badge tone="neutral" dot className={className} title="No independent verification was returned">
      {label || 'Not verified'}
    </Badge>
  )
}
