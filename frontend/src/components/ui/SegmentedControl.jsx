export function SegmentedControl({ options = [], value, onChange, className = '', ariaLabel = 'View' }) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line/40 bg-bg/35 p-1 ${className}`}
    >
      {options.map((option) => {
        const active = option.id === value
        const Icon = option.icon
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={`tab ${active ? 'tab-active' : ''} ${option.className || ''}`}
            title={option.title || option.label}
          >
            {Icon ? <Icon size={14} aria-hidden="true" /> : null}
            <span>{option.label}</span>
            {option.badge !== undefined ? (
              <span className="mono rounded-full bg-bg/60 px-1.5 py-0.5 text-[9.5px] text-muted">{option.badge}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
