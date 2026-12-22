import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Compass,
  Grid3x3,
  Layers,
  Play,
  RefreshCw,
  Sigma,
  Triangle,
} from 'lucide-react'
import api from '../services/api'
import { EIGEN_PRESETS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { useStructure } from '../state/StructureContext'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView } from '../components/ui/MatrixView'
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
import { formatComplex, formatFixed, formatNumber, formatResidual } from '../utils/format'

const MODES = [
  { id: 'A', label: 'Matrix A', icon: Grid3x3 },
  { id: 'gram', label: 'Gram AᵀA', icon: Compass },
  { id: 'stiffness', label: 'Truss stiffness K_ff', icon: Triangle },
]

function complexMatrixToText(matrix) {
  if (!Array.isArray(matrix)) return '—'
  return matrix.map((row) => `[${row.map((value) => formatComplex(value, { digits: 4, compact: true })).join(', ')}]`).join('\n')
}

export function EigenPage() {
  const { structure, payload, counts } = useStructure()
  const [mode, setMode] = useState('A')
  const [matrix, setMatrix] = useState(EIGEN_PRESETS[0].matrix)
  const [presetId, setPresetId] = useState(EIGEN_PRESETS[0].id)
  const [invalidCells, setInvalidCells] = useState(false)
  const task = useAsyncTask()

  const run = useCallback(
    (nextMode = mode, nextMatrix = matrix) => {
      let request
      if (nextMode === 'stiffness') {
        request = { source: 'stiffness', structure: payload }
      } else if (nextMode === 'gram') {
        request = { source: 'gram', matrix: nextMatrix }
      } else {
        const rows = nextMatrix.length
        const cols = nextMatrix[0]?.length ?? 0
        request = { source: rows === cols ? 'A' : 'auto', matrix: nextMatrix }
      }
      return task.run(() => api.eigen(request))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, matrix, payload],
  )

  useEffect(() => {
    run('A', EIGEN_PRESETS[0].matrix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    setMatrix(preset.matrix)
    setPresetId(preset.id)
    const rows = preset.matrix.length
    const cols = preset.matrix[0].length
    const nextMode = rows === cols ? 'A' : 'gram'
    setMode(nextMode)
    run(nextMode, preset.matrix)
  }

  const changeMode = (next) => {
    setMode(next)
    if (next === 'stiffness') {
      run('stiffness', matrix)
    } else {
      run(next, matrix)
    }
  }

  const result = task.data
  const eigen = result?.eigen
  const rows = eigen?.eigenvalues || []
  const diagonalization = eigen?.diagonalization
  const invariants = eigen?.invariants
  const stiffness = result?.stiffness
  const charPoly = eigen?.characteristic_polynomial

  const plot = useMemo(() => {
    if (!rows.length) return null
    const realPoints = rows.filter((row) => row.is_real)
    const complexPoints = rows.filter((row) => !row.is_real)
    const traces = []
    if (realPoints.length) {
      traces.push({
        x: realPoints.map((row) => row.value.re),
        y: realPoints.map((row) => row.value.im),
        text: realPoints.map((row) => `λ = ${formatComplex(row.value, { digits: 4 })}`),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 10.5 },
        marker: { color: CHART_COLORS.accent, size: 11, line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'real eigenvalue',
      })
    }
    if (complexPoints.length) {
      traces.push({
        x: complexPoints.map((row) => row.value.re),
        y: complexPoints.map((row) => row.value.im),
        text: complexPoints.map((row) => `λ = ${formatComplex(row.value, { digits: 4 })}`),
        hoverinfo: 'text',
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { color: CHART_COLORS.ink, size: 10.5 },
        marker: { color: CHART_COLORS.gold, size: 11, symbol: 'diamond', line: { color: CHART_COLORS.bg, width: 1.5 } },
        name: 'complex eigenvalue',
      })
    }
    return {
      data: traces,
      layout: {
        height: 300,
        showlegend: traces.length > 1,
        xaxis: { title: { text: 'Re(λ)' }, zeroline: true },
        yaxis: { title: { text: 'Im(λ)' }, zeroline: true },
      },
    }
  }, [rows])

  const stiffnessPlot = useMemo(() => {
    if (!stiffness?.matrix) return null
    return null
  }, [stiffness])

  return (
    <div>
      <PageHeader
        eyebrow="Module 6 · Eigenvalues, eigenvectors & diagonalization"
        title="Eigenvalue analysis"
        description="Compute characteristic polynomials, eigenvalues with algebraic and geometric multiplicities, eigenspaces and diagonalization — for any square matrix A, for a Gram matrix AᵀA, or for the free-DOF stiffness matrix K_ff of the active truss."
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => run()}
            disabled={task.loading || (mode !== 'stiffness' && invalidCells)}
          >
            {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Compute eigenstructure
          </button>
        }
        meta={[
          { label: 'source', value: result?.role || mode },
          { label: 'truss', value: `${counts.nodes} nodes · ${counts.members} members` },
          { label: 'engine', value: 'manual rank / char. poly + NumPy cross-check' },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          ariaLabel="Eigenvalue source"
          value={mode}
          onChange={changeMode}
          options={MODES.map((item) => ({ id: item.id, label: item.label, icon: item.icon }))}
        />
        <span className="text-[10.5px] leading-relaxed text-muted">
          {mode === 'A'
            ? 'Eigenvalues of A itself. A must be square; a non-square matrix is analysed through K = AᵀA instead.'
            : mode === 'gram'
              ? 'Eigenvalues of the symmetric positive semi-definite Gram matrix K = AᵀA; λᵢ(K) = σᵢ²(A).'
              : 'Generalised eigenproblem of the free degrees of freedom of the active truss (axial stiffness only).'}
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        {/* Input ------------------------------------------------------------------ */}
        <div className="min-w-0 space-y-4">
          {mode !== 'stiffness' ? (
            <div className="card p-4">
              <SectionTitle icon={Grid3x3} hint={mode === 'gram' ? 'K = AᵀA is symmetric positive semi-definite' : 'square matrix A'}>
                {mode === 'gram' ? 'Seed matrix A (K = AᵀA)' : 'Matrix A'}
              </SectionTitle>
              <MatrixEditor
                value={matrix}
                onChange={(next) => {
                  setMatrix(next)
                  setPresetId('')
                }}
                minRows={1}
                minCols={1}
                maxRows={8}
                maxCols={8}
                name="A"
                onValidityChange={setInvalidCells}
                hint="Edit cells directly or paste a block. Complex eigenvalues are reported as conjugate pairs."
              />
              <button
                type="button"
                className="btn btn-primary mt-3 w-full"
                onClick={() => run(mode, matrix)}
                disabled={task.loading || invalidCells}
              >
                {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
                {mode === 'gram' ? 'Compute eigenstructure of AᵀA' : 'Compute eigenvalues & eigenvectors'}
              </button>
            </div>
          ) : (
            <div className="card p-4">
              <SectionTitle icon={Triangle} hint="from the active structure">
                Truss stiffness matrix K_ff
              </SectionTitle>
              <div className="rounded-lg border border-line/35 bg-bg/30 px-3 py-2.5">
                <p className="text-[12.5px] font-medium text-ink">{structure.name}</p>
                <p className="mono mt-1 text-[10.5px] leading-relaxed text-muted">
                  {counts.nodes} nodes · {counts.members} members · {counts.supports} supports · {counts.loads} loads
                </p>
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted">
                The global stiffness matrix is assembled from axial bars <span className="mono">EA/L · [c, s]ᵀ[c, s]</span> and condensed to the unconstrained
                degrees of freedom. Each free DOF is given unit lumped mass, so an eigenvalue is ω² in rad²/s² and a positive eigenvalue is{' '}
                <em>not</em> a safety factor.
              </p>
              <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => run('stiffness', matrix)} disabled={task.loading || counts.nodes === 0}>
                {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Analyse K_ff of the active truss
              </button>
              <Link to="/designer" className="btn btn-ghost btn-sm mt-2 w-full">
                Edit the structure <ArrowRight size={12} />
              </Link>
              {stiffness?.labels?.length ? (
                <p className="mono mt-3 text-[10px] leading-relaxed text-muted">
                  Free DOFs: {stiffness.labels.join(', ')}
                </p>
              ) : null}
            </div>
          )}

          {mode !== 'stiffness' ? (
            <div className="card p-4">
              <SectionTitle icon={Layers} hint="curated examples">
                Presets
              </SectionTitle>
              <div className="grid gap-1.5">
                {EIGEN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => choosePreset(preset)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      presetId === preset.id
                        ? 'border-accent/50 bg-accent/[0.08]'
                        : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-ink">{preset.label}</span>
                      <span className="mono text-[9.5px] text-muted">
                        {preset.matrix.length}×{preset.matrix[0].length}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-muted">{preset.note}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <p className="eyebrow mb-1.5">Reading the spectrum</p>
            <ul className="space-y-1.5 text-[11px] leading-relaxed text-muted">
              <li>• <span className="text-ink/85">Algebraic multiplicity</span> counts a root of the characteristic polynomial; geometric multiplicity is dim ker(A − λI).</li>
              <li>• A matrix is diagonalizable over ℂ exactly when geometric equals algebraic multiplicity for every eigenvalue.</li>
              <li>• Symmetric matrices are always orthogonally diagonalizable with real eigenvalues.</li>
              <li>• For K_ff, a zero eigenvalue means a free mechanism (or an unrestrained rigid-body mode) — never a safety factor.</li>
            </ul>
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {task.error ? <ErrorBanner error={task.error} title="Eigen analysis rejected" onRetry={() => run()} /> : null}
          {task.loading && !result ? <LoadingBlock label="Building the characteristic polynomial and eigenspaces…" rows={6} /> : null}

          {result && eigen ? (
            <>
              <div className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[14px] font-semibold text-ink">
                        {result.source === 'stiffness' ? 'Stiffness spectrum of K_ff' : result.source === 'gram' ? 'Spectrum of K = AᵀA' : 'Spectrum of A'}
                      </h2>
                      <Badge tone="accent">{result.role}</Badge>
                      <Badge tone={eigen.symmetric ? 'success' : 'neutral'}>{eigen.symmetric ? 'symmetric' : 'non-symmetric'}</Badge>
                      <Badge tone={diagonalization?.diagonalizable ? 'success' : 'warning'} dot>
                        {diagonalization?.diagonalizable ? 'diagonalizable over ℂ' : 'not diagonalizable (defective)'}
                      </Badge>
                    </div>
                    <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-muted">
                      Analysed matrix {eigen.shape?.rows}×{eigen.shape?.cols} · requested source <span className="mono text-ink/80">{result.source_requested}</span> ·
                      resolved <span className="mono text-ink/80">{result.source}</span> · {eigen.num_distinct_eigenvalues} distinct eigenvalue(s)
                    </p>
                  </div>
                  <VerificationBadge source={result} />
                </div>
                {result.note ? <p className="mt-3 rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[11.5px] leading-relaxed text-muted">{result.note}</p> : null}
              </div>

              {stiffness ? (
                <div className="card p-4">
                  <SectionTitle
                    icon={Triangle}
                    hint={`${stiffness.num_nodes} nodes · ${stiffness.num_free_dofs} free DOFs · ${stiffness.num_constrained_dofs} constrained DOFs`}
                    actions={
                      <Badge tone={stiffness.stable_indicated ? 'success' : 'warning'} dot>
                        {stiffness.stable_indicated ? 'kinematically stable indicator' : 'zero eigenvalue ⇒ mechanism indicator'}
                      </Badge>
                    }
                  >
                    Free-DOF stiffness matrix K_ff
                  </SectionTitle>
                  <div className="flex flex-wrap items-start gap-6">
                    <MatrixView
                      matrix={stiffness.matrix}
                      digits={3}
                      dense
                      rowLabels={stiffness.labels}
                      columnLabels={stiffness.labels}
                      caption="K_ff (kN/m)"
                    />
                    <div className="min-w-[210px] flex-1 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <StatCard label="Zero eigenvalues" value={stiffness.zero_eigenvalue_count} hint={`|λ| ≤ ${formatResidual(stiffness.zero_tolerance)}`} tone={stiffness.zero_eigenvalue_count ? 'warning' : 'success'} small />
                        <StatCard label="Positive eigenvalues" value={stiffness.positive_eigenvalue_count} hint="stiff modes (ω² > 0)" tone="success" small />
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted">{stiffness.note}</p>
                      <ul className="space-y-1 text-[10.5px] leading-relaxed text-muted">
                        {Object.entries(stiffness.units || {}).map(([key, value]) => (
                          <li key={key}>
                            <span className="mono text-accent/85">{key}</span> — {value}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Trace" value={formatNumber(invariants?.trace, { digits: 5 })} hint="Σ λᵢ" tone={invariants?.trace_matches ? 'success' : 'warning'} small />
                <StatCard label="Determinant" value={formatNumber(invariants?.determinant, { digits: 5 })} hint="Π λᵢ" tone={invariants?.determinant_matches ? 'success' : 'warning'} small />
                <StatCard label="Rank" value={invariants?.rank} hint={`nullity ${invariants?.nullity}`} small />
                <StatCard label="σmax (of matrix)" value={formatNumber(eigen.frobenius_norm ?? result.svd_connection?.sigma_max, { digits: 4 })} hint="spectral norm from SVD" small />
                <StatCard
                  label="Σ λᵢ"
                  value={formatComplex(invariants?.sum_eigenvalues, { digits: 4 })}
                  hint="trace check"
                  small
                />
                <StatCard
                  label="Π λᵢ"
                  value={formatComplex(invariants?.product_eigenvalues, { digits: 4 })}
                  hint="determinant check"
                  small
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Sigma} hint={`${rows.length} eigenvalue(s) · algebraic & geometric multiplicity`}>
                    Eigenvalues and eigenspaces
                  </SectionTitle>
                  <div className="space-y-3">
                    {rows.map((row) => (
                      <div key={row.index} className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="mono text-[15px] font-medium text-ink">
                              λ{row.index + 1} = {formatComplex(row.value, { digits: 6 })}
                            </span>
                            <Badge tone={row.is_real ? 'silver' : 'gold'}>{row.is_real ? 'real' : 'complex'}</Badge>
                          </div>
                          <span className="mono text-[10.5px] text-muted">
                            |λ| = {formatNumber(row.magnitude, { digits: 5 })} · arg = {formatFixed(row.argument_deg, 2)}°
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Badge tone={row.defect === 0 ? 'success' : 'warning'} dot>
                            algebraic {row.algebraic_multiplicity} · geometric {row.geometric_multiplicity}
                            {row.defect ? ` · defect ${row.defect}` : ''}
                          </Badge>
                          <Badge tone={row.eigenvector_residual_ok ? 'success' : 'warning'}>
                            ‖Av − λv‖ residual {formatResidual(row.eigenvector_residual)}
                          </Badge>
                          <Badge tone="neutral">eigenspace dim {row.eigenspace?.dimension}</Badge>
                        </div>
                        {row.eigenspace?.basis?.length ? (
                          <div className="mt-2.5">
                            <p className="label mb-1.5">
                              Basis of the eigenspace {row.eigenspace.is_real_space ? '(real vectors)' : '(complex vectors)'}
                            </p>
                            <MatrixView
                              matrix={row.eigenspace.basis}
                              complex
                              digits={4}
                              dense
                              rowLabels={row.eigenspace.basis.map((_, index) => `v${index + 1}`)}
                            />
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  {plot ? (
                    <div className="card p-4">
                      <SectionTitle icon={Compass} hint="eigenvalues in the complex plane">
                        Complex plane
                      </SectionTitle>
                      <PlotlyChart data={plot.data} layout={plot.layout} ariaLabel="Eigenvalues plotted in the complex plane" />
                    </div>
                  ) : null}

                  <div className="card p-4">
                    <SectionTitle icon={Sigma} hint="det(λI − A) = 0" actions={<Badge tone="neutral">{charPoly?.method}</Badge>}>
                      Characteristic polynomial
                    </SectionTitle>
                    <div className="table-wrap">
                      <table className="table-base text-[11.5px]">
                        <thead>
                          <tr>
                            <th>Power of λ</th>
                            {charPoly?.coeffs?.map((_, index) => (
                              <th key={index} className="text-right">
                                λ^{charPoly.coeffs.length - 1 - index}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="text-muted">coefficient</td>
                            {charPoly?.coeffs?.map((value, index) => (
                              <td key={index} className="mono text-right">
                                {formatNumber(value, { digits: 5 })}
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Badge tone={charPoly?.residual_check?.passed ? 'success' : 'warning'} dot>
                        p(λᵢ) residual {formatResidual(charPoly?.residual_check?.value)} ≤ {formatResidual(charPoly?.residual_check?.bound)}
                      </Badge>
                      <Badge tone="accent">{charPoly?.equation}</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Link to="/polynomial" className="btn btn-secondary btn-sm">
                        Open in Polynomial Analysis <ArrowRight size={12} />
                      </Link>
                      <Link to="/reciprocal" state={{ coeffs: charPoly?.coeffs }} className="btn btn-ghost btn-sm">
                        Reciprocal closure <ArrowRight size={12} />
                      </Link>
                    </div>
                    <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                      The characteristic polynomial is returned in λ; the polynomial page renames the variable to x. It is generally not reciprocal — the
                      reciprocal page builds the palindromic closure q(x) = p(x)·xⁿ·p(1/x) instead of claiming p is reciprocal.
                    </p>
                  </div>
                </div>
              </div>

              {/* Diagonalization ---------------------------------------------------- */}
              <div className="card p-4">
                <SectionTitle
                  icon={Layers}
                  hint={diagonalization?.diagonalizable ? 'A = P D P⁻¹' : 'defective — no invertible eigenvector matrix'}
                  actions={<VerificationBadge verified={diagonalization?.verified} label={diagonalization?.verified ? 'AP = PD verified' : diagonalization?.diagonalizable ? 'Not verified' : 'Defective'} />}
                >
                  Diagonalization
                </SectionTitle>
                {diagonalization?.diagonalizable ? (
                  <>
                    <div className="flex flex-wrap items-start gap-6 overflow-x-auto pb-1">
                      <MatrixView matrix={diagonalization.P} complex digits={4} caption="P (eigenvectors as columns)" rowLabels={diagonalization.P?.map((_, r) => `R${r + 1}`)} columnLabels={diagonalization.P?.[0]?.map((_, c) => `v${c + 1}`)} />
                      <span className="pt-10 text-muted">·</span>
                      <MatrixView matrix={diagonalization.D} complex digits={4} caption="D (eigenvalues on the diagonal)" rowLabels={diagonalization.D?.map((_, r) => `R${r + 1}`)} />
                      <span className="pt-10 text-muted">=</span>
                      <MatrixView matrix={diagonalization.P_inverse} complex digits={4} caption="P⁻¹" rowLabels={diagonalization.P_inverse?.map((_, r) => `R${r + 1}`)} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge tone={diagonalization.over ? 'success' : 'warning'} dot>
                        diagonalizable over {diagonalization.over}
                      </Badge>
                      <Badge tone={diagonalization.real_diagonalizable ? 'success' : 'neutral'}>
                        {diagonalization.real_diagonalizable ? 'real P' : 'complex P (not real-diagonalizable)'}
                      </Badge>
                      <Badge tone={diagonalization.orthogonally_diagonalizable ? 'success' : 'neutral'}>
                        {diagonalization.orthogonally_diagonalizable ? 'orthogonal P (symmetric)' : 'P not orthogonal'}
                      </Badge>
                      <Badge tone="neutral">‖AP − PD‖ {formatResidual(diagonalization.residual_ap_pd)}</Badge>
                      <Badge tone="neutral">‖P⁻¹AP − D‖ {formatResidual(diagonalization.residual_p_inv_ap_minus_d)}</Badge>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">{diagonalization.note}</p>
                    {diagonalization.checks?.length ? (
                      <Disclosure title="Diagonalization verification checks" className="mt-3" defaultOpen={false}>
                        <ul className="space-y-1.5">
                          {diagonalization.checks.map((check, index) => (
                            <li key={index} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                              <CheckCircle2 size={12} className={`mt-0.5 shrink-0 ${check.passed ? 'text-success' : 'text-warning'}`} />
                              <span>
                                <span className="text-ink/90">{check.name}</span> · {formatResidual(check.value)}
                                {check.bound !== undefined ? ` ≤ ${formatResidual(check.bound)}` : ''} — {check.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </Disclosure>
                    ) : null}
                  </>
                ) : (
                  <div className="rounded-xl border border-warning/35 bg-warning/[0.05] p-3.5">
                    <p className="text-[12.5px] font-medium text-warning">Matrix is defective — not diagonalizable</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-ink/85">{diagonalization?.note}</p>
                    {diagonalization?.defective_eigenvalues?.length ? (
                      <ul className="mt-2.5 space-y-1">
                        {diagonalization.defective_eigenvalues.map((item, index) => (
                          <li key={index} className="mono text-[11px] text-muted">
                            λ = {formatComplex(item.eigenvalue, { digits: 4 })} · algebraic {item.algebraic} · geometric {item.geometric} · defect {item.algebraic - item.geometric}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Power iteration + verification ------------------------------------ */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-4">
                  <SectionTitle
                    icon={Activity}
                    hint={eigen.power_iteration?.method}
                    actions={<Badge tone={eigen.power_iteration?.verified ? 'success' : 'warning'} dot>{eigen.power_iteration?.converged ? `converged in ${eigen.power_iteration?.iterations}` : 'not converged'}</Badge>}
                  >
                    Dominant eigenpair by power iteration
                  </SectionTitle>
                  {eigen.power_iteration?.eigenvalue !== undefined ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <StatCard label="Dominant eigenvalue" value={formatNumber(eigen.power_iteration.eigenvalue, { digits: 6 })} hint="Rayleigh quotient" tone="accent" small />
                        <StatCard label="Residual ‖Av − λv‖" value={formatResidual(eigen.power_iteration.residual)} hint={`bound ${formatResidual(eigen.power_iteration.bound)}`} small />
                      </div>
                      <div className="mt-2.5">
                        <p className="label mb-1.5">Eigenvector estimate</p>
                        <MatrixView matrix={eigen.power_iteration.eigenvector?.map((value) => [value])} complex digits={5} rowLabels={eigen.power_iteration.eigenvector?.map((_, index) => `v${index + 1}`)} />
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-muted">{eigen.power_iteration.message}</p>
                    </>
                  ) : (
                    <p className="text-[11.5px] text-muted">Power iteration was not run for this matrix.</p>
                  )}
                </div>

                <div className="space-y-4">
                  <VerificationPanel source={result} title="Independent eigenvalue verification" compact />
                  {eigen.verification?.checks?.length ? (
                    <Disclosure title={`Eigen engine audit (${eigen.verification.checks.length} checks)`} subtitle={`max eigenpair residual ${formatResidual(eigen.verification.eigenpair_max_residual)}`}>
                      <ul className="space-y-2">
                        {eigen.verification.checks.map((check, index) => (
                          <li key={index} className="border-b border-line/20 pb-2 text-[11.5px] leading-relaxed last:border-0 last:pb-0">
                            <div className="flex items-start justify-between gap-2">
                              <span className="flex items-start gap-2 text-ink/90">
                                <CheckCircle2 size={12} className={`mt-0.5 shrink-0 ${check.passed ? 'text-success' : 'text-warning'}`} />
                                {check.name}
                              </span>
                              <span className="mono shrink-0 text-[10.5px] text-muted">{formatResidual(check.value)}</span>
                            </div>
                            <p className="mt-0.5 pl-5 text-[10.5px] text-muted">{check.detail}</p>
                          </li>
                        ))}
                      </ul>
                    </Disclosure>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Disclosure title="Analysed matrix and source connection" subtitle={`${result.source} · ${result.role}`} defaultOpen={false} icon={CircleDot}>
                  <div className="flex flex-wrap items-start gap-6">
                    <MatrixView matrix={result.input_matrix} digits={5} caption="Input matrix" />
                    <span className="pt-8 text-muted">→</span>
                    <MatrixView matrix={result.analyzed_matrix} digits={5} caption={`Analysed matrix (${result.role})`} />
                  </div>
                  {result.svd_connection ? (
                    <div className="mt-3 rounded-lg border border-line/30 bg-bg/25 px-3 py-2.5">
                      <p className="text-[11.5px] leading-relaxed text-muted">
                        {result.svd_connection.note || JSON.stringify(result.svd_connection)}
                      </p>
                      {result.svd_connection.sigma_max !== undefined ? (
                        <p className="mono mt-1 text-[11px] text-muted">
                          σmax = {formatNumber(result.svd_connection.sigma_max, { digits: 5 })} · σmin = {formatNumber(result.svd_connection.sigma_min, { digits: 5 })} ·
                          rank = {result.svd_connection.rank ?? '—'}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </Disclosure>
                {mode === 'stiffness' ? (
                  <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
                    <p className="eyebrow mb-1.5">Stiffness-spectrum interpretation</p>
                    <p className="text-[11.5px] leading-relaxed text-muted">
                      K_ff is symmetric positive semi-definite. Positive eigenvalues are stiffnesses of the free modes (ω² with unit lumped mass); a near-zero
                      eigenvalue identifies a mechanism or a rigid-body freedom that the supports leave unrestrained. The equilibrium solver on the Results page
                      is the authority on static determinacy and stability; this spectrum is a kinematic indicator only.
                    </p>
                    <p className="mono mt-2 text-[10.5px] text-muted">
                      {stiffnessPlot ? '' : `zero tolerance ${formatResidual(stiffness?.zero_tolerance)} · zero λ: ${stiffness?.zero_eigenvalue_count} · positive λ: ${stiffness?.positive_eigenvalue_count}`}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-line/35 bg-bg/25 p-4">
                    <p className="eyebrow mb-1.5">Numerical method</p>
                    <p className="text-[11.5px] leading-relaxed text-muted">
                      {eigen.algorithm?.description ||
                        'Eigenvalues come from numpy.linalg.eig; the characteristic polynomial comes from the Faddeev–LeVerrier recurrence and is re-checked at each computed eigenvalue. Eigenvectors, multiplicities and residuals are cross-checked independently.'}
                    </p>
                    {eigen.algorithm?.name ? <p className="mono mt-2 text-[10.5px] text-muted">{eigen.algorithm.name}</p> : null}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {!result && !task.loading && !task.error ? (
            <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
              <Sigma size={22} className="text-accent" />
              <h3 className="mt-3 text-[14px] font-semibold text-ink">Choose a matrix or the active truss</h3>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                Pick a preset or edit A, switch to its Gram matrix or to K_ff, then compute the full eigenstructure.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
