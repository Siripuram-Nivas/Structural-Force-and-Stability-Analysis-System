import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Boxes, CheckCircle2, Info, Play, Plus, RefreshCw, Trash2, Wind } from 'lucide-react'
import api from '../services/api'
import { useAnalysisContext } from '../state/AnalysisContext'
import { useStructure } from '../state/StructureContext'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { LoadingBlock } from '../components/ui/Spinner'
import { NumericInput } from '../components/ui/Field'
import { VectorDiagram } from '../components/diagrams/GeometryDiagrams'
import { MatrixView } from '../components/ui/MatrixView'
import { EmptyState } from '../components/ui/EmptyState'
import { formatFixed, formatNumber } from '../utils/format'

const DEFAULT_FORCES = [
  { label: 'P₁', magnitude: 10, angle_deg: -90 },
  { label: 'P₂', magnitude: 6, angle_deg: 0 },
]

const DEFAULT_VECTORS = [
  { fx: 0, fy: -10 },
  { fx: 6, fy: 0 },
]

function NumberCell({ value, onChange, ariaLabel }) {
  return (
    <NumericInput
      value={value}
      aria-label={ariaLabel}
      className="input input-sm text-right font-mono"
      onChange={(next) => onChange(typeof next === 'number' ? next : 0)}
    />
  )
}

