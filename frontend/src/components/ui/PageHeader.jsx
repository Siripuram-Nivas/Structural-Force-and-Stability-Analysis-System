export function PageHeader({ eyebrow, title, description, actions, meta, className = '' }) {
  return (
    <header className={`mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between ${className}`}>
      <div className="min-w-0 max-w-3xl">
        {eyebrow ? <p className="eyebrow mb-1.5">{eyebrow}</p> : null}
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[30px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">{description}</p> : null}
        {meta?.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {meta.map((item, index) =>
              typeof item === 'string' ? (
                <span key={`${item}-${index}`} className="chip border-line/45 bg-elevated/35 text-muted">
                  {item}
                </span>
              ) : (
                <span key={`${item.label}-${index}`} className="chip border-line/45 bg-elevated/35 text-muted">
                  {item.label ? <span className="text-muted/75">{item.label}</span> : null}
                  <span className="mono text-ink/90">{item.value}</span>
                </span>
              ),
            )}
          </div>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export function SectionTitle({ children, hint, actions, icon: Icon, className = '' }) {
  return (
    <div className={`mb-3 flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <div className="flex items-center gap-2">
        {Icon ? <Icon size={14} className="text-accent" aria-hidden="true" /> : null}
        <h2 className="text-[13px] font-semibold tracking-[0.01em] text-ink">{children}</h2>
        {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
    </div>
  )
}
