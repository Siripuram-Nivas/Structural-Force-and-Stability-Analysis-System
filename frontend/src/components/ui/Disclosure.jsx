import { ChevronRight } from 'lucide-react'

export function Disclosure({ title, subtitle, children, defaultOpen = false, className = '', right, icon: Icon }) {
  return (
    <details className={`group rounded-xl border border-line/40 bg-bg/25 ${className}`} open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRight size={14} className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden="true" />
          {Icon ? <Icon size={14} className="shrink-0 text-accent" aria-hidden="true" /> : null}
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-medium text-ink">{title}</span>
            {subtitle ? <span className="block truncate text-[10.5px] text-muted">{subtitle}</span> : null}
          </span>
        </span>
        {right ? <span className="shrink-0">{right}</span> : null}
      </summary>
      <div className="border-t border-line/25 px-3.5 py-3">{children}</div>
    </details>
  )
}
