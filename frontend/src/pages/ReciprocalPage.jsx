import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calculator,
  CheckCircle2,
  Compass,
  Cpu,
  Grid3x3,
  Info,
  Layers,
  ListTree,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Sigma,
  Trash2,
} from 'lucide-react'
import api from '../services/api'
import { CLOSURE_MATRIX_PRESETS, POLYNOMIAL_PRESETS, RECIPROCAL_PRESETS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView } from '../components/ui/MatrixView'
import { NumericInput } from '../components/ui/Field'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock } from '../components/ui/Spinner'
import { Disclosure } from '../components/ui/Disclosure'
import PlotlyChart from '../components/charts/PlotlyChart'
import { CHART_COLORS } from '../utils/plotTheme'
import { formatComplex, formatNumber, formatResidual, toComplex } from '../utils/format'

const DEFAULT_PRESET = RECIPROCAL_PRESETS[0]

const TABS = [
  { id: 'equations', label: 'Reciprocal equation', icon: Calculator },
  { id: 'closure', label: 'Closure q(x) = p(x)·xⁿ·p(1/x)', icon: Repeat },
]

/** Normalise any backend root shape to {re, im}. */
function normalizeRoot(root) {
  if (root && typeof root === 'object' && root.value && typeof root.value === 'object') return toComplex(root.value)
  return toComplex(root)
}

