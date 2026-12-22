import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react'
import { formatResidual } from '../../utils/format'
import { VerificationBadge, verificationFlag } from './VerificationBadge'

function CheckRow({ check }) {
  const passed = check?.passed === true
  return (
    <li className="flex items-start gap-2.5 border-b border-line/20 px-1 py-2 last:border-0">
      {passed ? (
        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <XCircle size={14} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span className="text-[12px] leading-snug text-ink/90">{check?.name || 'Check'}</span>
          {check?.value !== undefined ? (
            <span className="mono shrink-0 text-[11px] text-muted">
              {formatResidual(check.value)}
              {check?.bound !== undefined ? <span className="text-muted/60"> ≤ {formatResidual(check.bound)}</span> : null}
            </span>
          ) : null}
        </div>
        {check?.detail ? <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{check.detail}</p> : null}
      </div>
    </li>
  )
}

/**
 * A consistent verification block for every page. It only turns green when the
 * backend explicitly reports `verified: true`; unknown states stay neutral.
 */
export function VerificationPanel({
  source,
  title = 'Independent verification',
  className = '',
  compact = false,
  maxChecks = 14,
  showSummary = true,
}) {
  const verification =
    source?.verification && typeof source.verification === 'object' ? source.verification : source
  const flag = verificationFlag(source)
  const checks = Array.isArray(verification?.checks) ? verification.checks : []
  const passed = checks.filter((check) => check?.passed).length
  const summaryRows = [
    ['Residual ‖·‖∞', verification?.residual_inf],
    ['Joint residual', verification?.joint_residual_max],
    ['Max relative residual', verification?.max_relative_residual],
    ['Tolerance', verification?.tolerance],
  ].filter(([, value]) => typeof value === 'number')

  const borderTone =
    flag === true ? 'border-success/30' : flag === false ? 'border-warning/40' : 'border-line/40'
  const Icon = flag === true ? ShieldCheck : flag === false ? ShieldAlert : ShieldAlert

  return (
    <section className={`rounded-xl border bg-bg/25 ${borderTone} ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line/25 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Icon
            size={15}
            className={flag === true ? 'text-success' : flag === false ? 'text-warning' : 'text-muted'}
            aria-hidden="true"
          />
          <h3 className="text-[12.5px] font-semibold text-ink">{title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {checks.length ? (
            <span className="mono text-[10.5px] text-muted">
              {passed}/{checks.length} checks
            </span>
          ) : null}
          <VerificationBadge source={source} />
        </div>
      </header>

      <div className="px-3 py-2.5">
        {showSummary && summaryRows.length ? (
          <dl className="mb-2 grid grid-cols-2 gap-x-4 gap-y-1">
            {summaryRows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-2">
                <dt className="text-[10.5px] text-muted">{label}</dt>
                <dd className="mono text-[11px] text-ink/90">{formatResidual(value)}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {checks.length ? (
          <ul className={`${compact ? 'max-h-52' : 'max-h-[420px]'} overflow-y-auto pr-1`}>
            {checks.slice(0, maxChecks).map((check, index) => (
              <CheckRow key={`${check?.name || 'check'}-${index}`} check={check} />
            ))}
          </ul>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-muted">
            {verification?.message ||
              verification?.note ||
              'No independent verification was returned for this result. Treat the numbers as unverified.'}
          </p>
        )}

        {checks.length > maxChecks ? (
          <p className="mt-1.5 text-[10.5px] text-muted">+ {checks.length - maxChecks} further check(s) not shown.</p>
        ) : null}

        {verification?.message && checks.length ? (
          <p className="mt-2 border-t border-line/20 pt-2 text-[11px] leading-relaxed text-muted">
            {verification.message}
          </p>
        ) : null}
      </div>
    </section>
  )
}
