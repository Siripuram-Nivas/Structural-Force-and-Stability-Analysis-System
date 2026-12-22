import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Cpu, Grid3x3, Layers, Play, RefreshCw, Sigma, Table2 } from 'lucide-react'
import api from '../services/api'
import { MATRIX_PRESETS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView } from '../components/ui/MatrixView'
import { StepTimeline } from '../components/ui/StepTimeline'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock } from '../components/ui/Spinner'
import { Disclosure } from '../components/ui/Disclosure'
import { formatNumber, formatResidual } from '../utils/format'

function BasisBlock({ title, space, tone = 'neutral', vectorLabel = 'v' }) {
  if (!space) return null
  return (
    <div className="rounded-xl border border-line/35 bg-bg/25 p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12.5px] font-semibold text-ink">{title}</h3>
        <Badge tone={tone}>dim {space.dimension}</Badge>
      </div>
      {space.basis?.length ? (
        <MatrixView
          matrix={space.basis}
          digits={5}
          dense
          rowLabels={space.basis.map((_, index) => `${vectorLabel}${index + 1}`)}
        />
      ) : (
        <p className="mono rounded-lg border border-dashed border-line/40 px-2.5 py-2 text-[11.5px] text-muted">{'{0} — only the zero vector'}</p>
      )}
      {space.note ? <p className="mt-2 text-[10.5px] leading-relaxed text-muted">{space.note}</p> : null}
      {space.pivot_columns?.length ? (
        <p className="mono mt-1.5 text-[10px] text-muted/85">
          pivot columns: {space.pivot_columns.map((c) => c + 1).join(', ')}
          {space.free_variables?.length ? ` · free: ${space.free_variables.map((c) => c + 1).join(', ')}` : ''}
        </p>
      ) : null}
    </div>
  )
}

