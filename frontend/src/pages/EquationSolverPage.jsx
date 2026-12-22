import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Cpu,
  Grid3x3,
  Play,
  RefreshCw,
  Sigma,
  Table2,
  Triangle,
} from 'lucide-react'
import api from '../services/api'
import { SYSTEM_PRESETS } from '../data/presets'
import { useAnalysisContext } from '../state/AnalysisContext'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView, VectorView } from '../components/ui/MatrixView'
import { StepTimeline } from '../components/ui/StepTimeline'
import { StatCard } from '../components/ui/StatCard'
import { Badge, StatusBadge } from '../components/ui/Badge'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock, Spinner } from '../components/ui/Spinner'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { NumericInput } from '../components/ui/Field'
import { Disclosure } from '../components/ui/Disclosure'
import PlotlyChart from '../components/charts/PlotlyChart'
import { CHART_COLORS } from '../utils/plotTheme'
import { formatNumber, formatResidual } from '../utils/format'

const TABS = [
  { id: 'gaussian', label: 'Gaussian', title: 'Gaussian elimination with partial pivoting' },
  { id: 'gauss-jordan', label: 'Gauss–Jordan', title: 'Gauss–Jordan elimination to RREF' },
  { id: 'lu', label: 'LU decomposition', title: 'Doolittle LU with partial pivoting' },
  { id: 'iterative', label: 'Jacobi / Gauss–Seidel', title: 'Iterative methods' },
  { id: 'compare', label: 'Compare all', title: 'Every solver on one system' },
]

