import { Loader2 } from 'lucide-react'

export function Spinner({ size = 16, className = '' }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} aria-hidden="true" />
}

export function LoadingBlock({ label = 'Computing…', className = '', rows = 3 }) {
  return (
    <div className={`rounded-xl border border-line/35 bg-bg/20 px-4 py-5 ${className}`}>
      <div className="mb-3 flex items-center gap-2 text-[12px] text-muted">
        <Spinner size={14} className="text-accent" />
        <span>{label}</span>
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="skel h-3" style={{ width: `${92 - index * 14}%` }} />
        ))}
      </div>
    </div>
  )
}

export function InlineLoading({ label = 'Working…' }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
      <Spinner size={12} /> {label}
    </span>
  )
}