function CoefRowEditor({ coeffs, onChange, label = 'Coefficients' }) {
  const n = coeffs.length
  return (
    <div>
      <div className="flex flex-wrap items-start gap-2">
        {coeffs.map((value, index) => {
          const power = n - 1 - index
          return (
            <div key={index} className="flex flex-col items-center gap-1">
              <span className="mono text-[9.5px] text-muted">{power === 0 ? 'const' : power === 1 ? 'x¹' : `x^${power}`}</span>
              <NumericInput
                value={value}
                className="cell-input w-[64px] text-right font-mono"
                aria-label={`${label}: coefficient of x^${power}`}
                onChange={(next) => onChange(coeffs.map((entry, i) => (i === index ? (typeof next === 'number' ? next : 0) : entry)))}
              />
              <button
                type="button"
                className="btn-icon h-6 w-6"
                title="Remove this term"
                aria-label={`Remove coefficient of x^${power}`}
                disabled={n <= 1}
                onClick={() => onChange(coeffs.filter((_, i) => i !== index))}
              >
                <Trash2 size={11} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-secondary btn-sm" disabled={n >= 9} onClick={() => onChange([1, ...coeffs])}>
          <Plus size={12} /> Prepend leading coefficient
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={n >= 9} onClick={() => onChange([...coeffs, 0])}>
          <Plus size={12} /> Append constant term
        </button>
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
        Descending powers <span className="mono text-ink/85">[aₙ, …, a₀]</span>. A reciprocal equation needs aₙ ≠ 0 and a₀ ≠ 0.
      </p>
    </div>
  )
}

function RootPlane({ roots, label = 'Roots in the complex plane', ariaLabel = 'Roots plotted in the complex plane' }) {
  const plot = useMemo(() => {
    const points = (roots || []).map(normalizeRoot)
    if (!points.length) return null
    const realPoints = points.filter((point) => Math.abs(point.im) < 1e-9)
    const complexPoints = points.filter((point) => Math.abs(point.im) >= 1e-9)
    const traces = []
    if (realPoints.length) {
      traces.push({
        x: realPoints.map((point) => point.re),
        y: realPoints.map((point) => point.im),
        text: realPoints.map((point) => formatComplex(point, { digits: 4, compact: true })),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 10.5 },
        marker: { color: CHART_COLORS.accent, size: 11, line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'real root',
      })
    }
    if (complexPoints.length) {
      traces.push({
        x: complexPoints.map((point) => point.re),
        y: complexPoints.map((point) => point.im),
        text: complexPoints.map((point) => formatComplex(point, { digits: 4, compact: true })),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 10 },
        marker: { color: CHART_COLORS.gold, size: 10, symbol: 'diamond', line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'complex root',
      })
    }
    return {
      data: traces,
      layout: {
        height: 290,
        showlegend: traces.length > 1,
        xaxis: { title: { text: 'Re(x)' }, zeroline: true },
        yaxis: { title: { text: 'Im(x)' }, zeroline: true },
      },
    }
  }, [roots])

  if (!plot) return <p className="text-[11.5px] text-muted">No roots to plot.</p>
  return <PlotlyChart data={plot.data} layout={plot.layout} ariaLabel={ariaLabel} />
}

function solveVerification(data) {
  const v = data?.verification
  if (!v) return null
  return {
    verified: v.verified === true,
    checks: [
      {
        name: 'Root count equals the degree',
        passed: v.roots_count_ok === true,
        detail: `${v.count?.found ?? '—'} root(s) found, ${v.count?.expected ?? '—'} expected for degree ${data.degree}.`,
      },
      {
        name: 'Every root satisfies the ORIGINAL polynomial p(r) = 0',
        passed: v.residuals_ok === true,
        value: v.max_relative_residual,
        bound: v.residual_tolerance,
        detail: 'Each root is substituted into the original equation before any factorisation is trusted.',
      },
      {
        name: 'Reciprocal pairing holds: for every root r there is r′ with r·r′ = 1',
        passed: v.pairing_ok === true,
        value: v.max_pairing_error,
        bound: v.residual_tolerance,
        detail: 'The roots are paired numerically; the check uses the computed roots, not the assumption of reciprocity.',
      },
    ],
    note: v.note,
  }
}

function closureVerification(data) {
  const v = data?.verification
  if (!v) return null
  return {
    verified: v.verified === true,
    checks: [
      {
        name: 'Closure q is palindromic',
        passed: v.closure_palindromic === true,
        detail: 'q(x) = p(x)·xⁿ·p(1/x) has symmetric coefficients by construction.',
      },
      {
        name: 'Solved roots of q satisfy q(r) = 0',
        passed: v.solution_verified === true,
        detail: 'The reciprocal-equation solver verified every root of q against q itself.',
      },
      {
        name: v.root_set_check?.name || 'Root set of q equals roots of p together with their reciprocals',
        passed: v.root_set_matches === true,
        value: v.root_set_check?.value,
        bound: v.root_set_check?.bound,
        detail: v.root_set_check?.detail,
      },
    ],
    note: v.note || data.note,
  }
}

export function ReciprocalPage() {
  const location = useLocation()
  const incoming = location.state || {}

  const [tab, setTab] = useState(incoming.closureMatrix ? 'closure' : incoming.coeffs ? 'equations' : 'equations')
  const [coeffs, setCoeffs] = useState(
    Array.isArray(incoming.coeffs) && incoming.coeffs.length ? incoming.coeffs.map((value) => Number(value)) : DEFAULT_PRESET.coeffs,
  )
  const [presetId, setPresetId] = useState(
    Array.isArray(incoming.coeffs) && incoming.coeffs.length ? '' : DEFAULT_PRESET.id,
  )
  const [dirty, setDirty] = useState(false)

  const [closureMode, setClosureMode] = useState(incoming.closureMatrix ? 'matrix' : 'matrix')
  const [closureMatrix, setClosureMatrix] = useState(incoming.closureMatrix || CLOSURE_MATRIX_PRESETS[0].matrix)
  const [matrixPresetId, setMatrixPresetId] = useState(incoming.closureMatrix ? '' : CLOSURE_MATRIX_PRESETS[0].id)
  const [matrixInvalid, setMatrixInvalid] = useState(false)
  const [closureCoeffs, setClosureCoeffs] = useState(POLYNOMIAL_PRESETS[1].coeffs)
  const [closurePolyPresetId, setClosurePolyPresetId] = useState(POLYNOMIAL_PRESETS[1].id)
  const [closureDirty, setClosureDirty] = useState(false)

  const recTask = useAsyncTask()
  const solveTask = useAsyncTask()
  const closureTask = useAsyncTask()

  const runRecognize = useCallback(
    async (nextCoeffs = coeffs) => recTask.run(() => api.reciprocalRecognize({ coeffs: nextCoeffs })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coeffs],
  )

  const solveEquation = useCallback(
    async (nextCoeffs = coeffs) => {
      setDirty(false)
      const recognition = await recTask.run(() => api.reciprocalRecognize({ coeffs: nextCoeffs }))
      if (recognition?.is_reciprocal) {
        await solveTask.run(() => api.reciprocalSolve({ coeffs: nextCoeffs }))
      } else {
        solveTask.reset()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coeffs],
  )

  const runClosureMatrix = useCallback(
    (matrix = closureMatrix) => {
      setClosureDirty(false)
      return closureTask.run(() => api.reciprocalClosure({ matrix }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closureMatrix],
  )

  const runClosurePoly = useCallback(
    (nextCoeffs = closureCoeffs) => {
      setClosureDirty(false)
      return closureTask.run(() => api.reciprocalClosure({ coeffs: nextCoeffs }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closureCoeffs],
  )

  useEffect(() => {
    if (incoming.closureMatrix) {
      const safe = Array.isArray(incoming.closureMatrix) && incoming.closureMatrix.length === 2 && incoming.closureMatrix.every((row) => Array.isArray(row) && row.length === 2)
      if (safe) {
        closureTask.run(() => api.reciprocalClosure({ matrix: incoming.closureMatrix }))
      } else {
        closureTask.run(() => api.reciprocalClosure({ matrix: CLOSURE_MATRIX_PRESETS[0].matrix }))
      }
    } else if (Array.isArray(incoming.coeffs) && incoming.coeffs.length) {
      solveEquation(incoming.coeffs.map((value) => Number(value)))
    } else {
      solveEquation(DEFAULT_PRESET.coeffs)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    setPresetId(preset.id)
    setCoeffs(preset.coeffs)
    solveEquation(preset.coeffs)
  }

  const chooseClosureMatrixPreset = (preset) => {
    setClosureMode('matrix')
    setMatrixPresetId(preset.id)
    setClosureMatrix(preset.matrix)
    runClosureMatrix(preset.matrix)
  }

  const chooseClosurePolyPreset = (preset) => {
    setClosureMode('poly')
    setClosurePolyPresetId(preset.id)
    setClosureCoeffs(preset.coeffs)
    runClosurePoly(preset.coeffs)
  }

  const recognition = solveTask.data?.recognition || recTask.data
  const solved = solveTask.data
  const closure = closureTask.data
  const notReciprocal = recTask.data && recTask.data.is_reciprocal === false && !solved

  const seedInterpretation = useMemo(() => {
    if (!recognition) return null
    if (!recognition.is_reciprocal) {
      return {
        tone: 'warning',
        title: 'Not a reciprocal equation',
        text: recognition.note || 'The coefficients are not symmetric up to sign: a_k ≠ ±a_(n−k) for at least one pair.',
      }
    }
    return {
      tone: 'success',
      title: recognition.kind === 'anti-palindromic' ? 'Anti-palindromic (anti-reciprocal) equation' : 'Palindromic (reciprocal) equation',
      text: recognition.note,
    }
  }, [recognition])

  return (
    <div>
      <PageHeader
        eyebrow="Module 9 · Reciprocal equations"
        title="Reciprocal equations"
        description="Recognise palindromic and anti-palindromic equations honestly, solve them by factoring ±1 roots and substituting u = x + 1/x, and close any 2×2 matrix characteristic polynomial into the palindromic equation q(x) = p(x)·xⁿ·p(1/x)."
        meta={[
          { label: 'active tab', value: tab === 'equations' ? 'Solve reciprocal equation' : 'Reciprocal closure' },
          { label: 'degree', value: coeffs.length - 1 },
          { label: 'engine', value: 'exact ±1 factorisation + numeric root verification' },
        ]}
      />

      <div className="mb-4">
        <SegmentedControl ariaLabel="Reciprocal workflow" value={tab} onChange={setTab} options={TABS} />
      </div>

      {/* ====================================================================== */}
      {/* EQUATIONS TAB                                                          */}
      {/* ====================================================================== */}
      {tab === 'equations' ? (
        <div className="grid gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <div className="card p-4">
              <SectionTitle
                icon={Calculator}
                hint={`${coeffs.length} coefficients · highest degree first`}
                actions={
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => solveEquation()} disabled={recTask.loading || solveTask.loading}>
                    {recTask.loading || solveTask.loading ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />} Recognise &amp; solve
                  </button>
                }
              >
                Equation p(x) = 0
              </SectionTitle>
              <CoefRowEditor
                coeffs={coeffs}
                onChange={(next) => {
                  setCoeffs(next)
                  setPresetId('')
                  setDirty(true)
                }}
              />
              {dirty ? (
                <p className="mt-2 rounded-lg border border-gold/35 bg-gold/[0.05] px-3 py-2 text-[10.5px] leading-relaxed text-gold">
                  Coefficients changed. Press <strong>Recognise &amp; solve</strong> (or choose a preset) to update the result below.
                </p>
              ) : null}
            </div>

            <div className="card p-4">
              <SectionTitle icon={ListTree} hint="curated equations">
                Presets
              </SectionTitle>
              <div className="grid gap-1.5">
                {RECIPROCAL_PRESETS.filter((preset) => preset.id !== 'non-reciprocal').map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => choosePreset(preset)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      presetId === preset.id ? 'border-accent/50 bg-accent/[0.08]' : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                    }`}
                  >
                    <span className="block truncate font-mono text-[11.5px] font-medium text-ink">{preset.label}</span>
                    <span className="mt-0.5 block text-[10.5px] text-muted">{preset.note}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => choosePreset(RECIPROCAL_PRESETS.find((preset) => preset.id === 'non-reciprocal'))}
                  className={`rounded-lg border border-dashed px-3 py-2 text-left transition ${
                    presetId === 'non-reciprocal' ? 'border-warning/50 bg-warning/[0.07]' : 'border-line/40 bg-bg/25 hover:border-warning/40 hover:bg-warning/[0.04]'
                  }`}
                >
                  <span className="block truncate font-mono text-[11.5px] font-medium text-ink">x³ − 3x + 1 (not reciprocal)</span>
                  <span className="mt-0.5 block text-[10.5px] text-muted">Negative control — the recogniser must refuse and solve must not claim success.</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
              <p className="eyebrow mb-1.5">What “reciprocal” means</p>
              <p className="text-[11px] leading-relaxed text-muted">
                A degree-n equation is <span className="text-ink/85">palindromic</span> when aₖ = aₙ₋ₖ for every k, and{' '}
                <span className="text-ink/85">anti-palindromic</span> when aₖ = −aₙ₋ₖ. Only then do roots pair as r and 1/r. The recogniser checks every pair
                and reports the actual coefficients — it never labels a non-symmetric equation as reciprocal.
              </p>
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            {recTask.error && !solved ? <ErrorBanner error={recTask.error} title="Recognition rejected" onRetry={() => solveEquation()} /> : null}

            {/* Recognition verdict */}
            {seedInterpretation ? (
              <div
                className={`rounded-xl border p-4 ${
                  seedInterpretation.tone === 'success' ? 'border-success/30 bg-success/[0.05]' : 'border-warning/40 bg-warning/[0.06]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {seedInterpretation.tone === 'success' ? (
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" />
                    ) : (
                      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
                    )}
                    <div className="min-w-0">
                      <p className={`text-[13px] font-semibold ${seedInterpretation.tone === 'success' ? 'text-ink' : 'text-warning'}`}>{seedInterpretation.title}</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{seedInterpretation.text}</p>
                    </div>
                  </div>
                  <Badge tone={recognition.is_reciprocal ? 'success' : 'warning'} dot>
                    {recognition.is_reciprocal ? (recognition.kind === 'anti-palindromic' ? 'anti-palindromic' : 'palindromic') : 'is_reciprocal = false'}
                  </Badge>
                </div>
                {recognition.coeffs ? (
                  <p className="mono mt-2.5 text-[10.5px] text-muted">
                    degree {recognition.degree} · {recognition.parity} · aₙ = {formatNumber(recognition.leading_coefficient, { digits: 5 })}
                    {recognition.normalized_coeffs?.length
                      ? ` · normalised [${recognition.normalized_coeffs.map((value) => formatNumber(value, { digits: 4 })).join(', ')}]`
                      : ''}
                  </p>
                ) : null}
                {recognition.pairs?.length ? (
                  <Disclosure title="Coefficient pair audit" subtitle={`${recognition.pairs.length} pair comparison(s)`} className="mt-3" defaultOpen={false}>
                    <div className="table-wrap">
                      <table className="table-base">
                        <thead>
                          <tr>
                            <th>k</th>
                            <th>partner n − k</th>
                            <th className="text-right">aₖ (normalised)</th>
                            <th className="text-right">aₙ₋ₖ (normalised)</th>
                            <th>aₖ = aₙ₋ₖ</th>
                            <th>aₖ = −aₙ₋ₖ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recognition.pairs.map((pair) => (
                            <tr key={pair.k}>
                              <td className="mono">{pair.k}</td>
                              <td className="mono">{pair.partner}</td>
                              <td className="mono text-right">{formatNumber(pair.a_k, { digits: 5 })}</td>
                              <td className="mono text-right">{formatNumber(pair.a_partner, { digits: 5 })}</td>
                              <td>
                                <Badge tone={pair.palindromic_match ? 'success' : 'neutral'} dot>
                                  {pair.palindromic_match ? 'match' : 'no'}
                                </Badge>
                              </td>
                              <td>
                                <Badge tone={pair.anti_match ? 'success' : 'neutral'} dot>
                                  {pair.anti_match ? 'match' : 'no'}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {recognition.notes?.length ? (
                      <ul className="mt-2.5 space-y-1">
                        {recognition.notes.map((note, index) => (
                          <li key={index} className="text-[11px] leading-relaxed text-muted">
                            • {note}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </Disclosure>
                ) : null}
                {!recognition.is_reciprocal ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('closure')}>
                      <Repeat size={12} /> Build the closure q(x) instead <ArrowRight size={12} />
                    </button>
                    {recognition.notes?.length ? (
                      <span className="text-[10.5px] text-muted">{recognition.notes[recognition.notes.length - 1]}</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {notReciprocal ? (
              <div className="card p-4">
                <SectionTitle icon={Info} hint="no substitution is attempted on a non-reciprocal equation">
                  Why no solve result is shown
                </SectionTitle>
                <p className="text-[11.5px] leading-relaxed text-muted">
                  The u = x + 1/x substitution is valid only for palindromic or anti-palindromic equations. Because this polynomial is neither, the engine
                  refuses to solve it as a reciprocal equation. Use{' '}
                  <Link to="/polynomial" className="link">
                    Polynomial Analysis
                  </Link>{' '}
                  for its general roots, or build the palindromic closure q(x) = p(x)·xⁿ·p(1/x) which is reciprocal by construction.
                </p>
              </div>
            ) : null}

            {solveTask.error ? (
              <ErrorBanner
                error={solveTask.error}
                title="This equation cannot be solved by the reciprocal method"
                onRetry={recognition?.is_reciprocal ? () => solveEquation() : undefined}
              />
            ) : null}

            {solveTask.loading && !solved ? <LoadingBlock label="Factoring guaranteed roots and substituting u = x + 1/x…" rows={5} /> : null}

            {solved ? (
              <>
                <div className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="eyebrow">Equation and method</p>
                      <p className="mono mt-1 text-[17px] leading-snug font-medium break-words text-ink">{solved.equation}</p>
                      <p className="mt-1 text-[11.5px] text-muted">
                        {solved.method} · degree {solved.degree} · leading coefficient {formatNumber(solved.leading_coefficient, { digits: 5 })}
                      </p>
                    </div>
                    <VerificationBadge source={{ verification: solveVerification(solved) }} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <StatCard label="Roots found" value={solved.root_rows?.length ?? solved.roots?.length} hint={`degree ${solved.degree}`} tone="accent" small />
                    <StatCard label="Guaranteed factors" value={solved.factors?.length ?? 0} hint={solved.factors?.length ? solved.factors.map((f) => f.factor).join(', ') : 'none needed'} small />
                    <StatCard label="Reduced degree" value={solved.reduced_degree} hint={`after factoring → u-degree ${solved.m}`} small />
                    <StatCard
                      label="Max relative residual"
                      value={formatResidual(solved.verification?.max_relative_residual)}
                      hint={`pairing error ${formatResidual(solved.verification?.max_pairing_error)}`}
                      tone={solved.verification?.verified ? 'success' : 'warning'}
                      small
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone={solved.kind === 'anti-palindromic' ? 'gold' : 'success'} dot>
                      {solved.kind}
                    </Badge>
                    <Badge tone={solved.standard_form ? 'success' : 'neutral'} dot>
                      {solved.standard_form ? 'standard reciprocal form' : 'non-standard form'}
                    </Badge>
                    {solved.factors?.map((factor, index) => (
                      <Badge key={index} tone="accent">
                        factor {factor.factor} ⇒ root x = {formatNumber(factor.root, { digits: 6 })}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
                  <div className="card p-4">
                    <SectionTitle icon={Layers} hint={`${solved.steps?.length ?? 0} working steps`}>
                      Solution by substitution
                    </SectionTitle>
                    <ol className="space-y-2">
                      {(solved.steps || []).map((step, index) => (
                        <li key={index} className="flex gap-3 rounded-lg border border-line/30 bg-bg/30 px-3 py-2.5">
                          <span className="mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/[0.08] text-[10px] text-accent">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12px] font-medium text-ink/90">{step.title}</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{step.detail}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                    {solved.monic_polynomial && solved.monic_polynomial !== solved.polynomial ? (
                      <p className="mono mt-3 text-[11px] text-muted">monic: {solved.monic_polynomial}</p>
                    ) : null}
                    {solved.reduced_polynomial && solved.reduced_polynomial !== solved.monic_polynomial ? (
                      <p className="mono mt-1 text-[11px] text-muted">reduced: {solved.reduced_polynomial}</p>
                    ) : null}
                    <p className="mono mt-2 rounded-lg border border-accent/25 bg-accent/[0.05] px-3 py-2 text-[12px] text-ink">
                      u = x + 1/x ⇒ <span className="text-accent">{solved.u_polynomial_string}</span> = 0
                    </p>
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                      u-roots: {(solved.u_roots || []).map((root) => formatComplex(root, { digits: 6 })).join(',  ')}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="card p-4">
                      <SectionTitle icon={Compass} hint="roots in the complex plane">
                        Root plot
                      </SectionTitle>
                      <RootPlane roots={solved.root_rows?.length ? solved.root_rows : solved.roots} ariaLabel="Roots of the reciprocal equation" />
                    </div>
                    <VerificationPanel source={{ verification: solveVerification(solved) }} title="Independent reciprocal verification" compact />
                  </div>
                </div>

                {/* Quadratics */}
                <div className="card p-4">
                  <SectionTitle icon={Sigma} hint="x² − u·x + 1 = 0 for each u-root; the two roots multiply to 1">
                    Quadratic recovery
                  </SectionTitle>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(solved.quadratics || []).map((quad, index) => (
                      <div key={index} className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="mono text-[12.5px] text-ink">
                            u<sub>{index + 1}</sub> = {formatComplex(quad.u ?? quad.u_value, { digits: 6 })}
                          </p>
                          <Badge tone={String(quad.nature || '').includes('complex') ? 'gold' : 'accent'}>{quad.nature}</Badge>
                        </div>
                        <p className="mono mt-1.5 text-[12px] text-accent/90">{quad.equation}</p>
                        <p className="mono mt-1 text-[10.5px] text-muted">
                          discriminant Δ = {formatComplex(quad.discriminant, { digits: 6 })}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {(quad.roots || []).map((root, rootIndex) => (
                            <span key={rootIndex} className="mono rounded-lg border border-line/40 bg-bg/45 px-2.5 py-1.5 text-[12.5px] text-ink">
                              x = {formatComplex(root, { digits: 6 })}
                            </span>
                          ))}
                        </div>
                        {quad.roots?.length === 2 ? (
                          <p className="mono mt-2 text-[10px] text-muted">
                            product = {formatComplex(
                              {
                                re: quad.roots[0].re * quad.roots[1].re - quad.roots[0].im * quad.roots[1].im,
                                im: quad.roots[0].re * quad.roots[1].im + quad.roots[0].im * quad.roots[1].re,
                              },
                              { digits: 6 },
                            )}{' '}
                            (should be 1)
                          </p>
                        ) : null}
                      </div>
                    ))}
                    {!solved.quadratics?.length ? (
                      <p className="text-[11.5px] text-muted">No quadratic recovery cards were returned for this equation.</p>
                    ) : null}
                  </div>
                </div>

                {/* Root table + residual checks */}
                <div className="card p-4">
                  <SectionTitle icon={CheckCircle2} hint="roots grouped with multiplicity, paired as r and 1/r">
                    All roots
                  </SectionTitle>
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Root</th>
                          <th>Label</th>
                          <th className="text-right">Multiplicity</th>
                          <th>Type</th>
                          <th>Reciprocal partner</th>
                          <th>Check</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(solved.root_rows || []).map((row, index) => {
                          const value = toComplex(row.value)
                          const partner = (solved.roots || []).map(toComplex).find((other) => Math.abs(other.im + value.im) < 1e-7 && Math.abs(other.re * value.re - other.im * value.im - 1) < 1e-6 && Math.abs(other.re * value.im + other.im * value.re) < 1e-6)
                          return (
                            <tr key={index}>
                              <td className="mono text-muted">{index + 1}</td>
                              <td className="mono text-[13px] text-ink">{formatComplex(value, { digits: 7 })}</td>
                              <td className="mono text-[11.5px] text-accent/90">{row.label}</td>
                              <td className="mono text-right">{row.multiplicity}</td>
                              <td className="text-[11.5px] text-muted">{row.is_real ? 'real' : 'complex'}</td>
                              <td className="mono text-[12px] text-ink/85">{partner ? formatComplex({ re: Math.abs(partner.re) < 5e-13 && partner.im === 0 ? 1 / value.re : partner.re, im: partner.im }, { digits: 6 }) : '—'}</td>
                              <td>
                                <Badge tone={solved.verification?.residuals?.[index]?.ok !== false ? 'success' : 'warning'} dot>
                                  residual {formatResidual(solved.verification?.residuals?.[index]?.residual_absolute ?? solved.verification?.residuals?.[index]?.residual_abs)}
                                </Badge>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {(solved.notes || []).map((note, index) => (
                      <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                        <Info size={12} className="mt-0.5 shrink-0 text-muted/70" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Link to="/polynomial" className="btn btn-secondary btn-sm">
                      Inspect roots in Polynomial Analysis <ArrowRight size={12} />
                    </Link>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('closure')}>
                      <Repeat size={12} /> Build a palindromic closure instead
                    </button>
                  </div>
                </div>
              </>
            ) : !solveTask.loading && !solveTask.error && !notReciprocal && !recTask.loading && recognition?.is_reciprocal ? (
              <div className="card px-6 py-10 text-center">
                <p className="text-[12.5px] text-muted">Press “Recognise &amp; solve” to compute the roots.</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ====================================================================== */}
      {/* CLOSURE TAB                                                            */}
      {/* ====================================================================== */}
      {tab === 'closure' ? (
        <div className="grid gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <div className="card p-4">
              <SectionTitle icon={Repeat} hint="palindromic by construction — p itself need not be reciprocal">
                Build the closure
              </SectionTitle>
              <div className="mb-3">
                <SegmentedControl
                  ariaLabel="Closure source"
                  value={closureMode}
                  onChange={(next) => {
                    setClosureMode(next)
                    setClosureDirty(false)
                    if (next === 'matrix') runClosureMatrix(closureMatrix)
                    else runClosurePoly(closureCoeffs)
                  }}
                  options={[
                    { id: 'matrix', label: 'From a 2×2 matrix', icon: Grid3x3 },
                    { id: 'poly', label: 'From polynomial p', icon: Sigma },
                  ]}
                />
              </div>

              {closureMode === 'matrix' ? (
                <>
                  <MatrixEditor
                    value={closureMatrix}
                    onChange={(next) => {
                      setClosureMatrix(next)
                      setMatrixPresetId('')
                      setClosureDirty(true)
                    }}
                    minRows={2}
                    minCols={2}
                    maxRows={2}
                    maxCols={2}
                    name="T"
                    onValidityChange={setMatrixInvalid}
                    hint="A 2×2 transformation matrix T. Its characteristic polynomial p(λ) = λ² − tr(T)·λ + det(T) seeds the closure."
                  />
                  <button
                    type="button"
                    className="btn btn-primary mt-3 w-full"
                    onClick={() => runClosureMatrix()}
                    disabled={closureTask.loading || matrixInvalid}
                  >
                    {closureTask.loading ? <RefreshCw size={14} className="animate-spin" /> : <Repeat size={14} />} Build closure from T
                  </button>
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                    If det(T) = 0, then p(0) = 0 and some root has no reciprocal; the engine rejects the closure instead of dividing by zero.
                  </p>
                  <div className="mt-3">
                    <p className="label mb-1.5">Matrix presets</p>
                    <div className="grid gap-1.5">
                      {CLOSURE_MATRIX_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => chooseClosureMatrixPreset(preset)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
                            matrixPresetId === preset.id && closureMode === 'matrix'
                              ? 'border-accent/50 bg-accent/[0.08]'
                              : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                          }`}
                        >
                          <span className="mono text-[11.5px] text-ink">{preset.label}</span>
                          <span className="text-[10px] text-muted">{preset.note}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <CoefRowEditor
                    coeffs={closureCoeffs}
                    onChange={(next) => {
                      setClosureCoeffs(next)
                      setClosurePolyPresetId('')
                      setClosureDirty(true)
                    }}
                    label="p(x)"
                  />
                  {closureDirty ? (
                    <p className="mt-2 rounded-lg border border-gold/35 bg-gold/[0.05] px-3 py-2 text-[10.5px] leading-relaxed text-gold">
                      Coefficients changed. Press <strong>Build closure from p(x)</strong> to update.
                    </p>
                  ) : null}
                  <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => runClosurePoly()} disabled={closureTask.loading}>
                    {closureTask.loading ? <RefreshCw size={14} className="animate-spin" /> : <Repeat size={14} />} Build closure from p(x)
                  </button>
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                    p(0) must be non-zero. The closure multiplies p(x) by xⁿ·p(1/x), whose coefficients are those of p in reverse order.
                  </p>
                  <div className="mt-3">
                    <p className="label mb-1.5">Polynomial presets</p>
                    <div className="grid gap-1.5">
                      {POLYNOMIAL_PRESETS.slice(0, 6).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => chooseClosurePolyPreset(preset)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
                            closurePolyPresetId === preset.id && closureMode === 'poly'
                              ? 'border-accent/50 bg-accent/[0.08]'
                              : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                          }`}
                        >
                          <span className="font-mono text-[11.5px] text-ink">{preset.label}</span>
                          <span className="text-[10px] text-muted">{preset.note}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
              <p className="eyebrow mb-1.5">No false claim of reciprocity</p>
              <p className="text-[11px] leading-relaxed text-muted">
                A characteristic polynomial of a 2×2 matrix is generally <strong className="text-ink/85">not</strong> reciprocal. The closure{' '}
                <span className="mono text-ink/85">q(x) = p(x)·xⁿ·p(1/x)</span> is a different, larger polynomial that is palindromic by construction; its
                roots are the roots of p together with their reciprocals. The engine reports p and q separately and proves the root-set relation numerically.
              </p>
              <Link to="/transformations" className="btn btn-ghost btn-sm mt-2.5 px-0">
                Take a matrix from Linear Transformations <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            {closureTask.error ? <ErrorBanner error={closureTask.error} title="Closure not defined for this input" onRetry={() => (closureMode === 'matrix' ? runClosureMatrix() : runClosurePoly())} /> : null}
            {closureTask.loading && !closure ? <LoadingBlock label="Multiplying p(x) by its reversed-coefficient partner…" rows={5} /> : null}

            {closure ? (
              <>
                <div className="card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="eyebrow">Reciprocal closure · {closure.source === 'matrix' ? 'characteristic polynomial of a 2×2 matrix' : 'polynomial seed'}</p>
                      <p className="mt-1 text-[13px] font-semibold text-ink">{closure.closure?.construction}</p>
                    </div>
                    <VerificationBadge source={{ verification: closureVerification(closure) }} />
                  </div>

                  <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.25fr)] lg:items-center">
                    <div className="rounded-xl border border-line/35 bg-bg/25 p-3">
                      <p className="label mb-1">Seed p</p>
                      <p className="mono text-[13px] leading-relaxed break-words text-ink/90">{closure.p_polynomial}</p>
                      <p className="mono mt-1 text-[10px] text-muted">[{closure.p_coeffs?.map((v) => formatNumber(v, { digits: 4 })).join(', ')}]</p>
                    </div>
                    <span className="mx-auto hidden text-[16px] text-muted lg:block">×</span>
                    <div className="rounded-xl border border-accent/30 bg-accent/[0.05] p-3">
                      <p className="label mb-1 text-accent/85">Closure q (palindromic, degree {closure.closure?.degree})</p>
                      <p className="mono text-[13px] leading-relaxed break-words text-ink">{closure.closure?.q_polynomial}</p>
                      <p className="mono mt-1 text-[10px] text-muted">[{closure.closure?.q?.map((v) => formatNumber(v, { digits: 4 })).join(', ')}]</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge tone={closure.closure?.recognition?.is_reciprocal ? 'success' : 'warning'} dot>
                      q recognised as {closure.closure?.recognition?.kind || 'not reciprocal'}
                    </Badge>
                    <Badge tone="neutral">{closure.closure?.recognition?.parity} degree</Badge>
                    {closure.closure?.factor_two ? <Badge tone="accent">common quadratic factor: {closure.closure.factor_two}</Badge> : null}
                    <Badge tone="neutral">p(0) ≠ 0</Badge>
                  </div>
                  <p className="mt-2.5 rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[11px] leading-relaxed text-muted">{closure.note}</p>

                  {closure.source === 'matrix' ? (
                    <div className="mt-3 rounded-xl border border-line/35 bg-bg/25 p-3.5">
                      <p className="label mb-2">Source 2×2 matrix and characteristic polynomial</p>
                      <div className="flex flex-wrap items-start gap-6">
                        <MatrixView matrix={closure.matrix} digits={5} caption="T" />
                        <div className="min-w-[200px] flex-1">
                          <dl className="grid gap-1.5 text-[11.5px] sm:grid-cols-2">
                            <div className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <dt className="text-muted">trace(T)</dt>
                              <dd className="mono">{formatNumber(closure.trace, { digits: 6 })}</dd>
                            </div>
                            <div className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <dt className="text-muted">det(T)</dt>
                              <dd className="mono">{formatNumber(closure.determinant, { digits: 6 })}</dd>
                            </div>
                          </dl>
                          <p className="mono mt-2 text-[12px] text-accent">
                            p(λ) = {closure.characteristic_polynomial?.polynomial_lambda}
                          </p>
                          <p className="mt-1 text-[10.5px] text-muted">
                            {closure.characteristic_polynomial?.equation} · {closure.characteristic_polynomial?.method} · coefficients [
                            {closure.characteristic_polynomial?.coeffs?.map((v) => formatNumber(v, { digits: 4 })).join(', ')}]
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                        The variable is λ for the matrix and x for the closure polynomial. The matrix p(λ) is the seed; it is not claimed to be palindromic.
                      </p>
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
                  <div className="card p-4">
                    <SectionTitle icon={CheckCircle2} hint="roots of p and roots of q were computed by independent algorithms">
                      Root set of the closure
                    </SectionTitle>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="label mb-1.5">Roots of seed p</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(closure.roots_of_p || []).map((root, index) => (
                            <span key={index} className="mono rounded-lg border border-line/40 bg-bg/40 px-2.5 py-1.5 text-[12.5px] text-ink/90">
                              {formatComplex(root, { digits: 6 })}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="label mb-1.5">Reciprocals 1 / r of the roots of p</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(closure.roots_of_p || []).map((root, index) => {
                            const value = toComplex(root)
                            const denominator = value.re * value.re + value.im * value.im
                            return (
                              <span key={index} className="mono rounded-lg border border-gold/30 bg-gold/[0.05] px-2.5 py-1.5 text-[12.5px] text-ink/90">
                                {formatComplex({ re: value.re / denominator, im: -value.im / denominator }, { digits: 6 })}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 rounded-lg border border-line/30 bg-bg/25 px-3 py-2.5">
                      <p className="text-[11.5px] text-ink/90">{closure.root_set_check?.name}</p>
                      <p className="mono mt-1 text-[11px] text-muted">
                        max set difference = {formatResidual(closure.root_set_check?.value)} ≤ tolerance {formatResidual(closure.root_set_check?.bound)} ·{' '}
                        {closure.root_set_check?.passed ? 'passed' : 'failed'}
                      </p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-muted">{closure.root_set_check?.detail}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(closure.solution?.root_rows || []).map((row, index) => (
                        <span key={index} className="mono rounded-lg border border-accent/30 bg-accent/[0.06] px-2.5 py-1.5 text-[12.5px] text-ink">
                          {formatComplex(row.value, { digits: 6 })}
                          {row.multiplicity > 1 ? <span className="ml-1 text-[9.5px] text-muted">×{row.multiplicity}</span> : null}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                      Every reciprocal pair r, 1/r of the seed appears in the roots of q. When the seed root is itself ±1, it stays fixed under reciprocation.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="card p-4">
                      <SectionTitle icon={Compass} hint="roots of q plotted">
                        Root plot of q
                      </SectionTitle>
                      <RootPlane roots={closure.solution?.root_rows || closure.solution?.roots} ariaLabel="Roots of the closure polynomial q" />
                    </div>
                    <VerificationPanel source={{ verification: closureVerification(closure) }} title="Closure verification" compact />
                  </div>
                </div>

                <Disclosure
                  title="How q was solved"
                  subtitle={closure.solution?.method || 'substitution u = x + 1/x'}
                  icon={Layers}
                  defaultOpen={false}
                >
                  <div className="grid gap-4 lg:grid-cols-2">
                    <ol className="space-y-2">
                      {(closure.solution?.steps || []).map((step, index) => (
                        <li key={index} className="flex gap-3 rounded-lg border border-line/30 bg-bg/30 px-3 py-2.5">
                          <span className="mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/[0.08] text-[10px] text-accent">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12px] font-medium text-ink/90">{step.title}</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{step.detail}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                    <div className="space-y-3">
                      <div>
                        <p className="label mb-1.5">u-polynomial of the closure</p>
                        <p className="mono rounded-lg border border-accent/25 bg-accent/[0.05] px-3 py-2 text-[12px] text-ink">
                          {closure.solution?.u_polynomial_string}
                        </p>
                        <p className="mt-1 text-[10.5px] text-muted">
                          u-roots: {(closure.solution?.u_roots || []).map((root) => formatComplex(root, { digits: 6 })).join(',  ')}
                        </p>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(closure.solution?.quadratics || []).map((quad, index) => (
                          <div key={index} className="rounded-xl border border-line/35 bg-bg/25 p-3">
                            <p className="mono text-[11.5px] text-ink">u = {formatComplex(quad.u ?? quad.u_value, { digits: 5 })}</p>
                            <p className="mono mt-1 text-[11px] text-accent/90">{quad.equation}</p>
                            <p className="mt-1 text-[10.5px] text-muted">{quad.nature}</p>
                          </div>
                        ))}
                      </div>
                      <ul className="space-y-1.5">
                        {(closure.solution?.notes || []).map((note, index) => (
                          <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                            <Info size={12} className="mt-0.5 shrink-0 text-muted/70" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Disclosure>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setCoeffs(closure.closure.q)
                      setPresetId('')
                      setDirty(false)
                      setTab('equations')
                      solveEquation(closure.closure.q)
                    }}
                  >
                    <Calculator size={12} /> Solve q on the reciprocal-equation tab <ArrowRight size={12} />
                  </button>
                  <Link to="/eigen" className="btn btn-ghost btn-sm">
                    Open Eigenvalue Analysis <ArrowRight size={12} />
                  </Link>
                </div>
              </>
            ) : null}

            {!closure && !closureTask.loading && !closureTask.error ? (
              <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
                <Repeat size={22} className="text-accent" />
                <h3 className="mt-3 text-[14px] font-semibold text-ink">Choose a 2×2 matrix or a polynomial</h3>
                <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                  Press Build closure to construct q(x) = p(x)·xⁿ·p(1/x), solve it, and verify that its roots are exactly the roots of p together with their
                  reciprocals.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