function SolutionCard({ solution, label = 'Solution vector x', verified, note }) {
  if (!Array.isArray(solution)) {
    return (
      <div className="rounded-xl border border-line/35 bg-bg/25 px-3.5 py-3">
        <p className="label mb-1">{label}</p>
        <p className="text-[12px] text-muted">No single solution vector was returned for this system.</p>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-accent/25 bg-accent/[0.045] px-3.5 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="label">{label}</p>
        {typeof verified === 'boolean' ? <VerificationBadge verified={verified} /> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {solution.map((value, index) => (
          <span key={index} className="mono rounded-lg border border-line/40 bg-bg/45 px-2.5 py-1.5 text-[13px] text-ink">
            <span className="mr-1.5 text-[10px] text-accent">x{index + 1}</span>
            {formatNumber(value, { digits: 8 })}
          </span>
        ))}
      </div>
      {note ? <p className="mt-2 text-[10.5px] leading-relaxed text-muted">{note}</p> : null}
    </div>
  )
}

function BEditor({ value, onChange, rows }) {
  const list = Array.from({ length: rows }, (_, index) => (Number.isFinite(value?.[index]) ? value[index] : 0))
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="label">Right-hand side b</span>
        <span className="mono text-[10px] text-muted">{rows}×1</span>
      </div>
      <div className="matrix-bracket inline-block">
        <div className="flex flex-col gap-1">
          {list.map((entry, index) => (
            <NumericInput
              key={index}
              value={entry}
              aria-label={`b entry ${index + 1}`}
              className="cell-input w-20"
              onChange={(next) => {
                const copy = [...list]
                copy[index] = typeof next === 'number' ? next : 0
                onChange(copy)
              }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export function EquationSolverPage() {
  const { analysis } = useAnalysisContext()
  const [tab, setTab] = useState('gaussian')
  const [system, setSystem] = useState({ A: SYSTEM_PRESETS[0].A, b: SYSTEM_PRESETS[0].b })
  const [activePreset, setActivePreset] = useState(SYSTEM_PRESETS[0].id)
  const [fromTruss, setFromTruss] = useState(false)
  const [settings, setSettings] = useState({ tol: 1e-9, verifyTol: 1e-8, iterTol: 1e-10, maxIter: 500, method: 'both', normalEquations: false })
  const [invalidCells, setInvalidCells] = useState(false)
  const task = useAsyncTask()
  const [resultTab, setResultTab] = useState('gaussian')

  const A = system.A
  const b = system.b
  const rows = A.length
  const cols = A[0]?.length ?? 0
  const rectangular = rows !== cols

  // Keep b's length in sync with A's row count when rows are added or removed.
  useEffect(() => {
    setSystem((current) => {
      if (current.b.length === current.A.length) return current
      const next = Array.from({ length: current.A.length }, (_, index) =>
        Number.isFinite(current.b[index]) ? current.b[index] : 0,
      )
      return { ...current, b: next }
    })
  }, [A.length])

  useEffect(() => {
    if (rectangular) setSettings((current) => ({ ...current, normalEquations: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rectangular])

  const buildPayload = useCallback(
    (which = tab, sys = system) => {
      const matrix = sys.A
      const rhs = sys.b
      if (which === 'iterative') {
        return {
          A: matrix,
          b: rhs,
          method: settings.method,
          tol: settings.iterTol,
          max_iter: Math.max(1, Math.round(settings.maxIter)),
          verify_tol: settings.verifyTol,
          normal_equations: Boolean(settings.normalEquations),
        }
      }
      if (which === 'compare') {
        return {
          A: matrix,
          b: rhs,
          tol: settings.tol,
          verify_tol: settings.verifyTol,
          iterative_tol: settings.iterTol,
          max_iter: Math.max(1, Math.round(settings.maxIter)),
        }
      }
      return { A: matrix, b: rhs, tol: settings.tol, verify_tol: settings.verifyTol }
    },
    [tab, system, settings],
  )

  const solve = useCallback(
    async (which = tab, sys = system) => {
      setResultTab(which)
      const payload = buildPayload(which, sys)
      await task.run(() => {
        if (which === 'gaussian') return api.gaussian(payload)
        if (which === 'gauss-jordan') return api.gaussJordan(payload)
        if (which === 'lu') return api.lu(payload)
        if (which === 'iterative') return api.iterative(payload)
        return api.compare(payload)
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, buildPayload],
  )

  useEffect(() => {
    solve('gaussian', { A: SYSTEM_PRESETS[0].A, b: SYSTEM_PRESETS[0].b })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    const next = { A: preset.A, b: preset.b }
    setSystem(next)
    setActivePreset(preset.id)
    setFromTruss(false)
    task.reset()
  }

  const useEquilibriumSystem = () => {
    if (!analysis?.A?.length || !analysis?.b) return
    setSystem({ A: analysis.A, b: analysis.b })
    setActivePreset('')
    setFromTruss(true)
    task.reset()
  }

  const changeTab = (next) => {
    setTab(next)
    task.reset()
  }

  const result = task.data
  const isCurrent = (which) => resultTab === which && Boolean(result)

  const iterativeHistory = useMemo(() => {
    if (!result) return null
    if (resultTab === 'iterative' && result.results) {
      const traces = []
      Object.entries(result.results).forEach(([key, item], index) => {
        if (!item?.history?.length) return
        traces.push({
          x: item.history.map((row) => row.iteration),
          y: item.history.map((row) => Math.max(row.residual_inf, 1e-16)),
          type: 'scatter',
          mode: 'lines+markers',
          name: item.method_name || key,
          line: { color: index === 0 ? CHART_COLORS.accent : CHART_COLORS.success, width: 2 },
          marker: { size: 4 },
        })
      })
      return traces
    }
    if (resultTab === 'compare' && Array.isArray(result.entries)) {
      const traces = []
      result.entries
        .filter((entry) => entry.history?.length)
        .forEach((entry, index) => {
          traces.push({
            x: entry.history.map((row) => row.iteration),
            y: entry.history.map((row) => Math.max(row.residual_inf, 1e-16)),
            type: 'scatter',
            mode: 'lines',
            name: entry.method_name || entry.method,
            line: { color: index === 0 ? CHART_COLORS.accent : CHART_COLORS.success, width: 2 },
          })
        })
      return traces
    }
    return null
  }, [result, resultTab])

  return (
    <div>
      <PageHeader
        eyebrow="Module 5 · Systems of linear equations"
        title="Equation solver"
        description="Solve A·x = b with Gaussian elimination, Gauss–Jordan, LU decomposition, Jacobi and Gauss–Seidel iteration — or run all five and compare iterations, residuals and independent verification row by row."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => solve()} disabled={task.loading || invalidCells || !rows || !cols}>
            {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Solve with {TABS.find((item) => item.id === tab)?.label}
          </button>
        }
        meta={[
          { label: 'system', value: `${rows} × ${cols}` },
          { label: `${rows} equations, ${cols} unknowns`, value: rectangular ? 'non-square' : 'square' },
          { label: 'engine', value: 'manual solvers + NumPy cross-check' },
        ]}
      />

      <div className="mb-4">
        <SegmentedControl
          ariaLabel="Solver method"
          value={tab}
          onChange={changeTab}
          options={TABS.map((item) => ({
            id: item.id,
            label: item.label,
            icon: item.id === 'iterative' ? Activity : item.id === 'compare' ? Table2 : item.id === 'lu' ? Grid3x3 : Sigma,
          }))}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        {/* Inputs ----------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle icon={Grid3x3} hint={`${rows}×${cols}`}>
              System A·x = b
            </SectionTitle>
            <div className="flex items-start gap-4 overflow-x-auto pb-1">
              <MatrixEditor
                value={A}
                onChange={(next) => {
                  setSystem((current) => ({ ...current, A: next }))
                  setActivePreset('')
                  setFromTruss(false)
                }}
                minRows={1}
                minCols={1}
                maxRows={8}
                maxCols={8}
                name="A"
                onValidityChange={setInvalidCells}
                className="shrink-0"
              />
              <div className="shrink-0 pt-0.5">
                <BEditor
                  value={b}
                  rows={rows}
                  onChange={(next) => {
                    setSystem((current) => ({ ...current, b: next }))
                    setActivePreset('')
                    setFromTruss(false)
                  }}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={useEquilibriumSystem}
                disabled={!analysis?.A?.length || !analysis?.b}
                title={analysis?.A ? 'Load the truss equilibrium matrix and load vector from the active structure' : 'The active structure has no solved equilibrium system yet'}
              >
                <Triangle size={12} /> Use truss equilibrium system
              </button>
              {fromTruss ? <Badge tone="accent">3 · from active truss</Badge> : null}
            </div>
            {analysis?.A ? (
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                The active truss currently has a {analysis.A.length}×{analysis.A[0]?.length} equilibrium system
                {analysis.unique ? ' (unique solution).' : analysis.unique === false ? ' (not unique — try iterative with normal equations or compare).' : '.'}
              </p>
            ) : null}
          </div>

          <div className="card p-4">
            <SectionTitle icon={Cpu}>Run settings</SectionTitle>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="label mb-1 block">Direct tol</span>
                <NumericInput
                  value={settings.tol}
                  className="input input-sm font-mono"
                  onChange={(value) => setSettings((current) => ({ ...current, tol: typeof value === 'number' && value > 0 ? value : current.tol }))}
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Verify tol</span>
                <NumericInput
                  value={settings.verifyTol}
                  className="input input-sm font-mono"
                  onChange={(value) =>
                    setSettings((current) => ({ ...current, verifyTol: typeof value === 'number' && value > 0 ? value : current.verifyTol }))
                  }
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Iterative tol</span>
                <NumericInput
                  value={settings.iterTol}
                  className="input input-sm font-mono"
                  onChange={(value) =>
                    setSettings((current) => ({ ...current, iterTol: typeof value === 'number' && value > 0 ? value : current.iterTol }))
                  }
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Max iterations</span>
                <NumericInput
                  value={settings.maxIter}
                  className="input input-sm font-mono"
                  onChange={(value) =>
                    setSettings((current) => ({ ...current, maxIter: typeof value === 'number' && value >= 1 ? Math.round(value) : current.maxIter }))
                  }
                />
              </label>
            </div>
            {tab === 'iterative' ? (
              <div className="mt-3 space-y-2.5">
                <div>
                  <p className="label mb-1.5">Iterative method</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ['both', 'Both'],
                      ['jacobi', 'Jacobi'],
                      ['gauss-seidel', 'Gauss–Seidel'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn btn-sm ${settings.method === value ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setSettings((current) => ({ ...current, method: value }))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-[#DCD3EB]"
                    checked={settings.normalEquations}
                    onChange={(event) => setSettings((current) => ({ ...current, normalEquations: event.target.checked }))}
                  />
                  <span>
                    Solve the normal equations <span className="mono">AᵀA x = Aᵀb</span>
                    {rectangular ? ' (required because A is not square)' : ' (optional; creates a symmetric positive semi-definite system)'}.
                  </span>
                </label>
              </div>
            ) : null}
            {tab === 'compare' ? (
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                Compare runs all five methods on the same A and b. Iterative methods use the iterative tolerance and maximum iteration count above;
                they only run when A is square.
              </p>
            ) : null}
            <button
              type="button"
              className="btn btn-primary mt-3 w-full"
              onClick={() => solve()}
              disabled={task.loading || invalidCells || !rows || !cols}
            >
              {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Run {TABS.find((item) => item.id === tab)?.title}
            </button>
          </div>

          <div className="card p-4">
            <SectionTitle icon={Boxes} hint="curated systems">Presets</SectionTitle>
            <div className="grid gap-1.5">
              {SYSTEM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => choosePreset(preset)}
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    activePreset === preset.id
                      ? 'border-accent/50 bg-accent/[0.08]'
                      : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-ink">{preset.label}</span>
                    <span className="mono text-[9.5px] text-muted">
                      {preset.A.length}×{preset.A[0].length}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10.5px] text-muted">{preset.note}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {task.error ? <ErrorBanner error={task.error} title="The solver rejected this system" onRetry={() => solve()} /> : null}
          {task.loading && !result ? <LoadingBlock label="Eliminating, back-substituting and verifying…" rows={6} /> : null}

          {/* Gaussian ------------------------------------------------------------- */}
          {isCurrent('gaussian') ? (
            <>
              <div className="card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ink">{result.algorithm?.name}</h2>
                    <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-muted">{result.algorithm?.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={result.status} />
                    <VerificationBadge source={result} />
                  </div>
                </div>
                <p className="mb-3 rounded-lg border border-line/35 bg-bg/30 px-3 py-2 text-[12px] leading-relaxed text-ink/90">{result.message}</p>
                <SolutionCard
                  solution={result.solution}
                  verified={result.verification?.verified}
                  note={
                    result.unique
                      ? 'Unique solution: rank(A) equals the number of unknowns.'
                      : result.consistent
                        ? 'Consistent but under-determined: a particular solution is shown; add free parameters from the null-space basis.'
                        : 'The system is inconsistent: no solution vector can satisfy every equation.'
                  }
                />
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <StatCard label="Rank" value={result.rank} hint={`tolerance ${result.tolerance}`} small />
                  <StatCard label="Pivot columns" value={result.pivot_columns?.map((c) => c + 1).join(', ') || '—'} hint="1-based" small />
                  <StatCard label="Residual ‖Ax−b‖∞" value={formatResidual(result.residual?.norm_inf)} hint="accepted if below bound" small />
                  <StatCard label="NumPy reference" value={formatResidual(result.verification?.numpy_reference?.max_difference)} hint="max |x − x_numpy|" small />
                </div>
                {result.warnings?.length ? (
                  <ul className="mt-3 space-y-1">
                    {result.warnings.map((warning, index) => (
                      <li key={index} className="text-[11px] leading-relaxed text-gold">
                        {typeof warning === 'string' ? warning : warning.message || JSON.stringify(warning)}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-4">
                  <SectionTitle icon={Grid3x3} hint="forward elimination result">
                    Upper-triangular U · c
                  </SectionTitle>
                  <div className="flex flex-wrap items-start gap-5">
                    <MatrixView matrix={result.upper_triangular} digits={5} caption="U" />
                    <div>
                      <p className="label mb-1.5">Transformed right-hand side c</p>
                      <MatrixView matrix={result.transformed_rhs.map((value) => [value])} digits={5} caption="c = transformed b" />
                    </div>
                  </div>
                  {result.free_variables?.length ? (
                    <p className="mt-2 text-[11px] text-muted">
                      Free variables: <span className="mono text-ink/85">{result.free_variables.map((c) => `x${c + 1}`).join(', ')}</span>
                    </p>
                  ) : null}
                  {result.null_space_basis?.length ? (
                    <div className="mt-3">
                      <p className="label mb-1.5">Null-space basis</p>
                      <MatrixView matrix={result.null_space_basis} digits={4} dense />
                    </div>
                  ) : null}
                </div>
                <div className="card p-4">
                  <SectionTitle icon={Sigma} hint={`${result.back_substitution?.length ?? 0} substitutions`}>
                    Back substitution
                  </SectionTitle>
                  <ol className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                    {(result.back_substitution || []).map((step, index) => (
                      <li key={index} className="rounded-lg border border-line/30 bg-bg/30 px-3 py-2">
                        <p className="text-[11.5px] font-medium text-ink/90">{step.title}</p>
                        <p className="mono mt-1 text-[10.5px] leading-relaxed text-accent/90">{step.row_operation || step.equation}</p>
                      </li>
                    ))}
                    {!result.back_substitution?.length ? <li className="text-[11.5px] text-muted">No back-substitution steps (inconsistent or empty).</li> : null}
                  </ol>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Table2} hint={`${result.steps?.length ?? 0} recorded operations`}>
                    Elimination steps
                  </SectionTitle>
                  <StepTimeline steps={result.steps || []} maxHeight="max-h-[440px]" />
                </div>
                <div className="space-y-4">
                  <VerificationPanel source={result.verification} title="Independent solution verification" compact />
                </div>
              </div>
            </>
          ) : null}

          {/* Gauss-Jordan ---------------------------------------------------------- */}
          {isCurrent('gauss-jordan') ? (
            <>
              <div className="card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ink">{result.algorithm?.name}</h2>
                    <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-muted">{result.algorithm?.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={result.status} />
                    <VerificationBadge source={result} />
                  </div>
                </div>
                <p className="mb-3 rounded-lg border border-line/35 bg-bg/30 px-3 py-2 text-[12px] leading-relaxed text-ink/90">{result.message}</p>
                <SolutionCard
                  solution={result.solution}
                  verified={result.verification?.verified}
                  note={
                    result.unique
                      ? 'Read directly from [I | x] in the reduced row echelon form.'
                      : result.consistent
                        ? 'Under-determined: read the pivot variables in terms of the free variables from RREF.'
                        : 'Inconsistent: a row reduces to [0 … 0 | c] with c ≠ 0.'
                  }
                />
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <StatCard label="Rank" value={result.rank} hint={`tolerance ${result.tolerance}`} small />
                  <StatCard label="Pivot columns" value={result.pivot_columns?.map((c) => c + 1).join(', ') || '—'} hint="1-based" small />
                  <StatCard label="Residual ‖Ax−b‖∞" value={formatResidual(result.residual?.norm_inf)} small />
                  <StatCard label="NumPy difference" value={formatResidual(result.verification?.numpy_reference?.max_difference)} small />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-4">
                  <SectionTitle icon={Grid3x3} hint="coefficient part">
                    RREF(A) and reduced RHS
                  </SectionTitle>
                  <div className="flex flex-wrap items-start gap-5">
                    <MatrixView
                      matrix={result.rref}
                      digits={5}
                      caption="RREF(A)"
                      highlight={result.pivot_columns?.length ? (r, c) => result.pivot_columns.includes(c) && r < result.pivot_rows?.length : undefined}
                    />
                    <MatrixView matrix={result.reduced_rhs?.map((value) => [value])} digits={5} caption="reduced b" />
                  </div>
                  {result.free_variables?.length ? (
                    <p className="mt-2 text-[11px] text-muted">
                      Free variables: <span className="mono text-ink/85">{result.free_variables.map((c) => `x${c + 1}`).join(', ')}</span>
                    </p>
                  ) : null}
                  {result.null_space_basis?.length ? (
                    <div className="mt-3">
                      <p className="label mb-1.5">Null-space basis</p>
                      <MatrixView matrix={result.null_space_basis} digits={4} dense />
                    </div>
                  ) : null}
                </div>
                <VerificationPanel source={result.verification} title="Independent solution verification" compact />
              </div>

              <div className="card p-4">
                <SectionTitle icon={Table2} hint={`${result.steps?.length ?? 0} recorded operations`}>
                  Gauss–Jordan row operations
                </SectionTitle>
                <StepTimeline steps={result.steps || []} maxHeight="max-h-[460px]" />
              </div>
            </>
          ) : null}

          {/* LU ------------------------------------------------------------------- */}
          {isCurrent('lu') ? (
            <>
              <div className="card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ink">{result.algorithm?.name}</h2>
                    <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-muted">{result.algorithm?.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={result.status} />
                    <VerificationBadge verified={result.verified} />
                  </div>
                </div>
                <p className="mb-3 rounded-lg border border-line/35 bg-bg/30 px-3 py-2 text-[12px] leading-relaxed text-ink/90">{result.message}</p>
                <SolutionCard solution={result.solution} verified={result.verified} note="Solved as Ly = Pb, then Ux = y." />
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <StatCard label="det(A) = det(U)·sign(P)" value={formatNumber(result.determinant, { digits: 6 })} hint={`${result.swaps} row swap(s)`} small />
                  <StatCard label="‖PA − LU‖∞" value={formatResidual(result.factorisation?.error_inf)} hint="factorisation residual" small />
                  <StatCard label="Residual ‖Ax−b‖∞" value={formatResidual(result.residual?.norm_inf)} small />
                  <StatCard label="NumPy difference" value={formatResidual(result.verification?.numpy_reference?.max_difference)} small />
                </div>
              </div>

              <div className="card p-4">
                <SectionTitle icon={Grid3x3} hint="Doolittle with partial pivoting · PA = LU">
                  Factors L, U and permutation P
                </SectionTitle>
                <div className="flex flex-wrap items-start gap-6">
                  <MatrixView matrix={result.P} digits={0} caption="P (permutation)" />
                  <span className="pt-8 text-muted">·</span>
                  <MatrixView matrix={result.A ?? system.A} digits={4} caption="A" />
                  <span className="pt-8 text-muted">=</span>
                  <MatrixView matrix={result.L} digits={4} caption="L (unit lower triangular)" />
                  <span className="pt-8 text-muted">·</span>
                  <MatrixView matrix={result.U} digits={4} caption="U (upper triangular)" />
                </div>
                <p className="mono mt-3 text-[11px] text-muted">
                  permutation: [{result.permutation?.join(', ')}] · swaps: {result.swaps} · ‖PA − LU‖∞ = {formatResidual(result.factorisation?.error_inf)} ·{' '}
                  {result.factorisation?.statement}
                </p>
                <div className="mt-3 flex flex-wrap items-start gap-6">
                  <div>
                    <p className="label mb-1.5">Permuted right-hand side Pb</p>
                    <VectorView vector={result.pb} digits={5} />
                  </div>
                  <div>
                    <p className="label mb-1.5">Forward substitution Ly = Pb</p>
                    <VectorView vector={result.y} digits={5} />
                  </div>
                  <div>
                    <p className="label mb-1.5">Back substitution Ux = y</p>
                    <VectorView vector={result.solution} digits={5} />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Table2} hint="factorisation → forward → back">
                    LU steps
                  </SectionTitle>
                  <div className="space-y-4">
                    <div>
                      <p className="mb-1.5 text-[11px] font-medium text-accent/85">Decomposition</p>
                      <StepTimeline steps={result.decomposition_steps || []} maxHeight="max-h-[240px]" />
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-[11px] font-medium text-success/85">Forward substitution (Ly = Pb)</p>
                        <ol className="max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
                          {(result.forward_steps || []).map((step, index) => (
                            <li key={index} className="rounded-lg border border-line/30 bg-bg/30 px-2.5 py-1.5">
                              <p className="text-[11px] text-ink/90">{step.title}</p>
                              <p className="mono mt-0.5 text-[10px] text-muted">{step.equation}</p>
                            </li>
                          ))}
                        </ol>
                      </div>
                      <div>
                        <p className="mb-1.5 text-[11px] font-medium text-gold/85">Back substitution (Ux = y)</p>
                        <ol className="max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
                          {(result.back_steps || []).map((step, index) => (
                            <li key={index} className="rounded-lg border border-line/30 bg-bg/30 px-2.5 py-1.5">
                              <p className="text-[11px] text-ink/90">{step.title}</p>
                              <p className="mono mt-0.5 text-[10px] text-muted">{step.equation}</p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  </div>
                </div>
                <VerificationPanel source={result.verification} title="Independent solution verification" compact />
              </div>
            </>
          ) : null}

          {/* Iterative ------------------------------------------------------------- */}
          {isCurrent('iterative') ? (
            <>
              <div className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ink">Iterative solution</h2>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      Effective system {result.effective_system?.A?.length}×{result.effective_system?.A?.[0]?.length}
                      {result.effective_system?.normal_equations
                        ? ' · normal equations AᵀA x = Aᵀb'
                        : ` · original ${result.effective_system?.original_shape?.rows}×${result.effective_system?.original_shape?.cols}`}{' '}
                      · stopping tolerance {result.tolerance} · max {result.max_iter} iterations
                    </p>
                  </div>
                  <VerificationBadge source={result} />
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{result.verification?.note}</p>
              </div>

              {Object.entries(result.results || {}).map(([key, item]) => (
                <div key={key} className="card p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13.5px] font-semibold text-ink">{item.method_name}</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} />
                      <VerificationBadge source={item} />
                    </div>
                  </div>
                  <p className={`mb-3 rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${item.converged ? 'border-line/35 bg-bg/30 text-ink/90' : 'border-warning/40 bg-warning/[0.05] text-ink/90'}`}>
                    {item.message}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <StatCard label="Iterations" value={item.iterations} hint={`of max ${item.max_iterations}`} small />
                    <StatCard label="Spectral radius ρ(T)" value={formatNumber(item.spectral_radius, { digits: 5 })} hint={item.criteria?.spectral_radius_lt_one ? 'ρ < 1 ⇒ converges' : 'ρ ≥ 1 or unknown'} tone={item.criteria?.spectral_radius_lt_one ? 'success' : 'warning'} small />
                    <StatCard label="Residual ‖Ax−b‖∞" value={formatResidual(item.residual_inf)} hint={`tolerance used ${formatResidual(item.tolerance_used)}`} small />
                    <StatCard label="Diagonally dominant" value={item.criteria?.strictly_diagonally_dominant ? 'yes' : 'no'} hint={item.criteria?.weakly_diagonally_dominant ? 'weakly: yes' : 'not weakly'} small />
                  </div>
                  {item.converged ? (
                    <SolutionCard solution={item.solution} verified={item.verification?.verified} label={`${item.method_name} solution`} />
                  ) : (
                    <div className="mt-3 rounded-xl border border-warning/40 bg-warning/[0.05] px-3.5 py-3">
                      <p className="text-[12px] font-medium text-warning">No trustworthy solution vector</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                        The method {item.diverged ? 'diverged' : 'did not converge within the iteration budget'}, so the engine deliberately returns{' '}
                        <span className="mono">solution = null</span> instead of presenting an unconverged iterate as an answer.
                      </p>
                    </div>
                  )}
                  {item.criteria?.notes?.length ? (
                    <ul className="mt-3 space-y-1">
                      {item.criteria.notes.map((note, index) => (
                        <li key={index} className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-muted">
                          <CheckCircle2 size={11} className="mt-0.5 shrink-0 text-muted/60" />
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <Disclosure title="Verification checks and warnings" className="mt-3" defaultOpen={false}>
                    <VerificationPanel source={item.verification} title={`${item.method_name} verification`} compact maxChecks={10} />
                    {item.warnings?.length ? (
                      <ul className="mt-2 space-y-1">
                        {item.warnings.map((warning, index) => (
                          <li key={index} className="text-[11px] text-gold">
                            {typeof warning === 'string' ? warning : warning.message || JSON.stringify(warning)}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </Disclosure>
                </div>
              ))}

              {iterativeHistory?.length ? (
                <div className="card p-4">
                  <SectionTitle icon={Activity} hint="residual ‖Ax − b‖∞ versus iteration (log scale)">
                    Convergence history
                  </SectionTitle>
                  <PlotlyChart
                    data={iterativeHistory}
                    layout={{
                      height: 320,
                      xaxis: { title: { text: 'iteration' } },
                      yaxis: { title: { text: 'residual ∞-norm' }, type: 'log', exponentformat: 'e' },
                    }}
                    ariaLabel="Residual versus iteration for the iterative solvers"
                  />
                </div>
              ) : null}

              <div className="card p-4">
                <SectionTitle icon={Table2} hint="effective system actually iterated on">
                  Effective system
                </SectionTitle>
                <div className="flex flex-wrap items-start gap-5">
                  <MatrixView matrix={result.effective_system?.A} digits={4} caption={result.effective_system?.normal_equations ? 'AᵀA' : 'A'} dense />
                  <div>
                    <p className="label mb-1.5">Right-hand side</p>
                    <VectorView vector={result.effective_system?.b} digits={4} />
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {/* Compare --------------------------------------------------------------- */}
          {isCurrent('compare') ? (
            <>
              <div className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ink">All five solvers on the same system</h2>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      Shape {result.shape?.rows}×{result.shape?.cols} · direct tol {result.tolerance?.direct} · iterative tol {result.tolerance?.iterative} · max{' '}
                      {result.max_iter} iterations · verify tol {result.tolerance?.verification}
                    </p>
                  </div>
                  <VerificationBadge source={result} />
                </div>
                <p className={`mt-2 rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${result.verification?.verified ? 'border-success/30 bg-success/[0.05] text-ink/90' : 'border-warning/35 bg-warning/[0.05] text-ink/90'}`}>
                  {result.verification?.note}
                </p>
              </div>

              <div className="card p-4">
                <SectionTitle icon={Table2} hint="✓ means the backend independently verified that row">
                  Method comparison
                </SectionTitle>
                <div className="table-wrap">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>Status</th>
                        <th className="text-right">Rank</th>
                        <th className="text-right">Iterations</th>
                        <th className="text-right">Residual ‖Ax−b‖∞</th>
                        <th className="text-right">vs Gaussian</th>
                        <th>Solution / note</th>
                        <th>Verified</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(result.entries || []).map((entry) => (
                        <tr key={entry.method}>
                          <td>
                            <p className="text-[12.5px] font-medium text-ink">{entry.method_name}</p>
                            <p className="mono text-[9.5px] text-muted">{entry.kind}</p>
                          </td>
                          <td>
                            <StatusBadge status={entry.status} />
                          </td>
                          <td className="mono text-right">{entry.rank ?? '—'}</td>
                          <td className="mono text-right">{entry.iterations ?? '—'}</td>
                          <td className="mono text-right">{formatResidual(entry.residual_inf)}</td>
                          <td className="mono text-right">
                            {entry.agrees_with_gaussian === undefined ? '—' : entry.agrees_with_gaussian ? formatResidual(entry.difference_vs_gaussian) : 'differs'}
                          </td>
                          <td className="max-w-[260px]">
                            {entry.solution ? (
                              <code className="mono block truncate text-[11px] text-ink/90" title={JSON.stringify(entry.solution)}>
                                {entry.solution.map((value) => formatNumber(value, { digits: 5 })).join(', ')}
                              </code>
                            ) : (
                              <span className="block text-[11px] leading-snug text-muted">{entry.error?.message || entry.message}</span>
                            )}
                            {entry.solution && entry.message ? (
                              <span className="mt-0.5 block truncate text-[10px] text-muted" title={entry.message}>
                                {entry.message}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <VerificationBadge verified={Boolean(entry.verified)} label={entry.verified ? 'Verified' : 'Not verified'} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {Object.keys(result.errors || {}).length ? (
                  <div className="mt-3 rounded-lg border border-warning/35 bg-warning/[0.05] px-3 py-2.5">
                    <p className="text-[11.5px] font-medium text-warning">Errors reported by individual methods</p>
                    <ul className="mt-1 space-y-1">
                      {Object.entries(result.errors).map(([method, err]) => (
                        <li key={method} className="text-[11px] leading-relaxed text-muted">
                          <span className="mono text-warning">{method}</span> · {err.code}: {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {Object.entries(result.descriptions || {}).map(([key, text]) => (
                    <p key={key} className="rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[10.5px] leading-relaxed text-muted">
                      <span className="mono text-ink/85">{key}</span> — {text}
                    </p>
                  ))}
                </div>
              </div>

              {iterativeHistory?.length ? (
                <div className="card p-4">
                  <SectionTitle icon={Activity} hint="residual ∞-norm versus iteration (log scale)">
                    Iterative histories
                  </SectionTitle>
                  <PlotlyChart
                    data={iterativeHistory}
                    layout={{
                      height: 300,
                      xaxis: { title: { text: 'iteration' } },
                      yaxis: { title: { text: 'residual ∞-norm' }, type: 'log', exponentformat: 'e' },
                    }}
                    ariaLabel="Residual versus iteration for the compare run"
                  />
                </div>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Boxes}>Cross-checks</SectionTitle>
                  <ul className="space-y-2 text-[11.5px] leading-relaxed text-muted">
                    <li>• Every direct method is compared with the independent NumPy reference solution and its residual ‖Ax − b‖∞.</li>
                    <li>• Each iterative method is accepted only if it converges and its residual passes the verification bound.</li>
                    <li>• Solutions are compared with Gaussian elimination; agreement requires max |Δx| ≤ 10⁻⁶ · max(1, ‖x‖∞).</li>
                    <li>• A singular matrix makes LU fail with SINGULAR_MATRIX; that row is shown as an error, not hidden.</li>
                  </ul>
                  <Link to="/results" className="btn btn-ghost btn-sm mt-3">
                    See the truss equilibrium system <ArrowRight size={12} />
                  </Link>
                </div>
                <VerificationPanel source={result.verification} title="Comparison verdict" compact />
              </div>
            </>
          ) : null}

          {!result && !task.loading && !task.error ? (
            <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
              <Sigma size={22} className="text-accent" />
              <h3 className="mt-3 text-[14px] font-semibold text-ink">Choose a system and press Run</h3>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                Every method returns the full audit trail: intermediate matrices, the solution, residuals and the independent NumPy verification.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link to="/matrix" className="btn btn-secondary btn-sm">
                  <Grid3x3 size={12} /> Matrix laboratory
                </Link>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => solve()}>
                  {task.loading ? <Spinner size={12} /> : <Play size={12} />} Run current method
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
