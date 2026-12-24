import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Compass,
  Cpu,
  Grid3x3,
  Layers,
  Play,
  RefreshCw,
  Sigma,
  Table2,
} from 'lucide-react'
import api from '../services/api'
import { SVD_PRESETS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView } from '../components/ui/MatrixView'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock } from '../components/ui/Spinner'
import { Disclosure } from '../components/ui/Disclosure'
import PlotlyChart from '../components/charts/PlotlyChart'
import { CHART_COLORS } from '../utils/plotTheme'
import { formatNumber, formatPercent, formatResidual } from '../utils/format'

const DEFAULT_PRESET = SVD_PRESETS[0]

function BasisVectors({ basis, emptyNote, labelPrefix = 'b' }) {
  if (!basis?.length) return <p className="mono rounded-lg border border-dashed border-line/40 px-2.5 py-2 text-[11.5px] text-muted">{emptyNote}</p>
  return (
    <MatrixView
      matrix={basis}
      digits={5}
      dense
      rowLabels={basis.map((_, index) => `${labelPrefix}${index + 1}`)}
      columnLabels={basis[0]?.map((_, index) => `e${index + 1}`)}
    />
  )
}

export function SvdStudioPage() {
  const [matrix, setMatrix] = useState(DEFAULT_PRESET.matrix)
  const [presetId, setPresetId] = useState(DEFAULT_PRESET.id)
  const [invalidCells, setInvalidCells] = useState(false)
  const [runJacobi, setRunJacobi] = useState(true)
  const task = useAsyncTask()

  const analyze = useCallback(
    (nextMatrix = matrix, jacobi = runJacobi) => task.run(() => api.svd({ matrix: nextMatrix, run_jacobi: jacobi, verify_tol: 1e-8 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matrix, runJacobi],
  )

  useEffect(() => {
    analyze(DEFAULT_PRESET.matrix, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    setPresetId(preset.id)
    setMatrix(preset.matrix)
    analyze(preset.matrix, runJacobi)
  }

  const result = task.data
  const spectrum = result?.spectrum || []
  const singular = result?.singular_values || []
  const lowRank = result?.low_rank || []
  const pseudo = result?.pseudo_inverse

  const spectrumPlot = useMemo(() => {
    if (!spectrum.length) return null
    const data = [
      {
        type: 'bar',
        x: spectrum.map((row) => row.index),
        y: spectrum.map((row) => row.value),
        name: 'σᵢ',
        marker: { color: CHART_COLORS.accent, line: { color: CHART_COLORS.accent, width: 0 } },
        hovertemplate: 'i = %{x}<br>σ = %{y:.6f}<extra></extra>',
      },
      {
        type: 'scatter',
        mode: 'lines+markers',
        x: spectrum.map((row) => row.index),
        y: spectrum.map((row) => row.cumulative_energy),
        name: 'cumulative energy',
        yaxis: 'y2',
        line: { color: CHART_COLORS.success, width: 2 },
        marker: { size: 6, color: CHART_COLORS.success },
        hovertemplate: 'i = %{x}<br>cumulative energy = %{y:.4f}<extra></extra>',
      },
    ]
    const layout = {
      height: 320,
      showlegend: true,
      xaxis: { title: { text: 'index i' }, dtick: 1, zeroline: false },
      yaxis: { title: { text: 'σᵢ' }, rangemode: 'tozero' },
      yaxis2: {
        title: { text: 'cumulative energy' },
        overlaying: 'y',
        side: 'right',
        range: [0, 1.06],
        tickformat: '.0%',
        showgrid: false,
        zeroline: false,
        tickfont: { color: CHART_COLORS.muted, size: 10.5 },
        titlefont: { color: CHART_COLORS.muted, size: 10 },
      },
    }
    return { data, layout }
  }, [spectrum])

  const topChecks = result?.verification?.checks || []
  const allChecksPassed = topChecks.length > 0 && topChecks.every((check) => check.passed) && result?.verification?.verified === true

  return (
    <div>
      <PageHeader
        eyebrow="Module 10 · Singular value decomposition"
        title="SVD studio"
        description="Decompose any real matrix A = UΣVᵀ with LAPACK and a manual one-sided Jacobi implementation, read rank, pseudo-inverse and the four subspaces directly from the factors, and measure the best low-rank approximation."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => analyze()} disabled={task.loading || invalidCells}>
            {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Compute SVD
          </button>
        }
        meta={[
          { label: 'shape', value: result?.shape ? `${result.shape.rows} × ${result.shape.cols}` : '—' },
          { label: 'rank', value: result?.rank ?? '—' },
          { label: 'manual cross-check', value: runJacobi ? 'Jacobi on' : 'Jacobi off' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        {/* Input ------------------------------------------------------------------ */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle icon={Grid3x3} hint="real matrix, up to 8 × 8">
              Matrix A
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
              hint="Rectangular matrices are welcome: U is m×m, Σ is m×n and Vᵀ is n×n. Paste a block directly from a spreadsheet."
            />
            <label className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
              <input
                type="checkbox"
                className="mt-0.5 accent-[#DCD3EB]"
                checked={runJacobi}
                onChange={(event) => setRunJacobi(event.target.checked)}
              />
              <span>
                Run the manual one-sided Jacobi SVD and require it to agree with LAPACK. Turning it off skips that independent cross-check (the verification
                block will say so).
              </span>
            </label>
            <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => analyze()} disabled={task.loading || invalidCells}>
              {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Compute A = UΣVᵀ
            </button>
          </div>

          <div className="card p-4">
            <SectionTitle icon={Layers} hint="curated examples">
              Presets
            </SectionTitle>
            <div className="grid gap-1.5">
              {SVD_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => choosePreset(preset)}
                  className={`rounded-lg border px-3 py-2 text-left transition ${
                    presetId === preset.id ? 'border-accent/50 bg-accent/[0.08]' : 'border-line/35 bg-bg/25 hover:border-line hover:bg-elevated/35'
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

          <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <p className="eyebrow mb-1.5">Why SVD matters for trusses</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              The equilibrium matrix A of a truss has singular values that measure how strongly each mode of joint equilibrium is enforced. Numerical rank from
              the singular values detects mechanisms and redundancy, and the pseudo-inverse produces the minimum-norm force distribution of an indeterminate
              truss — exactly the representative solution reported on the Results page.
            </p>
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {task.error ? <ErrorBanner error={task.error} title="SVD rejected" onRetry={() => analyze()} /> : null}
          {task.loading && !result ? <LoadingBlock label="Computing U, Σ, Vᵀ, pseudo-inverse and the Jacobi cross-check…" rows={6} /> : null}

          {result ? (
            <>
              <div className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="eyebrow">Singular value decomposition</p>
                    <p className="mono mt-1 text-[16px] leading-snug font-medium text-ink">
                      A<sub>{result.shape?.rows}×{result.shape?.cols}</sub> = U<sub>{result.shape?.rows}×{result.shape?.rows}</sub> · Σ<sub>{result.shape?.rows}×{result.shape?.cols}</sub> · Vᵀ<sub>{result.shape?.cols}×{result.shape?.cols}</sub>
                    </p>
                    <div className="mono mt-2 flex flex-wrap gap-2 text-[10px] leading-relaxed text-muted">
                      <span className="rounded-md border border-line/40 bg-bg/35 px-2 py-1">U: {result.U?.length}×{result.U?.[0]?.length}</span>
                      <span className="rounded-md border border-line/40 bg-bg/35 px-2 py-1">Σ: {result.Sigma?.length}×{result.Sigma?.[0]?.length}</span>
                      <span className="rounded-md border border-line/40 bg-bg/35 px-2 py-1">Vᵀ: {result.Vt?.length}×{result.Vt?.[0]?.length}</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <VerificationBadge source={result} />
                    <Badge tone={result.condition_infinite ? 'warning' : 'neutral'}>
                      {result.condition_infinite ? 'singular matrix (κ = ∞)' : 'full rank set'}
                    </Badge>
                  </div>
                </div>
                <p className="mt-3 rounded-lg border border-line/30 bg-bg/25 px-3 py-2 text-[11.5px] leading-relaxed text-muted">{result.rank_statement}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="σmax" value={formatNumber(result.sigma_max, { digits: 6 })} hint="largest singular value" tone="accent" small />
                <StatCard label="σmin" value={formatNumber(result.sigma_min, { digits: 6 })} hint="smallest listed σ" small />
                <StatCard label="Rank" value={result.rank} hint={`tolerance ${formatResidual(result.rank_tolerance)}`} tone="accent" small />
                <StatCard label="Nullity" value={result.nullity} hint={`left nullity ${result.left_nullity}`} small />
                <StatCard
                  label="Condition κ₂"
                  value={result.condition_infinite ? '∞' : formatNumber(result.condition_number, { digits: 5 })}
                  hint="σmax / σmin"
                  tone={result.condition_infinite ? 'warning' : 'neutral'}
                  small
                />
                <StatCard label="‖A‖_F" value={formatNumber(result.frobenius_norm, { digits: 5 })} hint={`nuclear norm ${formatNumber(result.nuclear_norm, { digits: 5 })}`} small />
              </div>

              {/* Factors */}
              <div className="card p-4">
                <SectionTitle
                  icon={Grid3x3}
                  hint="U and V orthogonal (or orthonormal columns for wide/tall), Σ diagonal with σ₁ ≥ σ₂ ≥ … ≥ 0"
                  actions={<Badge tone={allChecksPassed ? 'success' : 'warning'} dot>{allChecksPassed ? 'all checks passed' : 'see verification'}</Badge>}
                >
                  The three factors
                </SectionTitle>
                <div className="flex flex-wrap items-start gap-x-7 gap-y-5 overflow-x-auto pb-1">
                  <div>
                    <p className="label mb-2">U · left singular vectors (columns)</p>
                    <MatrixView
                      matrix={result.U}
                      digits={4}
                      dense
                      rowLabels={result.U?.map((_, index) => `R${index + 1}`)}
                      columnLabels={result.U?.[0]?.map((_, index) => `u${index + 1}`)}
                    />
                  </div>
                  <div>
                    <p className="label mb-2">Σ · singular values on the diagonal</p>
                    <MatrixView
                      matrix={result.Sigma}
                      digits={4}
                      dense
                      columnLabels={result.Sigma?.[0]?.map((_, index) => `col ${index + 1}`)}
                      highlight={(r, c) => r === c && Math.abs(result.Sigma?.[r]?.[c] ?? 0) > 0}
                    />
                  </div>
                  <div>
                    <p className="label mb-2">Vᵀ · right singular vectors (rows)</p>
                    <MatrixView
                      matrix={result.Vt}
                      digits={4}
                      dense
                      rowLabels={result.Vt?.map((_, index) => `v${index + 1}ᵀ`)}
                      columnLabels={result.Vt?.[0]?.map((_, index) => `col ${index + 1}`)}
                    />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-line/30 bg-bg/25 px-3 py-2">
                    <p className="text-[10.5px] text-muted">Reconstruction ‖A − UΣVᵀ‖_F</p>
                    <p className="mono mt-0.5 text-[12.5px] text-ink/90">{formatResidual(result.reconstruction?.frobenius_error)}</p>
                  </div>
                  <div className="rounded-lg border border-line/30 bg-bg/25 px-3 py-2">
                    <p className="text-[10.5px] text-muted">Orthogonality ‖UᵀU − I‖_F</p>
                    <p className="mono mt-0.5 text-[12.5px] text-ink/90">{formatResidual(result.orthogonality?.u_error_fro)}</p>
                  </div>
                  <div className="rounded-lg border border-line/30 bg-bg/25 px-3 py-2">
                    <p className="text-[10.5px] text-muted">Orthogonality ‖VVᵀ − I‖_F</p>
                    <p className="mono mt-0.5 text-[12.5px] text-ink/90">{formatResidual(result.orthogonality?.v_error_fro)}</p>
                  </div>
                </div>
                <Disclosure title="Independent reconstruction UΣVᵀ and error matrix" className="mt-3" defaultOpen={false}>
                  <div className="flex flex-wrap items-start gap-7 overflow-x-auto">
                    <MatrixView
                      matrix={result.reconstruction?.reconstructed}
                      digits={4}
                      dense
                      caption="UΣVᵀ (reconstructed A)"
                      rowLabels={result.reconstruction?.reconstructed?.map((_, index) => `R${index + 1}`)}
                      columnLabels={result.reconstruction?.reconstructed?.[0]?.map((_, index) => `C${index + 1}`)}
                    />
                    <MatrixView
                      matrix={result.reconstruction?.error_matrix}
                      digits={2}
                      dense
                      caption="A − UΣVᵀ"
                      rowLabels={result.reconstruction?.error_matrix?.map((_, index) => `R${index + 1}`)}
                      columnLabels={result.reconstruction?.error_matrix?.[0]?.map((_, index) => `C${index + 1}`)}
                    />
                    <div className="min-w-[200px] text-[11.5px] leading-relaxed text-muted">
                      <p>
                        <span className="text-ink/85">Max absolute entry error:</span>{' '}
                        <span className="mono">{formatResidual(result.reconstruction?.max_abs_error)}</span>
                      </p>
                      <p className="mt-1">
                        <span className="text-ink/85">Relative Frobenius error:</span>{' '}
                        <span className="mono">{formatResidual(result.reconstruction?.relative_frobenius_error)}</span>
                      </p>
                      <p className="mt-2">{result.note}</p>
                    </div>
                  </div>
                </Disclosure>
              </div>

              {/* Spectrum chart + table */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Activity} hint="bar = σᵢ · line = cumulative energy Σσⱼ² / ‖A‖_F²">
                    Singular value spectrum
                  </SectionTitle>
                  {spectrumPlot ? (
                    <PlotlyChart data={spectrumPlot.data} layout={spectrumPlot.layout} ariaLabel="Singular values and cumulative energy" />
                  ) : (
                    <p className="text-[11.5px] text-muted">No singular values returned.</p>
                  )}
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                    The relative drop in singular values is the numerical signature of rank deficiency: values below{' '}
                    <span className="mono">{formatResidual(result.rank_tolerance)}</span> are treated as zero for the rank decision.
                  </p>
                </div>
                <div className="card p-4">
                  <SectionTitle icon={Table2} hint="σᵢ, energy and ratio to σmax">
                    Spectrum table
                  </SectionTitle>
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>i</th>
                          <th className="text-right">σᵢ</th>
                          <th className="text-right">σᵢ²</th>
                          <th className="text-right">σᵢ / σmax</th>
                          <th className="text-right">energy</th>
                          <th className="text-right">cumulative</th>
                        </tr>
                      </thead>
                      <tbody>
                        {spectrum.map((row) => (
                          <tr key={row.index}>
                            <td className="mono text-muted">{row.index}</td>
                            <td className="mono text-right text-ink">{formatNumber(row.value, { digits: 5 })}</td>
                            <td className="mono text-right">{formatNumber(row.squared, { digits: 5 })}</td>
                            <td className="mono text-right">{formatNumber(row.ratio_to_max, { digits: 5 })}</td>
                            <td className="mono text-right">{formatPercent(row.energy_fraction, 2)}</td>
                            <td className="mono text-right">{formatPercent(row.cumulative_energy, 2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                    Only the {result.shape?.min_dimension} positive-index singular values exist for a {result.shape?.rows}×{result.shape?.cols} matrix; the
                    remaining diagonal entries of Σ are zero.
                  </p>
                </div>
              </div>

              {/* Low rank */}
              <div className="card p-4">
                <SectionTitle icon={Layers} hint="Eckart–Young: the best rank-k approximation in the Frobenius norm keeps the k largest singular values">
                  Low-rank approximations
                </SectionTitle>
                <div className="table-wrap">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Rank k</th>
                        <th className="text-right">σ(k+1) — next dropped value</th>
                        <th className="text-right">Truncated Frobenius error ‖A − Aₖ‖_F</th>
                        <th className="text-right">Relative error</th>
                        <th>Meaning</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lowRank.map((row) => (
                        <tr key={row.k}>
                          <td className="mono text-muted">{row.k}</td>
                          <td className="mono text-right">{formatNumber(row.next_singular_value, { digits: 5 })}</td>
                          <td className="mono text-right text-ink">{formatNumber(row.truncated_frobenius_error, { digits: 5 })}</td>
                          <td className="mono text-right">{formatPercent(row.relative_error, 2)}</td>
                          <td className="text-[11px] text-muted">
                            {row.k === 0
                              ? 'zero matrix — all information discarded'
                              : row.k >= result.rank
                                ? 'exact reconstruction (full numerical rank captured)'
                                : `keeps the dominant ${row.k} direction(s)`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {lowRank[0]?.eigen_connection ? (
                  <p className="mt-2.5 text-[11px] leading-relaxed text-muted">{lowRank[0].eigen_connection}</p>
                ) : null}
              </div>

              {/* Underdetermined / subspaces */}
              <div className="card p-4">
                <SectionTitle icon={Compass} hint="the SVD exposes all four fundamental subspaces with orthonormal bases">
                  Four subspaces from the SVD
                </SectionTitle>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <div className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-[12.5px] font-semibold text-ink">Column space / range(A)</h3>
                      <Badge tone="success" dot>
                        dim {result.rank}
                      </Badge>
                    </div>
                    <p className="mb-2 text-[10.5px] leading-relaxed text-muted">Orthonormal basis from the first rank columns of U (vectors in ℝ^{result.shape?.rows}).</p>
                    <BasisVectors basis={result.range_basis} labelPrefix="u" emptyNote="{0} — zero matrix" />
                  </div>
                  <div className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-[12.5px] font-semibold text-ink">Null space / ker(A)</h3>
                      <Badge tone={result.nullity > 0 ? 'accent' : 'neutral'} dot>
                        dim {result.nullity}
                      </Badge>
                    </div>
                    <p className="mb-2 text-[10.5px] leading-relaxed text-muted">Orthonormal basis from the last columns of V (vectors in ℝ^{result.shape?.cols}); Ax = 0 here.</p>
                    <BasisVectors basis={result.null_space_basis} labelPrefix="v" emptyNote="{0} — trivial null space (full column rank)" />
                  </div>
                  <div className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-[12.5px] font-semibold text-ink">Left null space / ker(Aᵀ)</h3>
                      <Badge tone={result.left_nullity > 0 ? 'gold' : 'neutral'} dot>
                        dim {result.left_nullity}
                      </Badge>
                    </div>
                    <p className="mb-2 text-[10.5px] leading-relaxed text-muted">
                      Orthonormal basis from the last columns of U (vectors in ℝ^{result.shape?.rows}); these are the compatibility conditions on loads b.
                    </p>
                    <BasisVectors basis={result.left_null_space_basis} labelPrefix="u" emptyNote="{0} — full row rank" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {/* Pseudo-inverse */}
                <div className="card p-4">
                  <SectionTitle
                    icon={Sigma}
                    hint={pseudo?.note || 'smallest-norm least-squares solution x = A⁺b'}
                    actions={<VerificationBadge verified={pseudo?.verified} label={pseudo?.verified ? 'A⁺ verified' : 'A⁺ not verified'} />}
                  >
                    Moore–Penrose pseudo-inverse A⁺
                  </SectionTitle>
                  {pseudo?.matrix ? (
                    <>
                      <MatrixView
                        matrix={pseudo.matrix}
                        digits={5}
                        dense
                        caption={`A⁺ is ${pseudo.matrix.length}×${pseudo.matrix[0]?.length}`}
                        rowLabels={pseudo.matrix.map((_, index) => `R${index + 1}`)}
                        columnLabels={pseudo.matrix[0]?.map((_, index) => `C${index + 1}`)}
                      />
                      <div className="mt-3 space-y-1.5">
                        {Object.entries(pseudo.checks || {}).map(([name, residual]) => (
                          <p key={name} className="flex items-baseline justify-between gap-3 border-b border-line/20 pb-1 text-[11px] last:border-0">
                            <span className="text-muted">{name}</span>
                            <span className="mono text-ink/90">{formatResidual(residual)}</span>
                          </p>
                        ))}
                      </div>
                      <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">
                        A⁺ = VΣ⁺Uᵀ, where Σ⁺ inverts each non-zero singular value and transposes the diagonal layout. For a truss equilibrium matrix it yields the
                        minimum-norm force vector when the system is under-determined.
                      </p>
                    </>
                  ) : (
                    <p className="text-[11.5px] text-muted">No pseudo-inverse was returned for this matrix.</p>
                  )}
                </div>

                <div className="space-y-4">
                  {/* Eigen connection */}
                  <div className="card p-4">
                    <SectionTitle
                      icon={Activity}
                      hint="K = AᵀA is symmetric positive semi-definite"
                      actions={<Badge tone={result.eigen_connection?.passed ? 'success' : 'warning'} dot>{result.eigen_connection?.passed ? 'λ(AᵀA) = σ²(A) holds' : 'eigen connection failed'}</Badge>}
                    >
                      Link to eigenvalues of AᵀA
                    </SectionTitle>
                    <div className="table-wrap">
                      <table className="table-base">
                        <thead>
                          <tr>
                            <th>i</th>
                            <th className="text-right">λᵢ(AᵀA) from eigen solver</th>
                            <th className="text-right">σᵢ²(A)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(result.eigen_connection?.gram_eigenvalues || []).map((value, index) => (
                            <tr key={index}>
                              <td className="mono text-muted">{index + 1}</td>
                              <td className="mono text-right">{formatNumber(value, { digits: 6 })}</td>
                              <td className="mono text-right">{formatNumber(result.eigen_connection?.expected_from_singular_values?.[index], { digits: 6 })}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mono mt-2 text-[10.5px] text-muted">
                      max |λᵢ − σᵢ²| = {formatResidual(result.eigen_connection?.max_abs_difference)}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{result.eigen_connection?.note}</p>
                    <Link to="/eigen" className="btn btn-ghost btn-sm mt-2 px-0">
                      Open Eigenvalue Analysis <ArrowRight size={12} />
                    </Link>
                  </div>

                  {/* Manual Jacobi */}
                  <div className="card p-4">
                    <SectionTitle
                      icon={Cpu}
                      hint={result.manual_jacobi?.method || 'manual one-sided Jacobi'}
                      actions={
                        result.manual_jacobi?.available ? (
                          <Badge tone={result.manual_jacobi.agrees ? 'success' : 'warning'} dot>
                            {result.manual_jacobi.agrees ? 'agrees with LAPACK' : 'disagrees'}
                          </Badge>
                        ) : (
                          <Badge tone="neutral">not run</Badge>
                        )
                      }
                    >
                      Manual Jacobi cross-check
                    </SectionTitle>
                    {result.manual_jacobi?.available ? (
                      <>
                        <div className="grid grid-cols-2 gap-2.5">
                          <StatCard label="Converged" value={result.manual_jacobi.converged ? 'yes' : 'no'} hint={`${result.manual_jacobi.sweeps} sweep(s)`} tone={result.manual_jacobi.converged ? 'success' : 'warning'} small />
                          <StatCard label="Rank from Jacobi σ" value={result.manual_jacobi.rank} hint="same rank decision" small />
                          <StatCard label="Max σ difference" value={formatResidual(result.manual_jacobi.max_singular_value_difference)} hint={`bound ${formatResidual(result.manual_jacobi.bound)}`} small />
                          <StatCard label="Reconstruction error" value={formatResidual(result.manual_jacobi.reconstruction_error_frobenius)} hint="Frobenius norm" small />
                        </div>
                        <p className="mono mt-2.5 text-[11px] text-muted">
                          Jacobi σ: [{result.manual_jacobi.singular_values?.map((value) => formatNumber(value, { digits: 6 })).join(', ')}]
                        </p>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{result.manual_jacobi.note}</p>
                      </>
                    ) : (
                      <p className="text-[11.5px] leading-relaxed text-muted">
                        The manual Jacobi cross-check was not run for this request, so the verification relies on the LAPACK reconstruction, orthogonality, rank–nullity
                        and Moore–Penrose checks only.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Verification */}
              <div className="grid gap-3">
                <VerificationPanel source={result} title="Independent SVD verification" />
                {result.verification?.status_note ? (
                  <p className="flex items-start gap-2 px-1 text-[10.5px] leading-relaxed text-muted">
                    <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-muted/70" />
                    <span>{result.verification.status_note}</span>
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {!result && !task.loading && !task.error ? (
            <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
              <Boxes size={22} className="text-accent" />
              <h3 className="mt-3 text-[14px] font-semibold text-ink">Choose a matrix and compute its SVD</h3>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                U, Σ, Vᵀ, the four subspaces, the pseudo-inverse and low-rank approximations will appear here with independent verification.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
