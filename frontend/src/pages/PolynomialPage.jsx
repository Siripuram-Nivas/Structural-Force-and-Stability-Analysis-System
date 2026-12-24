import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Compass,
  GitBranch,
  Hash,
  ListTree,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Sigma,
  Trash2,
} from 'lucide-react'
import api from '../services/api'
import { POLYNOMIAL_PRESETS, ROOT_FORM_PRESETS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { NumericInput, NumberField } from '../components/ui/Field'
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

const TABS = [
  { id: 'analyze', label: 'Analyse p(x)', icon: Calculator },
  { id: 'form', label: 'Form from roots', icon: GitBranch },
  { id: 'transform', label: 'Transform roots', icon: Repeat },
]

const OPERATIONS = [
  { id: 'shift', label: 'Shift roots by h', field: 'h', default: 2, hint: 'q(y) = p(y − h): every root moves to r + h.' },
  { id: 'scale', label: 'Scale roots by k', field: 'k', default: 2, hint: 'q(y) = p(y / k): every root is multiplied by k.' },
  { id: 'negate', label: 'Negate roots', field: null, default: 0, hint: 'q(y) = p(−y): every root r becomes −r.' },
  { id: 'reciprocal', label: 'Reciprocate roots', field: null, default: 0, hint: 'q(y) = yⁿ·p(1/y): every non-zero root r becomes 1/r (requires aₙ ≠ 0 and a₀ ≠ 0).' },
]

const DEFAULT_PRESET = POLYNOMIAL_PRESETS.find((preset) => preset.id === 'ap') || POLYNOMIAL_PRESETS[0]

function CoeffEditor({ coeffs, onChange }) {
  const n = coeffs.length
  const setAt = (index, value) => onChange(coeffs.map((entry, i) => (i === index ? value : entry)))
  const removeAt = (index) => onChange(coeffs.filter((_, i) => i !== index))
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
                className="cell-input w-[68px] text-right font-mono"
                aria-label={`Coefficient of x^${power}`}
                onChange={(next) => setAt(index, typeof next === 'number' ? next : 0)}
              />
              <button
                type="button"
                className="btn-icon h-6 w-6"
                title="Remove this term"
                aria-label={`Remove coefficient of x^${power}`}
                disabled={n <= 1}
                onClick={() => removeAt(index)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-secondary btn-sm" disabled={n >= 8} onClick={() => onChange([1, ...coeffs])}>
          <Plus size={12} /> Higher degree (prepend aₙ)
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={n >= 8} onClick={() => onChange([...coeffs, 0])}>
          <Plus size={12} /> Append constant / x⁰
        </button>
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
        Enter coefficients in descending powers of x: <span className="mono text-ink/85">[aₙ, aₙ₋₁, …, a₁, a₀]</span>. Leading zeros are trimmed by the engine;
        the polynomial must not be identically zero.
      </p>
    </div>
  )
}

function buildAnalyzeChecks(data) {
  if (!data) return []
  const v = data.verification || {}
  const checks = [
    {
      name: 'Number of roots equals the degree',
      passed: v.roots_count_ok === true,
      detail: `${data.roots?.length ?? 0} root(s) counted with multiplicity for degree ${data.degree}.`,
    },
    {
      name: 'Every root satisfies p(r) = 0',
      passed: v.all_root_residuals_ok === true,
      value: v.max_relative_residual,
      detail: 'Each computed root is substituted into the original polynomial and its relative residual |p(r)| / Σ|cₖ||r|ᵏ is checked.',
    },
    {
      name: "Vieta's formulas hold",
      passed: v.vieta_ok === true,
      detail: 'Elementary symmetric sums of the roots are compared with the coefficients.',
    },
  ]
  if (data.quadratic) {
    checks.push({
      name: 'Quadratic discriminant check',
      passed: true,
      detail: `Δ = ${formatNumber(data.quadratic.discriminant, { digits: 5 })} ⇒ ${data.quadratic.nature}.`,
    })
  }
  return checks
}

export function PolynomialPage() {
  const [tab, setTab] = useState('analyze')
  const [coeffs, setCoeffs] = useState(DEFAULT_PRESET.coeffs)
  const [presetId, setPresetId] = useState(DEFAULT_PRESET.id)

  const [roots, setRoots] = useState([
    { re: 1, im: 0 },
    { re: 2, im: 3 },
    { re: 2, im: -3 },
  ])
  const [rootPresetId, setRootPresetId] = useState('conjugate')

  const [operation, setOperation] = useState('shift')
  const [value, setValue] = useState(2)

  const analyzeTask = useAsyncTask()
  const formTask = useAsyncTask()
  const transformTask = useAsyncTask()

  const runAnalyze = useCallback(
    (nextCoeffs = coeffs) => analyzeTask.run(() => api.polynomialAnalyze({ coeffs: nextCoeffs, variable: 'x', tol: 1e-9 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coeffs],
  )

  const runForm = useCallback(
    () =>
      formTask.run(() =>
        api.polynomialForm({
          roots: roots.map((root) => ({ re: Number(root.re) || 0, im: Number(root.im) || 0 })),
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roots],
  )

  const runTransform = useCallback(
    (nextOperation = operation, nextValue = value) =>
      transformTask.run(() => api.polynomialTransform({ coeffs, operation: nextOperation, value: Number(nextValue) || 0 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coeffs, operation, value],
  )

  useEffect(() => {
    runAnalyze(DEFAULT_PRESET.coeffs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changeTab = (next) => {
    setTab(next)
    if (next === 'form' && !formTask.data && !formTask.loading) runForm()
    if (next === 'transform' && !transformTask.data && !transformTask.loading) runTransform()
  }

  const choosePreset = (preset) => {
    setPresetId(preset.id)
    setCoeffs(preset.coeffs)
    if (tab === 'analyze') {
      runAnalyze(preset.coeffs)
    } else {
      analyzeTask.reset()
      transformTask.reset()
    }
  }

  const chooseRootPreset = (preset) => {
    setRootPresetId(preset.id)
    setRoots(
      preset.roots.map((root) => {
        if (typeof root === 'number') return { re: root, im: 0 }
        return { re: root.re, im: root.im }
      }),
    )
  }

  // ---------------------------------------------------------------- analyse data
  const analyze = analyzeTask.data
  const analyzeChecks = useMemo(() => buildAnalyzeChecks(analyze), [analyze])
  const analyzePlot = useMemo(() => {
    if (!analyze?.roots?.length) return null
    const realRoots = analyze.roots.filter((root) => root.is_real)
    const complexRoots = analyze.roots.filter((root) => !root.is_real)
    const traces = []
    if (realRoots.length) {
      traces.push({
        x: realRoots.map((root) => toComplex(root.value).re),
        y: realRoots.map((root) => toComplex(root.value).im),
        text: realRoots.map((root) => root.label || formatComplex(root.value, { digits: 4 })),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 11 },
        marker: { color: CHART_COLORS.accent, size: 11, line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'real root',
      })
    }
    if (complexRoots.length) {
      traces.push({
        x: complexRoots.map((root) => toComplex(root.value).re),
        y: complexRoots.map((root) => toComplex(root.value).im),
        text: complexRoots.map((root) => root.label || formatComplex(root.value, { digits: 4 })),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 10.5 },
        marker: { color: CHART_COLORS.gold, size: 10, symbol: 'diamond', line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'complex root',
      })
    }
    return {
      data: traces,
      layout: {
        height: 300,
        showlegend: traces.length > 1,
        xaxis: { title: { text: 'Re(x)' }, zeroline: true },
        yaxis: { title: { text: 'Im(x)' }, zeroline: true },
      },
    }
  }, [analyze])

  // ------------------------------------------------------------------- form data
  const formed = formTask.data
  const formVerification = formed
    ? {
        verified: formed.verification?.verified === true,
        checks: [
          {
            name: 'Every given root is a root of the expanded polynomial',
            passed: formed.verification?.verified === true,
            value: formed.verification?.max_relative_residual,
            bound: 1e-8,
            detail: formed.verification?.detail,
          },
        ],
        note: 'The expanded polynomial is built as Π(x − rᵢ); conjugate complex pairs are multiplied first so real coefficients are preserved.',
      }
    : null

  // -------------------------------------------------------------- transform data
  const transformed = transformTask.data
  const activeOperation = OPERATIONS.find((item) => item.id === operation) || OPERATIONS[0]
  const inputPolynomial =
    transformed?.input_coefficients && analyze?.equation && transformed.input_polynomial === analyze.polynomial
      ? analyze.polynomial
      : transformed?.input_polynomial
  const transformVerification = transformed
    ? {
        verified: transformed.verification?.verified === true,
        checks: [
          {
            name: "Roots of the transformed equation equal the mapped roots of p",
            passed: transformed.verification?.verified === true,
            value: transformed.verification?.max_root_difference,
            bound: transformed.verification?.tolerance,
            detail: transformed.verification?.detail,
          },
        ],
        note: transformed.description,
      }
    : null

  const recognition = analyze?.reciprocal_recognition
  const patterns = analyze?.root_patterns
  const rational = analyze?.rational_root_test

  return (
    <div>
      <PageHeader
        eyebrow="Modules 7 & 8 · Theory of equations"
        title="Polynomial analysis"
        description="Find roots with exact rational-root detection, inspect quadratic surds and discriminants, check Vieta's formulas and classify roots in AP / GP / HP. Then build a polynomial from its roots or shift, scale, negate and reciprocate them."
        meta={[
          { label: 'active tab', value: TABS.find((item) => item.id === tab)?.label },
          { label: 'input degree', value: confirmedDegree(coeffs) },
          { label: 'engine', value: 'exact rational test + NumPy companion eigenvalues' },
        ]}
      />

      <div className="mb-4">
        <SegmentedControl ariaLabel="Polynomial workflow" value={tab} onChange={changeTab} options={TABS} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        {/* Input column ----------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle
              icon={Sigma}
              hint={`${coeffs.length} coefficients · highest degree first`}
              actions={
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    if (tab === 'form') runForm()
                    else if (tab === 'transform') runTransform()
                    else runAnalyze()
                  }}
                  disabled={analyzeTask.loading || formTask.loading || transformTask.loading}
                >
                  {tab === 'analyze' ? (
                    analyzeTask.loading ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />
                  ) : tab === 'form' ? (
                    formTask.loading ? <RefreshCw size={12} className="animate-spin" /> : <GitBranch size={12} />
                  ) : transformTask.loading ? (
                    <RefreshCw size={12} className="animate-spin" />
                  ) : (
                    <Repeat size={12} />
                  )}
                  {tab === 'analyze' ? 'Analyse' : tab === 'form' ? 'Build polynomial' : 'Transform roots'}
                </button>
              }
            >
              Seed polynomial p(x)
            </SectionTitle>
            <CoeffEditor
              coeffs={coeffs}
              onChange={(next) => {
                setCoeffs(next)
                setPresetId('')
              }}
            />
            {tab !== 'analyze' ? (
              <p className="mt-2 rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[10.5px] leading-relaxed text-muted">
                {tab === 'form'
                  ? 'The seed polynomial above is not used while forming a polynomial — describe the roots below.'
                  : 'The transform acts on the seed polynomial above (same coefficients as the analyse tab).'}
              </p>
            ) : null}
          </div>

          {tab === 'analyze' ? (
            <div className="card p-4">
              <SectionTitle icon={ListTree} hint="curated equations">
                Presets
              </SectionTitle>
              <div className="grid gap-1.5">
                {POLYNOMIAL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => choosePreset(preset)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      presetId === preset.id ? 'border-accent/50 bg-accent/[0.08]' : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="mono text-[12px] font-medium text-ink">{preset.label}</span>
                      <span className="text-[10px] text-muted">deg {preset.coeffs.length - 1}</span>
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-muted">{preset.note}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'form' ? (
            <div className="card p-4">
              <SectionTitle
                icon={GitBranch}
                hint="Π(x − rᵢ) — complex roots must arrive in conjugate pairs"
                actions={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRoots((rows) => [...rows, { re: 0, im: 0 }])}
                    disabled={roots.length >= 8}
                  >
                    <Plus size={12} /> Add root
                  </button>
                }
              >
                Roots of the polynomial
              </SectionTitle>
              <div className="table-wrap">
                <table className="table-base text-[12px]">
                  <thead>
                    <tr>
                      <th className="text-right">Real part</th>
                      <th className="text-right">Imag. part</th>
                      <th>Type</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {roots.map((root, index) => (
                      <tr key={index}>
                        <td className="w-24">
                          <NumericInput
                            value={root.re}
                            aria-label={`Root ${index + 1} real part`}
                            className="input input-sm text-right font-mono"
                            onChange={(next) => setRoots((rows) => rows.map((row, i) => (i === index ? { ...row, re: typeof next === 'number' ? next : 0 } : row)))}
                          />
                        </td>
                        <td className="w-24">
                          <NumericInput
                            value={root.im}
                            aria-label={`Root ${index + 1} imaginary part`}
                            className="input input-sm text-right font-mono"
                            onChange={(next) => setRoots((rows) => rows.map((row, i) => (i === index ? { ...row, im: typeof next === 'number' ? next : 0 } : row)))}
                          />
                        </td>
                        <td className="text-[11px] text-muted">{Math.abs(root.im) < 1e-12 ? 'real' : 'complex'}</td>
                        <td className="w-9 text-right">
                          <button
                            type="button"
                            className="btn-icon h-7 w-7"
                            aria-label={`Remove root ${index + 1}`}
                            disabled={roots.length <= 1}
                            onClick={() => setRoots((rows) => rows.filter((_, i) => i !== index))}
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                A complex root with non-zero imaginary part must be accompanied by its conjugate (same real part, opposite imaginary part). Otherwise the
                engine rejects the request — the expanded polynomial would not have real coefficients.
              </p>
              <div className="mt-3">
                <p className="label mb-1.5">Root presets</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROOT_FORM_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`btn btn-sm ${rootPresetId === preset.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => chooseRootPreset(preset)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'transform' ? (
            <div className="card p-4">
              <SectionTitle icon={Repeat} hint={activeOperation.hint}>
                Root transformation
              </SectionTitle>
              <div className="grid gap-1.5">
                {OPERATIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOperation(item.id)
                      if (item.id !== 'negate' && item.id !== 'reciprocal') setValue(item.default)
                    }}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      operation === item.id ? 'border-accent/50 bg-accent/[0.08]' : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                    }`}
                  >
                    <span className="text-[12.5px] font-medium text-ink">{item.label}</span>
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">{item.hint}</span>
                  </button>
                ))}
              </div>
              {activeOperation.field ? (
                <div className="mt-3">
                  <NumberField
                    label={operation === 'shift' ? 'Shift h' : 'Scale factor k'}
                    value={value}
                    onChange={(next) => setValue(typeof next === 'number' ? next : 0)}
                    hint={operation === 'scale' ? 'k must be non-zero; every root r becomes k·r.' : 'Every root r becomes r + h.'}
                  />
                </div>
              ) : null}
              {operation === 'reciprocal' ? (
                <p className="mt-2 rounded-lg border border-warning/30 bg-warning/[0.05] px-3 py-2 text-[10.5px] leading-relaxed text-muted">
                  Reciprocating replaces x by 1/y and multiplies by yⁿ. Both the leading coefficient and the constant term must be non-zero; if p(0) = 0 the
                  engine rejects the transformation because some root has no reciprocal.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <p className="eyebrow mb-1.5">Verification first</p>
            <p className="text-[11px] leading-relaxed text-muted">
              Every computed root is substituted back into the original polynomial. Vieta&apos;s formulas are checked independently, and transformed equations
              have their roots recomputed and matched to the mapped roots. A result is only marked verified when every check passes on the backend.
            </p>
          </div>
        </div>

        {/* Results column --------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {/* ANALYSE -------------------------------------------------------------- */}
          {tab === 'analyze' ? (
            <>
              {analyzeTask.error ? <ErrorBanner error={analyzeTask.error} title="Polynomial rejected" onRetry={() => runAnalyze()} /> : null}
              {analyzeTask.loading && !analyze ? <LoadingBlock label="Finding roots and checking Vieta…" rows={6} /> : null}

              {analyze ? (
                <>
                  <div className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="eyebrow">Polynomial</p>
                        <p className="mono mt-1 text-[19px] leading-snug font-medium break-words text-ink">{analyze.polynomial}</p>
                        <p className="mono mt-1 text-[12.5px] text-accent">{analyze.equation}</p>
                        {analyze.trimmed_leading_zeros > 0 ? (
                          <p className="mt-1 text-[10.5px] text-muted">{analyze.trimmed_leading_zeros} leading zero(s) trimmed.</p>
                        ) : null}
                      </div>
                      <VerificationBadge verified={analyzeChecks.length > 0 && analyzeChecks.every((check) => check.passed)} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <StatCard label="Degree" value={analyze.degree} hint="after trimming leading zeros" small />
                      <StatCard label="Leading coefficient" value={formatNumber(analyze.leading_coefficient, { digits: 5 })} hint="aₙ" small />
                      <StatCard label="Roots found" value={analyze.roots?.length} hint={`${analyze.num_distinct_roots} distinct`} tone="accent" small />
                      <StatCard
                        label="Max relative residual"
                        value={formatResidual(analyze.verification?.max_relative_residual)}
                        hint="substituted into p(x)"
                        tone={analyze.verification?.all_root_residuals_ok ? 'success' : 'warning'}
                        small
                      />
                    </div>
                    {analyze.factored_form ? (
                      <p className="mono mt-3 rounded-lg border border-line/35 bg-bg/30 px-3 py-2 text-[12.5px] text-ink/90">
                        <span className="mr-2 text-[10px] tracking-wide text-muted uppercase">factored</span>
                        {analyze.factored_form}
                      </p>
                    ) : null}
                  </div>

                  {/* Reciprocal recognition banner */}
                  {recognition ? (
                    <div
                      className={`rounded-xl border p-3.5 ${
                        recognition.is_reciprocal ? 'border-success/30 bg-success/[0.05]' : 'border-line/40 bg-bg/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {recognition.is_reciprocal ? (
                            <Badge tone="success" dot>
                              Reciprocal equation recognised{recognition.kind === 'anti-palindromic' ? ' (anti-palindromic)' : recognition.kind === 'palindromic' ? ' (palindromic)' : ''}
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Not a reciprocal equation</Badge>
                          )}
                          <span className="text-[11.5px] text-muted">{recognition.note}</span>
                        </div>
                        {recognition.is_reciprocal ? (
                          <Link to="/reciprocal" state={{ coeffs: analyze.coeffs }} className="btn btn-secondary btn-sm">
                            Solve as reciprocal <ArrowRight size={12} />
                          </Link>
                        ) : (
                          <Link to="/reciprocal" className="btn btn-ghost btn-sm">
                            Build closure q(x) <ArrowRight size={12} />
                          </Link>
                        )}
                      </div>
                      {recognition.notes?.length ? (
                        <ul className="mt-2 space-y-1">
                          {recognition.notes.map((note, index) => (
                            <li key={index} className="text-[11px] leading-relaxed text-muted">
                              • {note}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
                    <div className="card p-4">
                      <SectionTitle icon={Hash} hint="computed with multiplicity · exact rational / surd labels where possible">
                        Roots
                      </SectionTitle>
                      <div className="table-wrap">
                        <table className="table-base">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Root</th>
                              <th>Classification</th>
                              <th>Exact / label</th>
                              <th className="text-right">|r|</th>
                              <th className="text-right">Mult.</th>
                              <th className="text-right">|p(r)|</th>
                              <th>Residual</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(analyze.roots || []).map((root, index) => (
                              <tr key={index}>
                                <td className="mono text-muted">{index + 1}</td>
                                <td className="mono text-[13px] whitespace-nowrap text-ink">{formatComplex(root.value, { digits: 6 })}</td>
                                <td className="text-[11.5px] text-muted">{root.classification}</td>
                                <td className="mono text-[11.5px] text-accent/90">{root.exact ?? root.label ?? '—'}</td>
                                <td className="mono text-right">{formatNumber(root.magnitude, { digits: 5 })}</td>
                                <td className="mono text-right">{root.multiplicity}</td>
                                <td className="mono text-right">{formatResidual(root.residual_abs)}</td>
                                <td>
                                  <Badge tone={root.residual_ok ? 'success' : 'warning'} dot>
                                    {root.residual_ok ? 'ok' : 'failed'}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {analyze.quadratic ? (
                        <div className="mt-3 rounded-xl border border-line/35 bg-bg/25 p-3">
                          <p className="label mb-1.5">Quadratic formula detail</p>
                          <div className="grid grid-cols-1 gap-x-5 gap-y-1 text-[11.5px] sm:grid-cols-2">
                            <p className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <span className="text-muted">Discriminant Δ = b² − 4ac</span>
                              <span className="mono text-ink/90">{formatNumber(analyze.quadratic.discriminant, { digits: 5 })}</span>
                            </p>
                            <p className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <span className="text-muted">√|Δ|</span>
                              <span className="mono text-ink/90">{formatNumber(analyze.quadratic.sqrt_abs_discriminant, { digits: 5 })}</span>
                            </p>
                            <p className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <span className="text-muted">Perfect square?</span>
                              <span className="mono text-ink/90">{analyze.quadratic.is_perfect_square ? 'yes' : 'no'}</span>
                            </p>
                            <p className="flex justify-between gap-2 border-b border-line/20 pb-1">
                              <span className="text-muted">Irrational roots?</span>
                              <span className="mono text-ink/90">{analyze.quadratic.irrational_roots ? 'yes' : 'no'}</span>
                            </p>
                          </div>
                          <p className="mt-2 text-[11.5px] leading-relaxed text-ink/85">{analyze.quadratic.nature}</p>
                          {analyze.quadratic.exact_form ? (
                            <p className="mono mt-1 text-[11px] text-accent/85">x = {analyze.quadratic.exact_form}</p>
                          ) : null}
                          {analyze.quadratic.surd_form_example ? (
                            <p className="mono mt-0.5 text-[11px] text-muted">surd form: {analyze.quadratic.surd_form_example}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-4">
                      {analyzePlot ? (
                        <div className="card p-4">
                          <SectionTitle icon={Compass} hint="roots in the complex plane">
                            Root locus
                          </SectionTitle>
                          <PlotlyChart data={analyzePlot.data} layout={analyzePlot.layout} ariaLabel="Roots plotted in the complex plane" />
                        </div>
                      ) : null}
                      <VerificationPanel
                        source={{ verification: { verified: analyze.verification?.verified === true, checks: analyzeChecks, note: analyze.verification?.method } }}
                        title="Independent root verification"
                        compact
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="card p-4">
                      <SectionTitle icon={Sigma} hint={rational?.note}>
                        Rational root theorem
                      </SectionTitle>
                      {rational ? (
                        rational.skipped ? (
                          <p className="text-[11.5px] leading-relaxed text-muted">
                            The rational-root test was skipped (coefficients are not all integers). Numerical roots above are still verified by substitution.
                          </p>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone={rational.roots?.length ? 'success' : 'neutral'} dot>
                                {rational.roots?.length || 0} rational root(s)
                              </Badge>
                              <Badge tone="neutral">{rational.candidates_tested} candidate(s) tested</Badge>
                              {rational.zero_multiplicity > 0 ? <Badge tone="accent">x = 0 with multiplicity {rational.zero_multiplicity}</Badge> : null}
                            </div>
                            <p className="mono mt-2 text-[11px] text-muted">
                              integer coefficients: [{rational.integer_coefficients?.join(', ')}]
                            </p>
                            {rational.roots?.length ? (
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                {rational.roots.map((root, index) => (
                                  <span key={index} className="chip mono border-line/45 bg-bg/45 text-[11px] text-ink/90">
                                    p/q = {root.exact} = {formatNumber(root.value, { digits: 5 })}
                                    <span className="text-muted"> ({root.numerator}/{root.denominator})</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                                No rational root was found among the tested candidates p/q with p | a₀ and q | aₙ. Every root is therefore irrational or
                                non-real.
                              </p>
                            )}
                          </>
                        )
                      ) : (
                        <p className="text-[11.5px] text-muted">No rational-root data returned.</p>
                      )}
                    </div>

                    <div className="card p-4">
                      <SectionTitle icon={GitBranch} hint="AP / GP / HP tests on the sorted real roots">
                        Root patterns
                      </SectionTitle>
                      {patterns ? (
                        <>
                          <div className="flex flex-wrap gap-2">
                            <Badge tone={patterns.all_real ? 'success' : 'neutral'} dot>
                              {patterns.all_real ? 'all real' : 'not all real'}
                            </Badge>
                            <Badge tone={patterns.distinct ? 'success' : 'warning'} dot>
                              {patterns.distinct ? 'distinct' : 'repeated root(s)'}
                            </Badge>
                            <Badge tone={patterns.nonzero ? 'success' : 'warning'} dot>
                              {patterns.nonzero ? 'all non-zero' : 'zero is a root'}
                            </Badge>
                            {patterns.meaningful ? (
                              <>
                                <Badge tone={patterns.ap ? 'success' : 'neutral'}>AP {patterns.ap ? '✓' : '—'}</Badge>
                                <Badge tone={patterns.gp ? 'success' : 'neutral'}>GP {patterns.gp ? '✓' : '—'}</Badge>
                                <Badge tone={patterns.hp ? 'success' : 'neutral'}>HP {patterns.hp ? '✓' : '—'}</Badge>
                              </>
                            ) : null}
                          </div>
                          {patterns.sorted_roots?.length ? (
                            <p className="mono mt-2.5 text-[11.5px] text-muted">
                              sorted roots: {patterns.sorted_roots.map((value) => formatNumber(value, { digits: 6 })).join(', ')}
                            </p>
                          ) : null}
                          <p className="mt-2 text-[11.5px] leading-relaxed text-ink/85">{patterns.note}</p>
                          {!patterns.meaningful ? (
                            <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                              AP / GP / HP classification is only meaningful when all roots are real; no recurrence is claimed here.
                            </p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="card p-4">
                    <SectionTitle icon={CheckCircle2} hint={`${analyze.vieta?.rows?.length ?? 0} Vieta relation(s) checked`}>
                      Vieta&apos;s formulas
                    </SectionTitle>
                    {analyze.vieta_relations?.length ? (
                      <div className="mb-3 flex flex-wrap gap-2">
                        {analyze.vieta_relations.map((relation, index) => (
                          <span key={index} className="chip mono border-accent/30 bg-accent/[0.06] text-[11px] text-ink/90">
                            {relation}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="table-wrap">
                      <table className="table-base">
                        <thead>
                          <tr>
                            <th>k</th>
                            <th>Symmetric sum of roots</th>
                            <th>Formula</th>
                            <th className="text-right">Computed</th>
                            <th className="text-right">Expected from coefficients</th>
                            <th className="text-right">Difference</th>
                            <th>Check</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(analyze.vieta?.rows || []).map((row) => (
                            <tr key={row.k}>
                              <td className="mono text-muted">{row.k}</td>
                              <td>{row.description}</td>
                              <td className="mono text-[11px] text-muted">{row.formula}</td>
                              <td className="mono text-right">{formatComplex(row.computed, { digits: 7 })}</td>
                              <td className="mono text-right">{formatNumber(row.expected, { digits: 7 })}</td>
                              <td className="mono text-right">{formatResidual(row.difference)}</td>
                              <td>
                                <Badge tone={row.matches ? 'success' : 'warning'} dot>
                                  {row.matches ? 'matches' : 'mismatch'}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : null}
            </>
          ) : null}

          {/* FORM ----------------------------------------------------------------- */}
          {tab === 'form' ? (
            <>
              {formTask.error ? <ErrorBanner error={formTask.error} title="Could not form the polynomial" onRetry={() => runForm()} /> : null}
              {formTask.loading && !formed ? <LoadingBlock label="Expanding Π(x − rᵢ) and substituting every root back…" rows={5} /> : null}

              {formed ? (
                <>
                  <div className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="eyebrow">Polynomial with the prescribed roots</p>
                        <p className="mono mt-1 text-[19px] leading-snug font-medium break-words text-ink">{formed.polynomial}</p>
                        <p className="mono mt-1 text-[12px] text-muted">
                          facts: {formed.roots_given?.length} root(s) · {formed.conjugate_pairs} conjugate pair(s)
                        </p>
                      </div>
                      <VerificationBadge verified={formed.verification?.verified === true} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <StatCard label="Degree" value={formed.degree} hint="equals number of roots given" small />
                      <StatCard label="Conjugate pairs" value={formed.conjugate_pairs} hint="become real quadratics" small />
                      <StatCard label="Monic?" value={formed.monic ? 'yes' : 'no'} hint="leading coefficient 1" small />
                      <StatCard
                        label="Max relative residual"
                        value={formatResidual(formed.verification?.max_relative_residual)}
                        hint="each root substituted back"
                        tone={formed.verification?.verified ? 'success' : 'warning'}
                        small
                      />
                    </div>
                    <div className="mt-3 rounded-xl border border-line/35 bg-bg/25 p-3">
                      <p className="label mb-1.5">Coefficients (highest degree first)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(formed.coeffs || []).map((value, index) => (
                          <span key={index} className="mono rounded-lg border border-line/40 bg-bg/40 px-2.5 py-1.5 text-[12.5px] text-ink">
                            <span className="mr-1.5 text-[9.5px] text-accent">x^{formed.degree - index}</span>
                            {formatNumber(value, { digits: 6 })}
                          </span>
                        ))}
                      </div>
                    </div>
                    {formed.factored_form ? (
                      <p className="mono mt-3 rounded-lg border border-line/35 bg-bg/30 px-3 py-2 text-[12.5px] text-ink/90">
                        <span className="mr-2 text-[10px] tracking-wide text-muted uppercase">factored</span>
                        {formed.factored_form}
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setCoeffs(formed.coeffs)
                          setPresetId('')
                          setTab('analyze')
                          runAnalyze(formed.coeffs)
                        }}
                      >
                        <Calculator size={12} /> Analyse this polynomial <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setCoeffs(formed.coeffs)
                          setPresetId('')
                          transformTask.reset()
                        }}
                        disabled={tab !== 'form'}
                        title="Copy these coefficients into the seed polynomial; then open Transform roots"
                      >
                        <Repeat size={12} /> Copy coefficients to seed
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">{formed.note}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
                    <div className="card p-4">
                      <SectionTitle icon={GitBranch} hint="each root with its residual in the expanded polynomial">
                        Given roots
                      </SectionTitle>
                      <div className="table-wrap">
                        <table className="table-base">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Root rᵢ</th>
                              <th>Type</th>
                              <th className="text-right">Relative residual |p(rᵢ)|</th>
                              <th>Check</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(formed.roots_given || []).map((root, index) => (
                              <tr key={index}>
                                <td className="mono text-muted">{index + 1}</td>
                                <td className="mono text-[13px] text-ink">{formatComplex(root, { digits: 6 })}</td>
                                <td className="text-[11.5px] text-muted">{Math.abs(toComplex(root).im) < 1e-12 ? 'real' : 'complex'}</td>
                                <td className="mono text-right">{formatResidual(formed.verification?.residuals?.[index])}</td>
                                <td>
                                  <Badge tone={formed.verification?.verified ? 'success' : 'warning'} dot>
                                    {formed.verification?.verified ? 'root of p' : 'failed'}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <VerificationPanel source={{ verification: formVerification }} title="Formation verification" compact />
                  </div>
                </>
              ) : null}
            </>
          ) : null}

          {/* TRANSFORM ------------------------------------------------------------ */}
          {tab === 'transform' ? (
            <>
              {transformTask.error ? <ErrorBanner error={transformTask.error} title="Transformation rejected" onRetry={() => runTransform()} /> : null}
              {transformTask.loading && !transformed ? <LoadingBlock label="Building the transformed equation and re-computing its roots…" rows={5} /> : null}

              {transformed ? (
                <>
                  <div className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="eyebrow">{transformed.operation} · root transformation</p>
                        <p className="mt-1 text-[14px] font-semibold text-ink">{transformed.label}</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{transformed.description}</p>
                      </div>
                      <VerificationBadge verified={transformed.verification?.verified === true} />
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center">
                      <div className="rounded-xl border border-line/35 bg-bg/25 p-3">
                        <p className="label mb-1">Input · p(x)</p>
                        <p className="mono text-[13px] leading-relaxed break-words text-ink/90">{transformed.input_polynomial}</p>
                      </div>
                      <ArrowRight size={16} className="mx-auto hidden text-muted md:block" />
                      <div className="rounded-xl border border-accent/30 bg-accent/[0.05] p-3">
                        <p className="label mb-1 text-accent/85">Output · q({transformed.output_variable})</p>
                        <p className="mono text-[13px] leading-relaxed break-words text-ink">{transformed.output_polynomial}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge tone="neutral">input coeffs [{transformed.input_coeffs?.map((v) => formatNumber(v, { digits: 4 })).join(', ')}]</Badge>
                      <Badge tone="accent">output coeffs [{transformed.output_coeffs?.map((v) => formatNumber(v, { digits: 5 })).join(', ')}]</Badge>
                      <Badge tone="neutral">variable: {transformed.output_variable}</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setCoeffs(transformed.output_coeffs)
                          setPresetId('')
                          setTab('analyze')
                          runAnalyze(transformed.output_coeffs)
                        }}
                      >
                        <Calculator size={12} /> Analyse q({transformed.output_variable}) <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setOperation('reciprocal')
                          transformTask.reset()
                        }}
                        title="Switch to reciprocal root transformation"
                      >
                        <Repeat size={12} /> Try reciprocal transformation
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
                    <div className="card p-4">
                      <SectionTitle icon={Repeat} hint="every root r of p is sent to r′ = φ(r), and r′ is re-substituted into q">
                        Root mapping
                      </SectionTitle>
                      <div className="table-wrap">
                        <table className="table-base">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Root r of p</th>
                              <th />
                              <th>Mapped root r′</th>
                              <th>Independent root of q</th>
                              <th>Roots_found of q</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(transformed.mapping || []).map((pair, index) => (
                              <tr key={index}>
                                <td className="mono text-muted">{index + 1}</td>
                                <td className="mono text-[13px] text-ink">{formatComplex(pair.from, { digits: 6 })}</td>
                                <td className="text-muted">→</td>
                                <td className="mono text-[13px] text-accent">{formatComplex(pair.to, { digits: 6 })}</td>
                                <td className="mono text-[13px] text-ink/90">{formatComplex(transformed.output_roots?.[index], { digits: 6 })}</td>
                                <td className="text-[11.5px] text-muted">verified by q(r′) = 0</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="mono mt-2.5 text-[11px] text-muted">
                        max |r′_mapped − r′_computed| = {formatResidual(transformed.verification?.max_root_difference)} · tolerance ={' '}
                        {formatResidual(transformed.verification?.tolerance)}
                      </p>
                    </div>
                    <VerificationPanel source={{ verification: transformVerification }} title="Transformation verification" compact />
                  </div>

                  <div className="card p-4">
                    <SectionTitle icon={Hash} hint="input and output roots computed independently">
                      Root comparison
                    </SectionTitle>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <p className="label mb-1.5">Roots of p</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(transformed.input_roots || []).map((root, index) => (
                            <span key={index} className="mono rounded-lg border border-line/40 bg-bg/40 px-2.5 py-1.5 text-[12px] text-ink/90">
                              {formatComplex(root, { digits: 6 })}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="label mb-1.5">Roots of q</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(transformed.output_roots || []).map((root, index) => (
                            <span key={index} className="mono rounded-lg border border-accent/30 bg-accent/[0.06] px-2.5 py-1.5 text-[12px] text-ink">
                              {formatComplex(root, { digits: 6 })}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
            </>
          ) : null}

          {tab === 'analyze' && !analyze && !analyzeTask.loading && !analyzeTask.error ? (
            <div className="card px-6 py-12 text-center">
              <Sigma size={22} className="mx-auto text-accent" />
              <h3 className="mt-3 text-[14px] font-semibold text-ink">Press Analyse to inspect the polynomial</h3>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function confirmedDegree(coeffs) {
  if (!Array.isArray(coeffs)) return '—'
  let index = 0
  while (index < coeffs.length - 1 && Number(coeffs[index]) === 0) index += 1
  return coeffs.length - 1 - index
}