export function LoadsForcesPage() {
  const { structure, counts, dispatch } = useStructure()
  const { analysis } = useAnalysisContext()
  const lab = useAsyncTask()
  const [forces, setForces] = useState(DEFAULT_FORCES)
  const [vectors, setVectors] = useState(DEFAULT_VECTORS)

  const runLab = useCallback(
    (nextForces = forces, nextVectors = vectors) => {
      return lab.run(() =>
        api.forces({
          forces: nextForces
            .filter((force) => Number.isFinite(force.magnitude) && Number.isFinite(force.angle_deg))
            .map((force, index) => ({
              label: force.label || `F${index + 1}`,
              magnitude: Number(force.magnitude) || 0,
              angle_deg: Number(force.angle_deg) || 0,
            })),
          vectors: nextVectors.map((vector) => ({ fx: Number(vector.fx) || 0, fy: Number(vector.fy) || 0, fz: 0 })),
        }),
      )
    },
    // `forces` and `vectors` must be dependencies: the Resolve button calls
    // runLab() with no arguments, so the defaults must close over current state.
    [forces, vectors, lab.run],
  )

  useEffect(() => {
    runLab(DEFAULT_FORCES, DEFAULT_VECTORS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const useStructureLoads = () => {
    const structureForces = (structure.loads || []).map((load) => ({
      label: load.label || `Load at N${load.node}`,
      magnitude: load.magnitude,
      angle_deg: load.angle_deg,
    }))
    if (!structureForces.length) return
    const components = (structure.loads || []).map((load) => ({
      fx: load.magnitude * Math.cos((load.angle_deg * Math.PI) / 180),
      fy: load.magnitude * Math.sin((load.angle_deg * Math.PI) / 180),
    }))
    setForces(structureForces)
    setVectors(components)
    runLab(structureForces, components)
  }

  const result = lab.data
  const resultForces = result?.forces || []
  const resultant = result?.forces_resultant || result?.loads_resultant
  const direction = result?.direction_space

  const diagramVectors = useMemo(
    () =>
      resultForces.map((force, index) => ({
        fx: force.fx,
        fy: force.fy,
        label: `${force.label || `F${index + 1}`} (${formatNumber(force.magnitude, { digits: 3 })} kN)`,
        color: index % 2 === 0 ? '#C7C9CE' : '#E2C9A0',
      })),
    [resultForces],
  )

  const updateForce = (index, patch) => setForces((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const updateVector = (index, patch) => setVectors((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  const activeLoads = analysis?.loads || []
  const activeResultant = analysis?.load_resultant

  return (
    <div>
      <PageHeader
        eyebrow="Module 1 & 2 · Scalars, vectors, vector spaces"
        title="Loads & forces"
        description="Resolve polar forces into rectangular components, add them to find the resultant, and measure the dimension of the space spanned by the load directions. Then inspect the loads that act on the active truss."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={useStructureLoads} disabled={!counts.loads}>
              <Boxes size={14} /> Import active structure loads
            </button>
            <Link to="/designer" className="btn btn-ghost">
              Edit loads <ArrowRight size={13} />
            </Link>
          </>
        }
        meta={[
          { label: 'active loads', value: counts.loads },
          { label: 'forces in lab', value: forces.length },
          { label: 'vectors', value: vectors.length },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* Inputs ----------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle
              icon={Wind}
              hint="F = (|F| cos θ, |F| sin θ)"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForces((rows) => [...rows, { label: `F${rows.length + 1}`, magnitude: 5, angle_deg: 0 }])}>
                  <Plus size={12} /> Add
                </button>
              }
            >
              Polar forces
            </SectionTitle>
            <div className="table-wrap">
              <table className="table-base text-[12px]">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th className="text-right">Magnitude (kN)</th>
                    <th className="text-right">Angle (° CCW)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {forces.map((force, index) => (
                    <tr key={index}>
                      <td className="w-20">
                        <input
                          className="input input-sm w-full"
                          value={force.label || ''}
                          aria-label={`Force ${index + 1} label`}
                          onChange={(event) => updateForce(index, { label: event.target.value })}
                        />
                      </td>
                      <td className="w-28">
                        <NumberCell value={force.magnitude} ariaLabel={`Force ${index + 1} magnitude`} onChange={(value) => updateForce(index, { magnitude: Math.max(0, value) })} />
                      </td>
                      <td className="w-28">
                        <NumberCell value={force.angle_deg} ariaLabel={`Force ${index + 1} angle`} onChange={(value) => updateForce(index, { angle_deg: value })} />
                      </td>
                      <td className="w-9 text-right">
                        <button type="button" className="btn-icon h-7 w-7" aria-label={`Remove force ${index + 1}`} onClick={() => setForces((rows) => rows.filter((_, i) => i !== index))}>
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!forces.length ? (
                    <tr>
                      <td colSpan={4} className="text-center text-[11.5px] text-muted">
                        No forces yet. Add one, or import the loads of the active structure.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
              Angles are measured counter-clockwise from +x. A load pointing straight down has angle −90°.
            </p>
          </div>

          <div className="card p-4">
            <SectionTitle
              icon={Boxes}
              hint="span of the direction vectors"
              actions={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVectors((rows) => [...rows, { fx: 0, fy: 0 }])}>
                  <Plus size={12} /> Add
                </button>
              }
            >
              Direction vectors
            </SectionTitle>
            <div className="table-wrap">
              <table className="table-base text-[12px]">
                <thead>
                  <tr>
                    <th className="text-right">Fx</th>
                    <th className="text-right">Fy</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {vectors.map((vector, index) => (
                    <tr key={index}>
                      <td>
                        <NumberCell value={vector.fx} ariaLabel={`Vector ${index + 1} Fx`} onChange={(value) => updateVector(index, { fx: value })} />
                      </td>
                      <td>
                        <NumberCell value={vector.fy} ariaLabel={`Vector ${index + 1} Fy`} onChange={(value) => updateVector(index, { fy: value })} />
                      </td>
                      <td className="w-9 text-right">
                        <button type="button" className="btn-icon h-7 w-7" aria-label={`Remove vector ${index + 1}`} onClick={() => setVectors((rows) => rows.filter((_, i) => i !== index))}>
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
              The engine normalises each non-zero vector and finds the basis of their span: rank 1 means all directions are parallel (a line), rank 2
              means they span all of ℝ².
            </p>
            <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => runLab()} disabled={lab.loading || (!forces.length && !vectors.length)}>
              {lab.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Resolve &amp; verify
            </button>
          </div>

          {/* Active structure loads ----------------------------------------------- */}
          <div className="card p-4">
            <SectionTitle icon={Boxes} hint={analysis ? 'from /api/analyze' : 'no analysis yet'}>
              Loads on the active truss
            </SectionTitle>
            {activeLoads.length ? (
              <>
                <div className="table-wrap">
                  <table className="table-base text-[12px]">
                    <thead>
                      <tr>
                        <th>Node</th>
                        <th className="text-right">Magnitude</th>
                        <th className="text-right">Angle</th>
                        <th className="text-right">Fx</th>
                        <th className="text-right">Fy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeLoads.map((load) => (
                        <tr key={load.id}>
                          <td>{load.node_label || `N${load.node}`}</td>
                          <td className="mono text-right">{formatFixed(load.magnitude, 2)}</td>
                          <td className="mono text-right">{formatFixed(load.angle_deg, 1)}°</td>
                          <td className="mono text-right">{formatFixed(load.fx, 3)}</td>
                          <td className="mono text-right">{formatFixed(load.fy, 3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {activeResultant ? (
                  <p className="mono mt-2 text-[11px] text-muted">
                    Resultant on truss: R = ({formatFixed(activeResultant.fx, 3)}, {formatFixed(activeResultant.fy, 3)}) kN · |R| ={' '}
                    {formatFixed(activeResultant.magnitude, 3)} kN @ {formatFixed(activeResultant.angle_deg, 1)}°
                  </p>
                ) : null}
              </>
            ) : (
              <EmptyState
                compact
                icon={Wind}
                title="No loads on the truss"
                description="Add joint loads in the Structure Designer, or use the force laboratory on the right."
                action={
                  <Link to="/designer" className="btn btn-secondary btn-sm">
                    Open designer <ArrowRight size={12} />
                  </Link>
                }
              />
            )}
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {lab.error ? <ErrorBanner error={lab.error} title="Force calculation rejected" onRetry={() => runLab()} /> : null}

          {lab.loading && !result ? <LoadingBlock label="Resolving forces and checking the span…" rows={5} /> : null}

          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Resultant magnitude" value={`${formatNumber(resultant?.magnitude ?? 0, { digits: 4 })} kN`} hint="|R| = √(Rx² + Ry²)" tone="accent" />
                <StatCard label="Resultant angle" value={`${formatNumber(resultant?.angle_deg ?? 0, { digits: 3 })}°`} hint="atan2(Ry, Rx), CCW from +x" />
                <StatCard label="ΣFx" value={`${formatNumber(resultant?.fx ?? 0, { digits: 4 })} kN`} hint="horizontal component" />
                <StatCard label="ΣFy" value={`${formatNumber(resultant?.fy ?? 0, { digits: 4 })} kN`} hint="vertical component" />
              </div>

              <div className="card p-4">
                <SectionTitle icon={Wind} hint="SVG vector diagram · data from /api/forces" actions={<Badge tone="neutral">{resultForces.length} force(s)</Badge>}>
                  Vector diagram
                </SectionTitle>
                {resultForces.length || resultant ? (
                  <VectorDiagram
                    vectors={diagramVectors}
                    resultant={resultant}
                    height={320}
                    caption="Every arrow is drawn from the computed components. The lavender arrow is the resultant R = ΣF."
                  />
                ) : (
                  <p className="text-[12px] text-muted">No forces were submitted.</p>
                )}
              </div>

              <div className="card p-4">
                <SectionTitle icon={CheckCircle2} hint="components, magnitudes and classifications">
                  Resolved forces
                </SectionTitle>
                {resultForces.length ? (
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>Force</th>
                          <th className="text-right">Magnitude</th>
                          <th className="text-right">Angle</th>
                          <th className="text-right">Fx</th>
                          <th className="text-right">Fy</th>
                          <th>Direction</th>
                          <th>Quadrant</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resultForces.map((force, index) => (
                          <tr key={`${force.id || index}-${index}`}>
                            <td className="font-medium text-ink">{force.label || `F${index + 1}`}</td>
                            <td className="mono text-right">{formatNumber(force.magnitude, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(force.angle_deg, { digits: 3 })}°</td>
                            <td className="mono text-right">{formatNumber(force.fx, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(force.fy, { digits: 4 })}</td>
                            <td className="text-[12px] text-muted">{force.direction}</td>
                            <td className="text-[12px] text-muted">{force.quadrant}</td>
                          </tr>
                        ))}
                        <tr>
                          <td className="font-semibold text-accent">Resultant R</td>
                          <td className="mono text-right text-accent">{formatNumber(resultant?.magnitude, { digits: 4 })}</td>
                          <td className="mono text-right text-accent">{formatNumber(resultant?.angle_deg, { digits: 3 })}°</td>
                          <td className="mono text-right text-accent">{formatNumber(resultant?.fx, { digits: 4 })}</td>
                          <td className="mono text-right text-accent">{formatNumber(resultant?.fy, { digits: 4 })}</td>
                          <td colSpan={2} className="text-[12px] text-muted">
                            {resultant?.label}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[12px] text-muted">Add polar forces above to populate the table.</p>
                )}
              </div>

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="card p-4">
                  <SectionTitle icon={Boxes} hint={direction ? `${direction.rank}D span in ℝ²` : ''}>
                    Direction space
                  </SectionTitle>
                  {direction ? (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <StatCard label="Span dimension" value={direction.span_dimension} hint={`rank = ${direction.rank}`} tone="accent" small />
                        <StatCard
                          label="Independent?"
                          value={direction.independent ? 'yes' : 'no'}
                          hint={direction.independent ? 'directions span ℝ²' : 'at least one redundant direction'}
                          tone={direction.independent ? 'success' : 'gold'}
                          small
                        />
                      </div>
                      <p className="mt-3 text-[11.5px] leading-relaxed text-ink/85">{direction.note}</p>
                      <div className="mt-3">
                        <p className="label mb-1.5">Basis of the span</p>
                        {direction.basis?.length ? (
                          <MatrixView matrix={direction.basis} digits={5} rowLabels={direction.basis.map((_, i) => `v${i + 1}`)} />
                        ) : (
                          <p className="text-[11.5px] text-muted">The zero vector only — the span is {'{0}'} (dimension 0).</p>
                        )}
                      </div>
                      <p className="mono mt-2 text-[10.5px] text-muted">
                        Normalised inputs: {direction.vectors?.map((v) => `(${v.map((x) => formatFixed(x, 3)).join(', ')})`).join('  ·  ') || '—'}
                        {direction.skipped_zero_vectors ? ` · ${direction.skipped_zero_vectors} zero vector(s) skipped` : ''}
                      </p>
                    </>
                  ) : null}
                </div>

                <div className="space-y-4">
                  <div className="card p-4">
                    <SectionTitle icon={CheckCircle2} hint="span of the load directions">
                      Vector sum
                    </SectionTitle>
                    {result.vector_sum ? (
                      <dl className="space-y-1.5 text-[12px]">
                        {[
                          ['Σ from component vectors', `(${formatNumber(result.vector_sum.fx, { digits: 4 })}, ${formatNumber(result.vector_sum.fy, { digits: 4 })})`],
                          ['Magnitude', formatNumber(result.vector_sum.magnitude, { digits: 4 })],
                          ['Angle', `${formatNumber(result.vector_sum.angle_deg, { digits: 3 })}°`],
                          ['Direction', `${result.vector_sum.direction || ''} ${result.vector_sum.arrow || ''}`],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line/20 pb-1.5 last:border-0">
                            <dt className="text-muted">{label}</dt>
                            <dd className="mono text-right text-ink/90">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-[11.5px] text-muted">No component vectors were supplied.</p>
                    )}
                    {result.definitions ? (
                      <div className="mt-3 space-y-1.5 border-t border-line/25 pt-3">
                        {Object.entries(result.definitions).map(([key, text]) => (
                          <p key={key} className="text-[10.5px] leading-relaxed text-muted">
                            <span className="mono text-accent/85">{key}</span> — {text}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <VerificationPanel source={result} title="Independent vector verification" compact />
                </div>
              </div>

              {result.loads?.length ? (
                <div className="card p-4">
                  <SectionTitle icon={Info} hint="submitted as structural joint loads">
                    Load decomposition (with node ids)
                  </SectionTitle>
                  <div className="table-wrap">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th>Node</th>
                          <th className="text-right">Magnitude</th>
                          <th className="text-right">Angle</th>
                          <th className="text-right">Fx</th>
                          <th className="text-right">Fy</th>
                          <th>Unit vector</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.loads.map((load, index) => (
                          <tr key={`${load.id || index}-${index}`}>
                            <td className="mono">N{load.node}</td>
                            <td className="mono text-right">{formatNumber(load.magnitude, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(load.angle_deg, { digits: 3 })}°</td>
                            <td className="mono text-right">{formatNumber(load.fx, { digits: 4 })}</td>
                            <td className="mono text-right">{formatNumber(load.fy, { digits: 4 })}</td>
                            <td className="mono text-[11px] text-muted">
                              {Array.isArray(load.unit) ? `(${load.unit.map((x) => formatFixed(x, 4)).join(', ')})` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