export function MatrixLabPage() {
  const [matrix, setMatrix] = useState(MATRIX_PRESETS[0].matrix)
  const [activePreset, setActivePreset] = useState(MATRIX_PRESETS[0].id)
  const [invalidCells, setInvalidCells] = useState(false)
  const task = useAsyncTask()

  const analyze = useCallback(
    (A = matrix) => {
      task.run(() => api.matrixAnalyze({ A }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    analyze(MATRIX_PRESETS[0].matrix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    setActivePreset(preset.id)
    setMatrix(preset.matrix)
    analyze(preset.matrix)
  }

  const result = task.data
  const props = result?.properties
  const rref = result?.rref
  const invAdj = result?.inverse_by_adjoint
  const invRow = result?.inverse_by_row_reduction
  const cofactor = result?.cofactor_determinant
  const spaces = result?.spaces
  const isSquare = props?.is_square

  return (
    <div>
      <PageHeader
        eyebrow="Module 2 & 3 · Matrices, determinants, inverses, subspaces"
        title="Matrix laboratory"
        description="Inspect a matrix completely: Gauss–Jordan reduced row echelon form with every row operation, determinant by cofactors and row reduction, inverse by the adjugate and by [A | I] reduction, rank–nullity and the four fundamental subspaces."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => analyze()} disabled={task.loading || invalidCells}>
            {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Analyse matrix
          </button>
        }
        meta={[
          { label: 'shape', value: props ? `${props.rows} × ${props.cols}` : '—' },
          { label: 'rank', value: props?.rank ?? '—' },
          { label: 'engine', value: 'Python + NumPy verified' },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Input ------------------------------------------------------------------ */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle icon={Grid3x3} hint="up to 8 × 8">
              Matrix A
            </SectionTitle>
            <MatrixEditor
              value={matrix}
              onChange={(next) => {
                setMatrix(next)
                setActivePreset('')
              }}
              minRows={1}
              minCols={1}
              maxRows={8}
              maxCols={8}
              name="A"
              onValidityChange={setInvalidCells}
              hint="Edit cells directly, resize with +/−, or paste a block from a spreadsheet. Press Enter or arrows to move between cells."
            />
            <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => analyze()} disabled={task.loading || invalidCells}>
              {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Analyse A
            </button>
          </div>

          <div className="card p-4">
            <SectionTitle icon={Layers} hint="curated, pre-checked examples">
              Presets
            </SectionTitle>
            <div className="grid gap-1.5">
              {MATRIX_PRESETS.map((preset) => (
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
                    <span className="mono text-[9.5px] text-muted">{preset.matrix.length}×{preset.matrix[0].length}</span>
                  </span>
                  <span className="mt-0.5 block text-[10.5px] text-muted">{preset.note}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <p className="eyebrow mb-1.5">Why it matters for trusses</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              The equilibrium matrix <span className="mono text-ink/85">A</span> of a pin-jointed truss has one column per unknown member force and reaction and one
              row per joint equilibrium equation. Its rank decides whether the truss is determinate, indeterminate or a mechanism — the same rank
              computation you see here.
            </p>
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {task.error ? <ErrorBanner error={task.error} title="Matrix analysis rejected" onRetry={() => analyze()} /> : null}
          {task.loading && !result ? <LoadingBlock label="Reducing the matrix and checking every property…" rows={6} /> : null}

          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Shape" value={`${result.shape.rows}×${result.shape.cols}`} hint={`${props?.size} entries`} small />
                <StatCard label="Rank" value={props?.rank} hint={`nullity ${props?.nullity}`} tone="accent" small />
                <StatCard
                  label="Determinant"
                  value={isSquare ? formatNumber(result.determinant, { digits: 6 }) : 'n/a'}
                  hint={isSquare ? (props?.invertible ? 'invertible' : 'singular') : 'rectangular matrix'}
                  tone={isSquare ? (props?.invertible ? 'success' : 'warning') : 'neutral'}
                  small
                />
                <StatCard label="Trace" value={isSquare ? formatNumber(props?.trace, { digits: 5 }) : 'n/a'} hint="sum of diagonal entries" small />
                <StatCard
                  label="Condition κ₂"
                  value={props?.condition_number !== null && props?.condition_number !== undefined ? formatNumber(props.condition_number, { digits: 4 }) : '∞'}
                  hint="σmax / σmin"
                  small
                />
                <StatCard label="Rank + nullity" value={`${spaces?.rank_plus_nullity ?? '—'} = n`} hint={spaces?.rank_nullity_holds ? 'theorem holds' : 'check failed'} tone={spaces?.rank_nullity_holds ? 'success' : 'warning'} small />
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle
                    icon={Table2}
                    hint={`rank ${rref?.rank} · ${rref?.steps?.length ?? 0} row-operation records`}
                    actions={
                      <VerificationBadge
                        verified={result.verification?.checks?.every((check) => check.passed !== false) && result.verification?.verified}
                        label={result.verification?.verified ? 'Verified' : 'Check failed'}
                      />
                    }
                  >
                    Reduced row echelon form
                  </SectionTitle>
                  <div className="flex flex-wrap items-start gap-6">
                    <MatrixView
                      matrix={result.matrix}
                      digits={5}
                      caption="A"
                      rowLabels={result.matrix.map((_, r) => `R${r + 1}`)}
                    />
                    <span className="pt-8 text-[16px] text-muted">→</span>
                    <MatrixView
                      matrix={rref?.matrix}
                      digits={5}
                      caption="RREF(A)"
                      rowLabels={rref?.matrix?.map((_, r) => `R${r + 1}`)}
                      highlight={rref?.pivot_columns?.length ? (r, c) => r < rref.pivot_rows.length && rref.pivot_rows[r] === r && rref.pivot_columns.includes(c) : undefined}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone="accent">pivot columns: {rref?.pivot_columns?.map((c) => c + 1).join(', ') || 'none'}</Badge>
                    <Badge tone="neutral">free columns: {rref?.free_columns?.map((c) => c + 1).join(', ') || 'none'}</Badge>
                    <Badge tone="neutral">rank {rref?.rank}</Badge>
                  </div>
                  <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted">
                    Highlighted entries are pivots (leading ones). Rank tolerance is 10⁻⁹; a column without a pivot corresponds to a free variable.
                  </p>
                </div>

                <div className="card p-4">
                  <SectionTitle icon={Sigma} hint="rank–nullity & Hilbert–Schmidt data">
                    Properties
                  </SectionTitle>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
                    {[
                      ['Symmetric (A = Aᵀ)', props?.symmetric ? 'yes' : 'no'],
                      ['Square', props?.is_square ? 'yes' : 'no'],
                      ['Invertible', props?.invertible ? 'yes' : 'no'],
                      ['Singular', props?.singular ? 'yes' : 'no'],
                      ['Rank deficiency', props?.rank_deficiency],
                      ['Max |aᵢⱼ|', formatNumber(props?.max_abs, { digits: 4 })],
                      ['‖A‖₁ (max column sum)', formatNumber(props?.one_norm, { digits: 4 })],
                      ['‖A‖∞ (max row sum)', formatNumber(props?.inf_norm, { digits: 4 })],
                      ['‖A‖_F', formatNumber(props?.frobenius_norm, { digits: 4 })],
                      ['‖A‖₂ = σmax', formatNumber(props?.spectral_norm, { digits: 4 })],
                      ['σmax', formatNumber(props?.sigma_max, { digits: 4 })],
                      ['σmin', formatNumber(props?.sigma_min, { digits: 4 })],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">{label}</dt>
                        <dd className="mono text-ink/90">{value ?? '—'}</dd>
                      </div>
                    ))}
                  </dl>
                  <Disclosure title="Singular values" className="mt-3" defaultOpen={false}>
                    {props?.singular_values?.length ? (
                      <ol className="space-y-1.5">
                        {props.singular_values.map((sigma, index) => (
                          <li key={index} className="flex items-center justify-between gap-2 text-[11.5px]">
                            <span className="mono text-muted">σ{index + 1}</span>
                            <span className="mono text-ink/90">{formatNumber(sigma, { digits: 6 })}</span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-[11.5px] text-muted">No singular values returned.</p>
                    )}
                  </Disclosure>
                </div>
              </div>

              {/* Determinant & inverse ---------------------------------------------- */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="card p-4">
                  <SectionTitle icon={Sigma} hint={cofactor?.method || 'cofactor expansion'}>
                    Determinant
                  </SectionTitle>
                  {isSquare ? (
                    <>
                      <dl className="space-y-1.5 text-[11.5px]">
                        <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                          <dt className="text-muted">det(A) from row operations</dt>
                          <dd className="mono text-ink/90">{formatNumber(result.determinant, { digits: 8 })}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                          <dt className="text-muted">det(A) by cofactor expansion</dt>
                          <dd className="mono text-ink/90">{formatNumber(cofactor?.value, { digits: 8 })}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                          <dt className="text-muted">numpy.linalg.det</dt>
                          <dd className="mono text-ink/90">{formatNumber(result.numpy_determinant, { digits: 8 })}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                          <dt className="text-muted">|cofactor − NumPy|</dt>
                          <dd className="mono text-ink/90">{formatResidual(cofactor?.abs_difference)}</dd>
                        </div>
                      </dl>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Badge tone={cofactor?.matches_numpy ? 'success' : 'warning'} dot>
                          {cofactor?.matches_numpy ? 'cofactor result agrees with NumPy' : 'cofactor mismatch'}
                        </Badge>
                      </div>
                    </>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-muted">
                      A is {result.shape.rows}×{result.shape.cols} (not square), so its determinant and inverse are undefined. The rank is still{' '}
                      {props?.rank} and the matrix has full row rank / column rank as reported in the subspaces section.
                    </p>
                  )}
                </div>

                <div className="card p-4">
                  <SectionTitle icon={RefreshCw} hint="two independent algorithms">
                    Inverse
                  </SectionTitle>
                  {isSquare && invAdj?.inverse ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-end gap-5">
                        <MatrixView matrix={invAdj.inverse} digits={5} caption="A⁻¹ = adj(A)/det(A)" />
                        <MatrixView matrix={invRow?.matrix} digits={5} caption="A⁻¹ from [A | I] → [I | A⁻¹]" />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <VerificationBadge verified={invAdj.verified} label={invAdj.verified ? 'A·A⁻¹ ≈ I' : 'Inverse check failed'} />
                        <span className="mono text-[10.5px] text-muted">‖A·A⁻¹ − I‖ = {formatResidual(invAdj.identity_residual)}</span>
                      </div>
                      <Disclosure title="Cofactor matrix, adjugate and steps" subtitle="adj(A) = Cᵀ">
                        <div className="flex flex-wrap items-start gap-5">
                          <MatrixView matrix={invAdj.cofactor_matrix} digits={4} caption="Cofactors Cᵢⱼ" />
                          <MatrixView matrix={invAdj.adjugate} digits={4} caption="adj(A) = Cᵀ" />
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-muted">{invAdj.note}</p>
                      </Disclosure>
                    </div>
                  ) : isSquare ? (
                    <div className="rounded-xl border border-warning/35 bg-warning/[0.05] p-3.5">
                      <p className="text-[12.5px] font-medium text-warning">Singular matrix — no inverse exists</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink/85">
                        det(A) = {formatNumber(result.determinant, { digits: 6 })}. {invAdj?.note || ''}
                      </p>
                      {invAdj?.adjugate ? (
                        <div className="mt-2.5">
                          <p className="label mb-1.5">Adjugate (exists, but adj(A)/0 is undefined)</p>
                          <MatrixView matrix={invAdj.adjugate} digits={4} />
                        </div>
                      ) : null}
                      {invRow?.reason ? <p className="mt-2 text-[11px] leading-relaxed text-muted">Row reduction: {invRow.reason}</p> : null}
                      {invAdj?.cofactor_matrix ? (
                        <Disclosure title="Cofactor matrix" className="mt-2.5" defaultOpen={false}>
                          <div className="flex flex-wrap items-start gap-4">
                            <MatrixView matrix={invAdj.cofactor_matrix} digits={4} caption="Cofactors Cᵢⱼ" />
                            <MatrixView matrix={invAdj.adjugate} digits={4} caption="adj(A)" />
                          </div>
                        </Disclosure>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-muted">Only square matrices have inverses. Change the shape to square if you need one.</p>
                  )}
                </div>
              </div>

              {/* Subspaces ----------------------------------------------------------- */}
              <div className="card p-4">
                <SectionTitle icon={Grid3x3} hint={spaces?.theorem_statement || 'rank + nullity = n'}>
                  Four fundamental subspaces
                </SectionTitle>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Badge tone={spaces?.rank_nullity_holds ? 'success' : 'warning'} dot>
                    rank {spaces?.rank} + nullity {spaces?.nullity} = {spaces?.rank_plus_nullity} = n
                  </Badge>
                  <Badge tone={spaces?.row_rank_equals_column_rank ? 'success' : 'warning'} dot>
                    row rank = column rank = {spaces?.rank}
                  </Badge>
                  <Badge tone={spaces?.row_space_decomposition_holds ? 'success' : 'warning'} dot>
                    dim Col(A) + dim N(Aᵀ) = {spaces?.row_space_plus_left_nullity} = m
                  </Badge>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <BasisBlock title="Null space N(A)" space={result.null_space} tone="accent" vectorLabel="n" />
                  <BasisBlock title="Column space Col(A) = range(A)" space={result.column_space} tone="success" vectorLabel="c" />
                  <BasisBlock title="Row space Row(A)" space={result.row_space} tone="silver" vectorLabel="r" />
                  <BasisBlock title="Left null space N(Aᵀ)" space={result.left_null_space} tone="gold" vectorLabel="y" />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <div className="card p-4">
                  <SectionTitle icon={Table2} hint={`${rref?.steps?.length ?? 0} steps · Gauss–Jordan`}>
                    Row-reduction audit trail
                  </SectionTitle>
                  <StepTimeline steps={rref?.steps || []} maxHeight="max-h-[420px]" />
                </div>
                <div className="space-y-4">
                  <VerificationPanel source={result.verification} title="Independent matrix verification" compact />
                  {result.notes?.length ? (
                    <div className="card p-4">
                      <SectionTitle icon={Cpu}>Engine notes</SectionTitle>
                      <ul className="space-y-1.5">
                        {result.notes.map((note, index) => (
                          <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                            <CheckCircle2 size={11} className="mt-0.5 shrink-0 text-muted/70" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
