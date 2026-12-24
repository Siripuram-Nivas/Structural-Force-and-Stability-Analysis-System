import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, ArrowRight, CheckCircle2, Grid3x3, Play, RefreshCw, Repeat, RotateCcw } from 'lucide-react'
import api from '../services/api'
import { TRANSFORM_VECTORS } from '../data/presets'
import { useAsyncTask } from '../hooks/useAsyncTask'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { NumberField } from '../components/ui/Field'
import { MatrixEditor } from '../components/ui/MatrixEditor'
import { MatrixView } from '../components/ui/MatrixView'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { VerificationPanel } from '../components/ui/VerificationPanel'
import { VerificationBadge } from '../components/ui/VerificationBadge'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock } from '../components/ui/Spinner'
import { TransformDiagram } from '../components/diagrams/GeometryDiagrams'
import { formatComplex, formatFixed, formatNumber } from '../utils/format'

const FALLBACK_PRESETS = [
  { id: 'rotation', name: 'Rotation', formula: 'R(θ) = [[cos θ, −sin θ], [sin θ, cos θ]]', params: [{ key: 'theta_deg', label: 'Angle θ', unit: '°', default: 30 }] },
  { id: 'reflection_x', name: 'Reflection in x-axis', formula: '[[1, 0], [0, −1]]', params: [] },
  { id: 'reflection_y', name: 'Reflection in y-axis', formula: '[[−1, 0], [0, 1]]', params: [] },
  { id: 'reflection_line', name: 'Reflection in an inclined line', formula: 'I − 2nnᵀ', params: [{ key: 'theta_deg', label: 'Line angle θ', unit: '°', default: 45 }] },
  { id: 'scale', name: 'Axis scaling', formula: '[[sx, 0], [0, sy]]', params: [{ key: 'sx', label: 'sx', default: 1.5 }, { key: 'sy', label: 'sy', default: 0.75 }] },
  { id: 'shear_x', name: 'Horizontal shear', formula: '[[1, k], [0, 1]]', params: [{ key: 'k', label: 'Shear k', default: 0.5 }] },
  { id: 'shear_y', name: 'Vertical shear', formula: '[[1, 0], [k, 1]]', params: [{ key: 'k', label: 'Shear k', default: 0.5 }] },
  { id: 'projection', name: 'Projection onto an axis', formula: 'uuᵀ', params: [{ key: 'theta_deg', label: 'Axis angle θ', unit: '°', default: 30 }] },
  { id: 'frame_rotation', name: 'Rotating coordinate axes', formula: 'R(−θ)', params: [{ key: 'theta_deg', label: 'Frame angle θ', unit: '°', default: 30 }] },
  { id: 'custom', name: 'Custom matrix', formula: '[[a, b], [c, d]]', params: [] },
]

function defaultsFor(preset) {
  const params = {}
  ;(preset?.params || []).forEach((param) => {
    params[param.key] = param.default
  })
  return params
}

