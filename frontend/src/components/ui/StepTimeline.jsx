import { MatrixView } from './MatrixView'

function StepMatrix({ step }) {
  if (Array.isArray(step?.matrix) && step.matrix.length) {
    return <MatrixView matrix={step.matrix} digits={4} dense className="mt-2" />
  }
  if (Array.isArray(step?.augmented) && step.augmented.length) {
    return <MatrixView matrix={step.augmented} digits={4} dense className="mt-2" caption="Augmented [A | b]" />
  }
  if (Array.isArray(step?.tableau) && step.tableau.length) {
    return <MatrixView matrix={step.tableau} digits={4} dense className="mt-2" />
  }
  if (Array.isArray(step?.L) && Array.isArray(step?.U)) {
    return (
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <MatrixView matrix={step.L} digits={4} dense caption="L" />
        <MatrixView matrix={step.U} digits={4} dense caption="U" />
      </div>
    )
  }
  return null
}

/** A compact, scrollable audit trail of row operations returned by the engine. */
export function StepTimeline({ steps = [], title, emptyText = 'No intermediate steps were returned.', className = '', maxHeight = 'max-h-[460px]' }) {
  if (!steps?.length) {
    return <p className={`text-[11.5px] text-muted ${className}`}>{emptyText}</p>
  }
  return (
    <div className={className}>
      {title ? <p className="mb-2 text-[11px] text-muted">{title}</p> : null}
      <ol className={`relative space-y-2 overflow-y-auto pr-1 ${maxHeight}`}>
        {steps.map((step, index) => (
          <li key={`${step?.type || 'step'}-${index}`} className="relative rounded-lg border border-line/30 bg-bg/30 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono grid h-5 w-5 place-items-center rounded border border-line/45 bg-surface/70 text-[9.5px] text-muted">
                {index + 1}
              </span>
              <span className="chip border-accent/25 bg-accent/5 px-1.5 py-0 text-[9.5px] text-accent">
                {String(step?.type || 'step').replace(/_/g, ' ')}
              </span>
              <span className="text-[11.5px] font-medium text-ink/90">{step?.title || 'Step'}</span>
            </div>
            {step?.detail ? <p className="mt-1 text-[10.5px] leading-relaxed text-muted">{step.detail}</p> : null}
            {step?.row_operation ? (
              <p className="mono mt-1.5 inline-block rounded border border-line/35 bg-surface/50 px-1.5 py-0.5 text-[10px] text-silver">
                {step.row_operation}
              </p>
            ) : null}
            <StepMatrix step={step} />
          </li>
        ))}
      </ol>
    </div>
  )
}
