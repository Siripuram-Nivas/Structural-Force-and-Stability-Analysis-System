import { Inbox } from 'lucide-react'

export function EmptyState({ icon: Icon = Inbox, title, description, action, className = '', compact = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-line/45 bg-bg/20 text-center ${
        compact ? 'px-4 py-6' : 'px-6 py-12'
      } ${className}`}
    >
      <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl border border-line/45 bg-elevated/35 text-muted">
        <Icon size={18} aria-hidden="true" />
      </span>
      <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