export function TransformationsPage() {
  const navigate = useNavigate()
  const [presets, setPresets] = useState(FALLBACK_PRESETS)
  const [presetsLoading, setPresetsLoading] = useState(true)
  const [presetId, setPresetId] = useState('rotation')
  const [params, setParams] = useState({ theta_deg: 30 })
  const [customMatrix, setCustomMatrix] = useState([[1, 0], [0, 1]])
  const [force, setForce] = useState({ fx: 10, fy: 0 })
  const task = useAsyncTask()

  useEffect(() => {
    let cancelled = false
    api
      .transformPresets()
      .then((data) => {
        if (cancelled) return
        if (data.presets?.length) {
          setPresets(data.presets)
          const rotation = data.presets.find((preset) => preset.id === 'rotation')
          if (rotation) {
            setParams(defaultsFor(rotation))
          }
        }
      })
      .catch(() => {
        // Keep the static fallback presets; the transform call still works.
      })
      .finally(() => {
        if (!cancelled) setPresetsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const activePreset = useMemo(() => presets.find((preset) => preset.id === presetId) || presets[0], [presets, presetId])

  const run = useCallback(
    (id = presetId, nextParams = params, nextForce = force, nextCustom = customMatrix) => {
      const payload = {
        preset: id,
        params: Object.fromEntries(Object.entries(nextParams).map(([key, value]) => [key, Number(value) || 0])),
        force: { fx: Number(nextForce.fx) || 0, fy: Number(nextForce.fy) || 0 },
      }
      if (id === 'custom') payload.matrix = nextCustom
      return task.run(() => api.transform(payload))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, params, force, customMatrix],
  )

  useEffect(() => {
    run('rotation', { theta_deg: 30 }, { fx: 10, fy: 0 }, [[1, 0], [0, 1]])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choosePreset = (preset) => {
    const nextParams = defaultsFor(preset)
    setPresetId(preset.id)
    setParams(nextParams)
    run(preset.id, nextParams, force, customMatrix)
  }

  const chooseVector = (vector) => {
    setForce({ fx: vector[0], fy: vector[1] })
    run(presetId, params, { fx: vector[0], fy: vector[1] }, customMatrix)
  }

  const result = task.data
  const det = result?.properties?.determinant
  const canClose = typeof det === 'number' && Math.abs(det) > 1e-10

  const sendToClosure = () => {
    navigate('/reciprocal', { state: { closureMatrix: result.matrix, name: result.name } })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Module 4 · Linear transformations & rank–nullity"
        title="Linear transformations"
        description="Apply a 2×2 matrix to a force vector and to the unit square. Watch lengths, angles, orientation and area change, check T(cu + dv) = cT(u) + dT(v), and connect the transformation's characteristic polynomial to reciprocal equations."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => run()} disabled={task.loading}>
            {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Apply transformation
          </button>
        }
        meta={[
          { label: 'preset', value: result?.name || activePreset?.name || '—' },
          { label: 'force', value: `(${formatFixed(force.fx, 2)}, ${formatFixed(force.fy, 2)})` },
          { label: 'presets', value: presetsLoading ? 'loading…' : presets.length },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        {/* Inputs ----------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          <div className="card p-4">
            <SectionTitle icon={RotateCcw} hint={activePreset?.formula}>
              Transformation presets
            </SectionTitle>
            <div className="grid grid-cols-2 gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => choosePreset(preset)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11.5px] leading-snug transition ${
                    presetId === preset.id
                      ? 'border-accent/50 bg-accent/[0.08] text-ink'
                      : 'border-line/35 bg-bg/25 text-muted hover:border-line hover:bg-elevated/35 hover:text-ink'
                  }`}
                >
                  {preset.name}
                </button>
              ))}
            </div>

            {activePreset?.params?.length ? (
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {activePreset.params.map((param) => (
                  <NumberField
                    key={param.key}
                    label={param.label}
                    unit={param.unit}
                    value={params[param.key]}
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    inputClassName="input input-sm font-mono"
                    onChange={(value) => {
                      const next = { ...params, [param.key]: typeof value === 'number' ? value : 0 }
                      setParams(next)
                    }}
                  />
                ))}
              </div>
            ) : null}

            {presetId === 'custom' ? (
              <div className="mt-3">
                <MatrixEditor value={customMatrix} onChange={setCustomMatrix} minRows={2} minCols={2} maxRows={2} maxCols={2} label="Custom 2×2 matrix T" name="T" />
              </div>
            ) : null}

            {activePreset?.meaning ? (
              <div className="mt-3 rounded-lg border border-line/30 bg-bg/25 px-3 py-2.5">
                <p className="text-[11.5px] leading-relaxed text-ink/85">{activePreset.meaning}</p>
                {activePreset.physical ? <p className="mt-1 text-[10.5px] leading-relaxed text-muted">{activePreset.physical}</p> : null}
              </div>
            ) : null}

            <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => run()} disabled={task.loading}>
              {task.loading ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />} Apply {activePreset?.name}
            </button>
          </div>

          <div className="card p-4">
            <SectionTitle icon={Activity} hint="force vector to transform">
              Force vector F
            </SectionTitle>
            <div className="grid grid-cols-2 gap-2.5">
              <NumberField label="Fx" unit="kN" value={force.fx} onChange={(value) => setForce((current) => ({ ...current, fx: typeof value === 'number' ? value : 0 }))} />
              <NumberField label="Fy" unit="kN" value={force.fy} onChange={(value) => setForce((current) => ({ ...current, fy: typeof value === 'number' ? value : 0 }))} />
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {TRANSFORM_VECTORS.map((item) => (
                <button key={item.id} type="button" className="btn btn-secondary btn-sm" onClick={() => chooseVector(item.vector)}>
                  {item.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
              The same matrix is also applied to the standard basis e₁ = (1, 0) and e₂ = (0, 1) to draw the image of the unit square.
            </p>
          </div>
        </div>

        {/* Results ---------------------------------------------------------------- */}
        <div className="min-w-0 space-y-4">
          {task.error ? <ErrorBanner error={task.error} title="Transformation rejected" onRetry={() => run()} /> : null}
          {task.loading && !result ? <LoadingBlock label="Building the matrix and checking linearity…" rows={5} /> : null}

          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <StatCard label="Original |F|" value={`${formatNumber(result.original?.magnitude, { digits: 4 })} kN`} hint={`F = (${formatFixed(result.original?.fx, 3)}, ${formatFixed(result.original?.fy, 3)})`} small />
                <StatCard label="Transformed |F′|" value={`${formatNumber(result.transformed?.magnitude, { digits: 4 })} kN`} hint={`θ = ${formatFixed(result.transformed?.angle_deg, 2)}°`} tone="accent" small />
                <StatCard label="Magnitude ratio" value={formatNumber(result.magnitude_ratio, { digits: 4 })} hint="|F′| / |F|" small />
                <StatCard label="Angle change" value={`${formatNumber(result.angle_change_deg, { digits: 3 })}°`} hint="signed Δθ" small />
                <StatCard label="Area scale" value={formatNumber(result.area_scale_factor, { digits: 4 })} hint="|det T|" tone={result.properties?.singular ? 'warning' : 'neutral'} small />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
                <div className="card p-4">
                  <SectionTitle icon={RotateCcw} hint="SVG · unit square (dashed) and its image">
                    Geometric action of T
                  </SectionTitle>
                  <TransformDiagram
                    matrix={result.matrix}
                    original={result.original_vector}
                    transformed={result.transformed_vector}
                    areaScale={result.area_scale_factor}
                    height={340}
                  />
                </div>
                <div className="card p-4">
                  <SectionTitle icon={Grid3x3} hint={result.formula} actions={<VerificationBadge source={result} />}>
                    {result.name}
                  </SectionTitle>
                  <MatrixView matrix={result.matrix} digits={5} caption="T" rowLabels={['R1', 'R2']} columnLabels={['col 1', 'col 2']} />
                  <p className="mt-3 text-[12px] leading-relaxed text-ink/85">{result.meaning}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{result.physical}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {result.matrix_equation ? <Badge tone="accent">F′ = T·F</Badge> : null}
                    <Badge tone={result.properties?.invertible ? 'success' : 'warning'}>{result.properties?.invertible ? 'invertible' : 'singular'}</Badge>
                    <Badge tone={result.properties?.orthogonal ? 'success' : 'neutral'}>{result.properties?.orthogonal ? 'orthogonal' : 'not orthogonal'}</Badge>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm mt-3 w-full"
                    onClick={sendToClosure}
                    disabled={!canClose}
                    title={canClose ? 'Build q(x) = p(x)·xⁿ·p(1/x) from the characteristic polynomial of T' : 'det(T) = 0 makes p(0) = 0, so reciprocals of roots are undefined'}
                  >
                    <Repeat size={12} /> Take characteristic polynomial to reciprocal closure <ArrowRight size={12} />
                  </button>
                  {!canClose ? (
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                      det(T) = 0 means λ = 0 is an eigenvalue; its reciprocal is undefined, so the reciprocal closure is not available for this T.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                      Opens the Reciprocal Equations page with T&apos;s characteristic polynomial as the seed for the palindromic closure q(x) = p(x)·xⁿ·p(1/x).
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="card p-4">
                  <SectionTitle icon={Grid3x3} hint="rank, determinant, eigenvalues">
                    Matrix properties
                  </SectionTitle>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]">
                    {[
                      ['Determinant', formatNumber(result.properties?.determinant, { digits: 6 })],
                      ['Trace', formatNumber(result.properties?.trace, { digits: 6 })],
                      ['Rank', result.properties?.rank],
                      ['Nullity', result.properties?.nullity],
                      ['Invertible', result.properties?.invertible ? 'yes' : 'no'],
                      ['Singular', result.properties?.singular ? 'yes' : 'no'],
                      ['Orthogonal', result.properties?.orthogonal ? 'yes' : 'no'],
                      ['Symmetric', result.properties?.symmetric ? 'yes' : 'no'],
                      ['σmax, σmin', (result.properties?.singular_values || []).map((s) => formatNumber(s, { digits: 4 })).join(', ')],
                      ['Eigenvalues', (result.properties?.eigenvalues || []).map((value) => formatComplex(value, { digits: 4 })).join(', ')],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">{label}</dt>
                        <dd className="mono text-right text-ink/90">{value ?? '—'}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-2 flex flex-wrap items-start gap-5">
                    <div>
                      <p className="label mb-1.5">Images of the standard basis</p>
                      <table className="table-base text-[11.5px]">
                        <tbody>
                          {Object.entries(result.basis_images || {}).map(([key, item]) => (
                            <tr key={key}>
                              <td className="mono pr-3">{key}</td>
                              <td className="mono pr-2 text-muted">({item.input?.join(', ')})</td>
                              <td className="pr-2 text-muted">→</td>
                              <td className="mono text-accent">{item.output ? `(${item.output.map((v) => formatNumber(v, { digits: 4 })).join(', ')})` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {result.properties?.inverse ? (
                      <div>
                        <p className="label mb-1.5">Inverse T⁻¹</p>
                        <MatrixView matrix={result.properties.inverse} digits={4} />
                      </div>
                    ) : null}
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">{result.properties?.orientation}</p>
                </div>

                <div className="space-y-4">
                  <div className="card p-4">
                    <SectionTitle icon={CheckCircle2} hint="definition check on random vectors" actions={<Badge tone={result.linearity?.passed ? 'success' : 'warning'} dot>{result.linearity?.passed ? 'linearity holds' : 'linearity check failed'}</Badge>}>
                      Linearity
                    </SectionTitle>
                    <p className="mono text-[12px] text-accent/90">{result.linearity?.statement}</p>
                    <dl className="mt-2 grid grid-cols-1 gap-1.5 text-[11.5px] sm:grid-cols-2">
                      <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">u</dt>
                        <dd className="mono">({result.linearity?.u?.map((v) => formatFixed(v, 3)).join(', ')})</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">v</dt>
                        <dd className="mono">({result.linearity?.v?.map((val) => formatFixed(val, 3)).join(', ')})</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">c</dt>
                        <dd className="mono">{formatFixed(result.linearity?.c, 3)}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 border-b border-line/20 pb-1">
                        <dt className="text-muted">d</dt>
                        <dd className="mono">{formatFixed(result.linearity?.d, 3)}</dd>
                      </div>
                    </dl>
                    <p className="mono mt-2 text-[11px] text-muted">residual = {formatNumber(result.linearity?.error, { digits: 3 })}</p>
                  </div>

                  <div className="card p-4">
                    <SectionTitle icon={Activity} hint="also shown in the Eigenvalue Analysis module">
                      Eigen-analysis of T
                    </SectionTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={result.eigen_analysis?.diagonalizable ? 'success' : 'warning'} dot>
                        {result.eigen_analysis?.diagonalizable ? 'diagonalizable over ℂ' : 'not diagonalizable (defective)'}
                      </Badge>
                      <Badge tone="neutral">char. poly [{result.eigen_analysis?.characteristic_polynomial?.map((c) => formatNumber(c, { digits: 4 })).join(', ')}]</Badge>
                    </div>
                    <ul className="mt-2.5 space-y-1.5">
                      {(result.eigen_analysis?.eigenvalues || []).map((item, index) => (
                        <li key={index} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-line/30 bg-bg/25 px-2.5 py-1.5 text-[11.5px]">
                          <span className="mono text-ink">λ = {formatComplex(item.value, { digits: 5 })}</span>
                          <span className="text-[10.5px] text-muted">
                            alg {item.algebraic_multiplicity} · geo {item.geometric_multiplicity} · |λ| {formatNumber(item.magnitude, { digits: 4 })} · arg {formatFixed(item.argument_deg, 1)}°
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">{result.eigen_analysis?.diagonalization?.note}</p>
                  </div>

                  <VerificationPanel source={result} title="Independent transformation verification" compact />
                </div>
              </div>

              {result.note ? <p className="text-[11px] leading-relaxed text-muted">{result.note}</p> : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
