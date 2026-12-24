import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  Compass,
  DraftingCompass,
  FileBarChart2,
  FolderOpen,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Triangle,
} from 'lucide-react'
import api from '../services/api'
import { useAnalysisContext } from '../state/AnalysisContext'
import { useStructure } from '../state/StructureContext'
import { useToast } from '../state/ToastContext'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Badge, StatusBadge } from '../components/ui/Badge'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock, Spinner } from '../components/ui/Spinner'
import { TrussThumbnail } from '../components/truss/TrussThumbnail'
import { formatFixed, formatResidual } from '../utils/format'

const PAGE_ROUTES = {
  'Dashboard': '/',
  'Structure Designer': '/designer',
  'Loads & Forces': '/loads',
  'Results & Reports': '/results',
  'Matrix Laboratory': '/matrix',
  'Equation Solver': '/solver',
  'Linear Transformations': '/transformations',
  'Eigenvalue Analysis': '/eigen',
  'Polynomial Analysis': '/polynomial',
  'Reciprocal Equations': '/reciprocal',
  'SVD Studio': '/svd',
  'Syllabus Mapping': '/syllabus',
}

export function DashboardPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { analysis, loading: analysing, error: analysisError } = useAnalysisContext()
  const { structure, counts, loadTemplate, loadStructure, newStructure, source } = useStructure()
  const [workspace, setWorkspace] = useState({ overview: null, templates: [], saved: [] })
  const [loading, setLoading] = useState(true)
  const [errors, setErrors] = useState({ overview: null, templates: null, saved: null })
  const [busyId, setBusyId] = useState(null)

  const loadWorkspace = useCallback(async () => {
    setLoading(true)
    setErrors({ overview: null, templates: null, saved: null })

    // Load each section independently so a failure in one endpoint never
    // blanks out the others. Each catch records a per-section error and the
    // section renders its own empty/error state instead of crashing the page.
    const fetchOverview = async () => {
      try {
        const overview = await api.overview()
        setWorkspace((prev) => ({ ...prev, overview }))
      } catch (err) {
        setErrors((prev) => ({ ...prev, overview: err }))
      }
    }
    const fetchTemplates = async () => {
      try {
        const templateList = await api.templates()
        const summaries = templateList.templates || []
        const details = await Promise.all(
          summaries.map(async (summary) => {
            try {
              const detail = await api.template(summary.id)
              return { ...summary, ...detail }
            } catch {
              return summary
            }
          }),
        )
        setWorkspace((prev) => ({ ...prev, templates: details }))
      } catch (err) {
        setErrors((prev) => ({ ...prev, templates: err }))
      }
    }
    const fetchSaved = async () => {
      try {
        const savedList = await api.listStructures()
        setWorkspace((prev) => ({ ...prev, saved: savedList.structures || [] }))
      } catch (err) {
        setErrors((prev) => ({ ...prev, saved: err }))
      }
    }

    await Promise.all([fetchOverview(), fetchTemplates(), fetchSaved()])
    setLoading(false)
  }, [])

  useEffect(() => {
    loadWorkspace()
  }, [loadWorkspace])

  const useTemplate = (template) => {
    if (!template?.nodes) return
    loadTemplate(template)
    toast.success(`Loaded “${template.name}” into the designer.`)
    navigate('/designer')
  }

  const startNew = () => {
    if (counts.nodes > 0 && !window.confirm('Start a new blank structure? The current draft stays in undo history until you leave the page.')) return
    newStructure()
    navigate('/designer')
  }

  const openSaved = async (id) => {
    setBusyId(id)
    try {
      const record = await api.getStructure(id)
      loadStructure(record, { label: `Saved project · ${record.name}` })
      toast.success(`Opened “${record.name}”.`)
      navigate('/designer')
    } catch (err) {
      toast.error(err.message || 'Could not open the saved project.')
    } finally {
      setBusyId(null)
    }
  }

  const removeSaved = async (record) => {
    if (!window.confirm(`Delete the saved project “${record.name}”? This cannot be undone.`)) return
    setBusyId(record.id)
    try {
      await api.deleteStructure(record.id)
      toast.success(`Deleted “${record.name}”.`)
      await loadWorkspace()
    } catch (err) {
      toast.error(err.message || 'Could not delete the saved project.')
    } finally {
      setBusyId(null)
    }
  }

  const classification = analysis?.classification
  const hasNodes = counts.nodes > 0
  const overview = workspace.overview

  return (
    <div>
      <PageHeader
        eyebrow="Structural Force and Stability Analysis System"
        title="Workspace overview"
        description="Build a 2D pin-jointed truss, solve its equilibrium system with Gaussian elimination, and explore every linear-algebra module of the syllabus on real structural data. Every number is computed by the Python engine and independently verified."
        actions={
          <>
            <Link to="/designer" className="btn btn-secondary">
              <DraftingCompass size={14} /> Open designer
            </Link>
            <button type="button" className="btn btn-primary" onClick={startNew}>
              <Plus size={14} /> New structure
            </button>
          </>
        }
        meta={[
          { label: 'structures', value: counts.nodes ? `${counts.nodes} nodes · ${counts.members} members` : 'blank draft' },
          { label: 'saved', value: workspace.saved.length },
          { label: 'templates', value: workspace.templates.length },
        ]}
      />

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.3fr_0.7fr]">
        {/* Active structure ---------------------------------------------------------- */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="eyebrow">Active structure</p>
              <p className="mt-0.5 text-[10.5px] text-muted">{source.label}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {analysing ? <Spinner size={13} className="text-accent" /> : null}
              {analysis?.status ? <StatusBadge status={analysis.status} /> : null}
              <VerificationBadge source={analysis} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_260px]">
            <div className="min-w-0">
              <h2 className="text-[22px] leading-tight font-semibold text-ink">{structure.name || 'Untitled structure'}</h2>
              {structure.description ? (
                <p className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-muted">{structure.description}</p>
              ) : (
                <p className="mt-2 text-[12.5px] text-muted">
                  {hasNodes
                    ? 'No description yet. Add loads, supports and members in the designer to receive a full stability verdict.'
                    : 'The canvas is empty. Load one of the templates below, or start from scratch in the designer.'}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone="accent">{structure.category || 'Custom'}</Badge>
                <Badge tone="neutral">{counts.nodes} nodes</Badge>
                <Badge tone="neutral">{counts.members} members</Badge>
                <Badge tone="neutral">{counts.supports} supports</Badge>
                <Badge tone="neutral">{counts.loads} loads</Badge>
              </div>

              {analysis?.message ? (
                <div
                  className={`mt-4 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${
                    analysis.status === 'determinate'
                      ? 'border-success/30 bg-success/[0.06] text-ink/90'
                      : analysis.status === 'indeterminate'
                        ? 'border-gold/30 bg-gold/[0.05] text-ink/90'
                        : 'border-warning/35 bg-warning/[0.06] text-ink/90'
                  }`}
                >
                  {analysis.message}
                </div>
              ) : null}

              {analysisError ? (
                <p className="mt-3 text-[11.5px] text-warning">
                  The analysis service is not answering: {analysisError.message}
                </p>
              ) : null}

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCard label="Unknowns" value={analysis?.counts?.unknowns ?? '—'} hint="members + reactions" small />
                <StatCard label="Equations" value={analysis?.counts?.equations ?? '—'} hint="2 per joint" small />
                <StatCard label="Rank(A)" value={classification?.rank ?? '—'} hint={`2n = ${2 * counts.nodes}`} small />
                <StatCard
                  label="Mechanisms"
                  value={classification?.mechanism_count ?? '—'}
                  hint="rows − rank"
                  tone={classification?.mechanism_count ? 'warning' : 'neutral'}
                  small
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/designer" className="btn btn-primary btn-sm">
                  <DraftingCompass size={13} /> Edit structure
                </Link>
                <Link to="/results" className="btn btn-secondary btn-sm">
                  <FileBarChart2 size={13} /> Full report
                </Link>
                <Link to="/loads" className="btn btn-ghost btn-sm">
                  Loads &amp; forces <ArrowRight size={12} />
                </Link>
              </div>
            </div>

            <div className="min-w-0">
              <div className="rounded-xl border border-line/35 bg-bg/35 p-2">
                <TrussThumbnail structure={structure} height={168} />
              </div>
              <dl className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <dt className="text-muted">Worst joint residual</dt>
                  <dd className="mono text-ink/90">{formatResidual(analysis?.verification?.joint_residual_max)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <dt className="text-muted">Verification tolerance</dt>
                  <dd className="mono text-ink/90">{analysis?.verification?.tolerance ? analysis.verification.tolerance.toExponential(0) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <dt className="text-muted">Determinacy by count</dt>
                  <dd className="mono text-ink/90">
                    {analysis?.counts ? `m + r = ${analysis.counts.members + analysis.counts.reaction_components}` : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Stability and verification ---------------------------------------------- */}
        <div className="card p-5">
          <SectionTitle icon={ShieldCheck} hint="live from /api/analyze">
            Stability &amp; verification
          </SectionTitle>

          {!analysis && analysing ? (
            <LoadingBlock label="Analysing the current structure…" rows={4} />
          ) : !analysis ? (
            <EmptyState
              compact
              icon={Triangle}
              title="Nothing to analyse yet"
              description="A structure needs nodes, members, supports and loads. Load a template to see a solved truss immediately."
            />
          ) : analysis.status === 'invalid' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-warning/40 bg-warning/[0.06] px-3.5 py-3">
                <p className="text-[12.5px] font-medium text-warning">The structure is not valid</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink/85">{analysis.message}</p>
              </div>
              {(analysis.issues || []).length ? (
                <ul className="space-y-1.5">
                  {analysis.issues.map((issue, index) => (
                    <li key={index} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                      <span className="mono mt-0.5 shrink-0 rounded border border-warning/35 px-1 text-[9px] text-warning">{issue.code}</span>
                      <span>{issue.message}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <VerificationPanel source={analysis} compact title="Verification" />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="card-quiet px-3 py-2.5">
                  <p className="text-[10px] tracking-[0.1em] text-muted uppercase">Classification</p>
                  <p className="mt-1 text-[13px] font-medium text-ink">{classification?.kind || analysis.status}</p>
                </div>
                <div className="card-quiet px-3 py-2.5">
                  <p className="text-[10px] tracking-[0.1em] text-muted uppercase">Stability</p>
                  <p className={`mt-1 text-[13px] font-medium ${classification?.stable ? 'text-success' : 'text-warning'}`}>
                    {classification?.stable ? 'Stable' : 'Unstable / inconsistent'}
                  </p>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
                {[
                  ['Unknowns (m + r)', analysis.counts?.unknowns],
                  ['Equations (2n)', analysis.counts?.equations],
                  ['rank(A)', classification?.rank],
                  ['rank([A|b])', classification?.augmented_rank],
                  ['Degree of indeterminacy', classification?.degree_of_indeterminacy],
                  ['Mechanisms', classification?.mechanism_count],
                  ['Nullity of A', classification?.nullity],
                  ['Self-stress states', classification?.self_stress_dimension],
                  ['Unique solution', analysis.unique ? 'yes' : 'no'],
                  ['Joint residual', formatResidual(analysis.verification?.joint_residual_max)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                    <dt className="text-muted">{label}</dt>
                    <dd className="mono text-ink/90">{value ?? '—'}</dd>
                  </div>
                ))}
              </dl>
              <VerificationPanel source={analysis} compact title="Equilibrium verification" />
            </div>
          )}
        </div>
      </section>

      {/* Templates ------------------------------------------------------------------ */}
      <section className="mt-8">
        <SectionTitle
          icon={Boxes}
          hint={
            loading
              ? 'loading…'
              : errors.templates
              ? `templates unavailable (${errors.templates.message || 'request failed'})`
              : `${workspace.templates.length} from /api/templates`
          }
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadWorkspace} disabled={loading}>
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          }
        >
          Truss templates
        </SectionTitle>

        {errors.templates ? (
          <ErrorBanner
            error={errors.templates}
            title="Templates could not be loaded"
            onRetry={loadWorkspace}
            className="mb-4"
          />
        ) : null}

        {loading && !workspace.templates.length && !errors.templates ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="skel h-64" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {workspace.templates.map((template) => (
              <article key={template.id} className="card flex flex-col p-3.5">
                <TrussThumbnail structure={template} height={132} />
                <div className="mt-3 flex items-start justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold text-ink">{template.name}</h3>
                  <Badge tone={template.category?.includes('Mechanism') ? 'warning' : template.category?.includes('Indeterminate') ? 'gold' : 'neutral'}>
                    {template.category}
                  </Badge>
                </div>
                <p className="mt-1.5 line-clamp-3 flex-1 text-[11.5px] leading-relaxed text-muted">{template.description}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="mono text-[10px] text-muted">
                    {template.node_count ?? template.nodes?.length}N · {template.member_count ?? template.members?.length}M ·{' '}
                    {template.load_count ?? template.loads?.length}L
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => useTemplate(template)} disabled={!template.nodes}>
                    Load <ArrowRight size={12} />
                  </button>
                </div>
              </article>
            ))}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line/45 bg-bg/20 p-5 text-center">
              <DraftingCompass size={20} className="text-accent" />
              <h3 className="mt-2 text-[13px] font-semibold text-ink">Start from scratch</h3>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Place nodes on the canvas, join them with members, then add supports and loads.
              </p>
              <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={startNew}>
                <Plus size={12} /> Blank canvas
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Modules + saved ----------------------------------------------------------- */}
      <section className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_0.6fr]">
        <div>
          <SectionTitle
            icon={BookOpen}
            hint={
              loading
                ? 'loading…'
                : errors.overview
                ? `overview unavailable (${errors.overview.message || 'request failed'})`
                : `${overview?.modules?.length ?? 0} modules`
            }
            actions={
              <Link to="/syllabus" className="btn btn-ghost btn-sm">
                Full mapping <ArrowRight size={12} />
              </Link>
            }
          >
            Syllabus modules in this workbench
          </SectionTitle>

          {errors.overview ? (
            <ErrorBanner
              error={errors.overview}
              title="Module overview could not be loaded"
              onRetry={loadWorkspace}
              className="mb-4"
            />
          ) : null}

          {loading && !overview && !errors.overview ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skel h-36" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(overview?.modules || []).map((module) => (
                <article key={module.id} className="card p-4">
                  <div className="flex items-start gap-3">
                    <span className="mono grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/[0.08] text-[11px] text-accent">
                      {String(module.id).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13px] leading-snug font-semibold text-ink">{module.title}</h3>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{module.summary}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {(module.pages || []).map((page) =>
                      PAGE_ROUTES[page] ? (
                        <Link key={page} to={PAGE_ROUTES[page]} className="chip border-accent/25 bg-accent/[0.06] text-accent hover:bg-accent/15">
                          {page}
                        </Link>
                      ) : (
                        <span key={page} className="chip border-line/45 text-muted">
                          {page}
                        </span>
                      ),
                    )}
                  </div>
                  <p className="mono mt-2 truncate text-[9.5px] text-muted/70" title={(module.endpoints || []).join(' · ')}>
                    {(module.endpoints || []).join('  ·  ')}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>

        <div>
          <SectionTitle
            icon={FolderOpen}
            hint={
              loading
                ? 'loading…'
                : errors.saved
                ? `saved projects unavailable (${errors.saved.message || 'request failed'})`
                : 'stored by the API'
            }
          >
            Saved projects
          </SectionTitle>

          {errors.saved ? (
            <ErrorBanner
              error={errors.saved}
              title="Saved projects could not be loaded"
              onRetry={loadWorkspace}
              className="mb-4"
            />
          ) : null}

          {loading && !workspace.saved.length && !errors.saved ? (
            <LoadingBlock label="Loading saved projects…" rows={3} />
          ) : workspace.saved.length ? (
            <ul className="space-y-2">
              {workspace.saved.map((record) => (
                <li key={record.id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-ink">{record.name}</p>
                      <p className="mono mt-0.5 text-[10px] text-muted">
                        {record.node_count}N · {record.member_count}M · {record.support_count}S · {record.load_count}L
                      </p>
                    </div>
                    <Badge tone="neutral">{record.category || 'Custom'}</Badge>
                  </div>
                  {record.description ? <p className="mt-1.5 line-clamp-2 text-[11px] text-muted">{record.description}</p> : null}
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openSaved(record.id)} disabled={busyId === record.id}>
                      {busyId === record.id ? <Spinner size={11} /> : <FolderOpen size={12} />} Open
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm text-warning/90" onClick={() => removeSaved(record)} disabled={busyId === record.id}>
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={FolderOpen}
              title="No saved projects yet"
              description="Save the current structure from the designer or the report page and it will appear here."
            />
          )}

          {overview?.scope ? (
            <div className="card mt-4 p-4">
              <p className="eyebrow">Scope &amp; assumptions</p>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/85">{overview.scope.model}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{overview.scope.sign_convention}</p>
              <ul className="mt-2 space-y-1">
                {(overview.scope.limitations || []).map((limitation, index) => (
                  <li key={index} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                    <CheckCircle2 size={11} className="mt-0.5 shrink-0 text-muted/60" /> {limitation}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      {loading && !workspace.templates.length && !errors.templates && !errors.overview && !errors.saved ? (
        <p className="mt-6 flex items-center gap-2 text-[11.5px] text-muted">
          <Spinner size={12} /> Loading templates, modules and saved projects…
        </p>
      ) : null}
    </div>
  )
}
