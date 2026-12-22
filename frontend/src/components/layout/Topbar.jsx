import { Link, useLocation } from 'react-router-dom'
import { DraftingCompass, FileBarChart2, Menu, Redo2, Undo2 } from 'lucide-react'
import { pageTitleFor } from '../../config/navigation'
import { useAnalysisContext } from '../../state/AnalysisContext'
import { useStructure } from '../../state/StructureContext'
import { StatusBadge } from '../ui/Badge'
import { VerificationBadge } from '../ui/VerificationBadge'
import { Spinner } from '../ui/Spinner'

export function Topbar({ onOpenSidebar }) {
  const location = useLocation()
  const { analysis, loading, error } = useAnalysisContext()
  const { structure, counts, canUndo, canRedo, undo, redo } = useStructure()
  const title = pageTitleFor(location.pathname)

  return (
    <header className="sticky top-0 z-30 border-b border-line/35 bg-bg/88 backdrop-blur-xl">
      <div className="flex h-[60px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button type="button" onClick={onOpenSidebar} className="btn-icon lg:hidden" aria-label="Open navigation">
          <Menu size={16} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.16em] text-muted/65 uppercase">
            <span>STRUCTURA</span>
            <span className="text-line">/</span>
            <span className="truncate text-accent/90">{title}</span>
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <p className="max-w-[42vw] truncate text-[13px] font-medium text-ink sm:max-w-none">{structure.name || 'Untitled structure'}</p>
            <span className="mono hidden text-[10px] text-muted sm:inline">
              {counts.nodes}N · {counts.members}M · {counts.supports}S · {counts.loads}L
            </span>
            {analysis?.status ? <StatusBadge status={analysis.status} className="hidden md:inline-flex" /> : null}
            {analysis ? <VerificationBadge source={analysis} className="hidden md:inline-flex" /> : null}
            {loading ? <Spinner size={12} className="text-accent" /> : null}
            {error ? <span className="chip border-warning/40 bg-warning/10 text-[9.5px] text-warning">analysis unavailable</span> : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={undo} disabled={!canUndo} className="btn-icon" title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={14} />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} className="btn-icon" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={14} />
          </button>
          <Link to="/designer" className="btn btn-secondary btn-sm hidden sm:inline-flex" title="Open the structure designer">
            <DraftingCompass size={13} /> Designer
          </Link>
          <Link to="/results" className="btn btn-primary btn-sm" title="Open the full analysis report">
            <FileBarChart2 size={13} /> Report
          </Link>
        </div>
      </div>
    </header>
  )
}
