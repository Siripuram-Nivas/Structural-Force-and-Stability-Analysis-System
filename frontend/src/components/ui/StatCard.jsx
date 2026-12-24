const TONES = {
  neutral: 'text-ink',
  accent: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  gold: 'text-gold',
  silver: 'text-silver',
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'neutral', className = '', mono = true, small = false }) {
  return (
    <div className={`rounded-xl border border-line/40 bg-surface/75 px-3.5 py-3 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[10.5px] font-medium tracking-[0.09em] break-words text-muted uppercase">{label}</p>
        {Icon ? <Icon size={14} className="mt-0.5 shrink-0 text-muted/70" aria-hidden="true" /> : null}
      </div>
      <p className={`${mono ? 'mono' : ''} ${small ? 'text-[18px]' : 'text-[22px]'} mt-1.5 leading-none font-medium break-words ${TONES[tone] || TONES.neutral}`}>
        {value}
      </p>
      {hint ? <p className="mt-1.5 text-[10.5px] leading-snug break-words text-muted">{hint}</p> : null}
    </div>
  )
}

export function MetricRow({ items = [], className = '' }) {
  return (
    <dl className={`grid gap-x-4 gap-y-2 sm:grid-cols-2 ${className}`}>
      {items.map((item, index) => (
        <div key={`${item.label}-${index}`} className="flex items-baseline justify-between gap-3 border-b border-line/20 pb-1.5">
          <dt className="text-[11.5px] text-muted">{item.label}</dt>
          <dd className={`mono text-right text-[12px] ${TONES[item.tone] || 'text-ink'}`}>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
