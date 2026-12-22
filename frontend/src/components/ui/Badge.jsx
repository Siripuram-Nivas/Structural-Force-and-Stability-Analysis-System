import { statusLabel, statusTone } from '../../utils/format'

export const TONE_CLASSES = {
  neutral: 'border-line/55 bg-elevated/40 text-muted',
  accent: 'border-accent/40 bg-accent/10 text-accent',
  success: 'border-success/40 bg-success/10 text-success',
  warning: 'border-warning/45 bg-warning/10 text-warning',
  gold: 'border-gold/40 bg-gold/10 text-gold',
  silver: 'border-silver/35 bg-silver/10 text-silver',
}

export const DOT_CLASSES = {
  neutral: 'bg-muted',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  gold: 'bg-gold',
  silver: 'bg-silver',
}

export function Badge({ tone = 'neutral', dot = false, className = '', title, children }) {
  return (
    <span
      title={title}
      className={`chip ${TONE_CLASSES[tone] || TONE_CLASSES.neutral} ${className}`}
    >
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone] || DOT_CLASSES.neutral}`} /> : null}
      {children}
    </span>
  )
}

export function StatusBadge({ status, label, tone, dot = true, className = '' }) {
  if (!status && !label) return null
  const resolvedTone = tone || statusTone(status)
  return (
    <Badge tone={resolvedTone} dot={dot} className={className}>
      {label || statusLabel(status)}
    </Badge>
  )
}

export function KeyValue({ label, value, mono = true, className = '' }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 border-b border-line/20 py-1.5 last:border-0 ${className}`}>
      <span className="text-[11.5px] text-muted">{label}</span>
      <span className={`${mono ? 'mono' : ''} text-right text-[12.5px] text-ink`}>{value}</span>
    </div>
  )
}
