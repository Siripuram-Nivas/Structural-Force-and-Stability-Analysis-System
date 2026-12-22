import { AlertTriangle, RefreshCw } from 'lucide-react'

export function ErrorBanner({ error, title, onRetry, className = '' }) {
  if (!error) return null
  const code = error.code || error.name
  const message = error.message || 'Something went wrong.'
  const details = error.details && Object.keys(error.details).length ? error.details : null
  return (
    <div className={`rounded-xl border border-warning/45 bg-warning/[0.07] px-3.5 py-3 ${className}`} role="alert">
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[12.5px] font-semibold text-warning">{title || 'Request rejected'}</p>
            {code ? <span className="chip border-warning/40 bg-warning/10 font-mono text-[10px] text-warning">{code}</span> : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink/90">{message}</p>
          {details ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] text-warning/90">Technical details</summary>
              <pre className="mono mt-1 max-h-40 overflow-auto rounded-lg border border-warning/20 bg-bg/45 p-2 text-[10.5px] leading-relaxed text-muted">
                {JSON.stringify(details, null, 2)}
              </pre>
            </details>
          ) : null}
        </div>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="btn btn-sm border-warning/35 text-warning hover:bg-warning/10">
            <RefreshCw size={12} /> Retry
          </button>
        ) : null}
      </div>
    </div>
  )
}
