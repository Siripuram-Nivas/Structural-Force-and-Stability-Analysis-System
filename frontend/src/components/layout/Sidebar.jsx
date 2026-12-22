import { NavLink } from 'react-router-dom'
import { PanelLeftClose, X } from 'lucide-react'
import { NAV_GROUPS } from '../../config/navigation'
import { useBackendHealth } from '../../hooks/useBackendHealth'

function BrandMark() {
  return (
    <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#302522" stroke="#62534E" strokeWidth="1" />
      <path
        d="M7 31 L33 31 M20 8 L8 31 M20 8 L32 31 M20 8 L20 31 M8 31 L20 20 L32 31"
        fill="none"
        stroke="#DCD3EB"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="20" cy="8" r="2.4" fill="#9BC9B0" />
      <circle cx="8" cy="31" r="2.4" fill="#D99A91" />
      <circle cx="32" cy="31" r="2.4" fill="#D99A91" />
    </svg>
  )
}

function HealthFooter() {
  const health = useBackendHealth()
  const online = health.status === 'online'
  return (
    <div className="border-t border-line/35 px-3 py-3">
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              online ? 'bg-success shadow-[0_0_0_3px_rgba(155,201,176,0.12)]' : health.status === 'offline' ? 'bg-warning' : 'bg-muted'
            }`}
          />
          {online ? 'API online' : health.status === 'offline' ? 'API offline' : 'Checking API'}
        </span>
        <span className="mono">v{health.data?.version || '1.0.0'}</span>
      </div>
      <p className="mt-1.5 text-[10px] leading-relaxed text-muted/70">
        {online ? `${health.data?.modules_loaded ?? 10} mathematical modules loaded` : 'Start the FastAPI backend on port 8000.'}
      </p>
    </div>
  )
}

export function Sidebar({ open, onClose }) {
  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/55 backdrop-blur-sm transition-opacity lg:hidden ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-line/40 bg-[#261d1a]/97 backdrop-blur-xl transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary navigation"
      >
        <div className="flex items-start justify-between gap-2 px-4 pt-5 pb-4">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <div>
              <p className="font-display text-[15px] leading-none font-semibold tracking-[0.14em] text-ink">STRUCTURA</p>
              <p className="mt-1 text-[9.5px] leading-tight tracking-[0.04em] text-muted">Structural Force &amp; Stability</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn-icon lg:hidden" aria-label="Close navigation">
            <X size={15} />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="mb-1.5 px-2.5 font-mono text-[9px] tracking-[0.18em] text-muted/60 uppercase">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onClose}
                      className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
                      title={item.description}
                    >
                      <Icon size={15} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="mx-3 mb-3 rounded-xl border border-accent/20 bg-accent/[0.045] px-3 py-2.5">
          <p className="font-mono text-[9px] tracking-[0.16em] text-accent/80 uppercase">Verification first</p>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
            Every solver result is cross-checked with NumPy; a green badge means the residual check actually passed.
          </p>
        </div>

        <HealthFooter />
      </aside>
    </>
  )
}
