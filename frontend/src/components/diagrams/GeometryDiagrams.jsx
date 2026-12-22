import { CHART_COLORS } from '../../utils/plotTheme'

const PAD = 34

function niceStep(span) {
  const raw = span / 6
  const power = 10 ** Math.floor(Math.log10(raw || 1))
  const candidates = [1, 2, 5, 10].map((m) => m * power)
  return candidates.find((value) => value >= raw) || power * 10
}

function projector(points, width, height, pad = PAD) {
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  let minX = Math.min(0, ...xs)
  let maxX = Math.max(0, ...xs)
  let minY = Math.min(0, ...ys)
  let maxY = Math.max(0, ...ys)
  if (maxX - minX < 1e-9) {
    minX -= 1
    maxX += 1
  }
  if (maxY - minY < 1e-9) {
    minY -= 1
    maxY += 1
  }
  const padX = (maxX - minX) * 0.14
  const padY = (maxY - minY) * 0.14
  minX -= padX
  maxX += padX
  minY -= padY
  maxY += padY
  const scale = Math.min((width - 2 * pad) / (maxX - minX), (height - 2 * pad) / (maxY - minY))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const project = (x, y) => [width / 2 + (x - cx) * scale, height / 2 - (y - cy) * scale]
  return { project, scale, minX, maxX, minY, maxY }
}

function Grid({ project, bounds, width, height }) {
  const step = niceStep(bounds.maxX - bounds.minX)
  const xLines = []
  const yLines = []
  for (let x = Math.ceil(bounds.minX / step) * step; x <= bounds.maxX; x += step) {
    xLines.push(x)
  }
  for (let y = Math.ceil(bounds.minY / step) * step; y <= bounds.maxY; y += step) {
    yLines.push(y)
  }
  const [ox, oy] = project(0, 0)
  return (
    <g aria-hidden="true">
      {xLines.map((x) => {
        const [sx] = project(x, 0)
        return <line key={`gx-${x}`} x1={sx} y1={0} x2={sx} y2={height} stroke="rgba(98,83,78,0.18)" strokeWidth={1} />
      })}
      {yLines.map((y) => {
        const [, sy] = project(0, y)
        return <line key={`gy-${y}`} x1={0} y1={sy} x2={width} y2={sy} stroke="rgba(98,83,78,0.18)" strokeWidth={1} />
      })}
      <line x1={0} y1={oy} x2={width} y2={oy} stroke="rgba(190,182,177,0.38)" strokeWidth={1.2} />
      <line x1={ox} y1={0} x2={ox} y2={height} stroke="rgba(190,182,177,0.38)" strokeWidth={1.2} />
      <text x={width - 8} y={oy - 6} textAnchor="end" fontSize="9" fill={CHART_COLORS.muted}>
        x
      </text>
      <text x={ox + 6} y={12} fontSize="9" fill={CHART_COLORS.muted}>
        y
      </text>
      <circle cx={ox} cy={oy} r={2.2} fill={CHART_COLORS.muted} />
    </g>
  )
}

function Arrow({ from, to, color, width = 2, dashed = false, head = 8, label, labelColor = color, opacity = 1 }) {
  const [x1, y1] = from
  const [x2, y2] = to
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  if (length < 0.5) return null
  const ux = dx / length
  const uy = dy / length
  const headLength = Math.min(head, length * 0.5)
  const baseX = x2 - ux * headLength
  const baseY = y2 - uy * headLength
  const half = headLength * 0.46
  const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle'
  const labelX = x2 + (ux > 0.3 ? 8 : ux < -0.3 ? -8 : 0)
  const labelY = y2 + (uy > 0.3 ? 14 : uy < -0.3 ? -8 : -8)
  return (
    <g opacity={opacity}>
      <line
        x1={x1}
        y1={y1}
        x2={baseX}
        y2={baseY}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dashed ? '5 4' : undefined}
      />
      <polygon
        points={`${x2},${y2} ${baseX - uy * half},${baseY + ux * half} ${baseX + uy * half},${baseY - ux * half}`}
        fill={color}
      />
      {label ? (
        <text
          x={labelX}
          y={labelY}
          textAnchor={anchor}
          fontSize="10"
          fontFamily='"IBM Plex Mono", monospace'
          fill={labelColor}
          paintOrder="stroke"
          stroke="#211A18"
          strokeWidth="3"
          strokeLinejoin="round"
        >
          {label}
        </text>
      ) : null}
    </g>
  )
}

/**
 * Hand-drawn 2D vector diagram (loads, resultants, basis vectors). Every numeric
 * value comes from the API; this component only projects world → screen.
 */
export function VectorDiagram({
  vectors = [],
  resultant = null,
  width = 520,
  height = 340,
  className = '',
  caption,
  showResultant = true,
}) {
  const drawable = vectors.filter((vector) => Number.isFinite(vector.fx) && Number.isFinite(vector.fy))
  const all = [...drawable.map((vector) => [vector.fx, vector.fy])]
  if (resultant && Number.isFinite(resultant.fx) && Number.isFinite(resultant.fy)) {
    all.push([resultant.fx, resultant.fy])
  }
  const bounds = projector(all.length ? all : [[1, 1]], width, height)
  const [ox, oy] = bounds.project(0, 0)

  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-xl border border-line/35 bg-bg/35">
        <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" role="img" aria-label="Vector diagram">
          <Grid project={bounds.project} bounds={bounds} width={width} height={height} />
          {showResultant && resultant && Math.hypot(resultant.fx, resultant.fy) > 1e-12 ? (
            <Arrow
              from={[ox, oy]}
              to={bounds.project(resultant.fx, resultant.fy)}
              color={CHART_COLORS.accent}
              width={2.8}
              label={`R = ${Number(resultant.magnitude).toFixed(3)} kN`}
            />
          ) : null}
          {drawable.map((vector, index) => (
            <Arrow
              key={`${vector.label || 'vector'}-${index}`}
              from={[ox, oy]}
              to={bounds.project(vector.fx, vector.fy)}
              color={vector.color || CHART_COLORS.silver}
              width={2}
              dashed={vector.dashed}
              label={vector.label}
            />
          ))}
        </svg>
      </div>
      {caption ? <figcaption className="mt-1.5 text-[10.5px] leading-relaxed text-muted">{caption}</figcaption> : null}
    </figure>
  )
}

function applyMatrix(matrix, vector) {
  const [[a, b], [c, d]] = matrix
  return [a * vector[0] + b * vector[1], c * vector[0] + d * vector[1]]
}

/**
 * Unit square and force vector before / after a 2×2 linear transformation. The
 * parallelogram area visibly equals |det T| times the unit area.
 */
export function TransformDiagram({
  matrix,
  original = [10, 0],
  transformed,
  areaScale,
  width = 520,
  height = 360,
  className = '',
}) {
  const safeMatrix = Array.isArray(matrix) && matrix.length === 2 && matrix[0]?.length === 2 ? matrix : [[1, 0], [0, 1]]
  const v = Array.isArray(original) && original.length === 2 ? original : [1, 0]
  const tv = Array.isArray(transformed) && transformed.length === 2 ? transformed : applyMatrix(safeMatrix, v)
  const square = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  const image = square.map((point) => applyMatrix(safeMatrix, point))
  const bounds = projector([v, tv, [0, 0], ...square, ...image], width, height)
  const [ox, oy] = bounds.project(0, 0)
  const poly = (points) => points.map(([x, y]) => bounds.project(x, y).join(',')).join(' ')

  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-xl border border-line/35 bg-bg/35">
        <svg viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full" role="img" aria-label="Transformation diagram">
          <Grid project={bounds.project} bounds={bounds} width={width} height={height} />
          <polygon points={poly(square)} fill="rgba(199,201,206,0.04)" stroke={CHART_COLORS.silver} strokeWidth={1.1} strokeDasharray="4 4" />
          <polygon points={poly(image)} fill="rgba(220,211,235,0.12)" stroke={CHART_COLORS.accent} strokeWidth={1.4} />
          <Arrow from={[ox, oy]} to={bounds.project(v[0], v[1])} color={CHART_COLORS.silver} width={2.2} label="v" />
          <Arrow
            from={[ox, oy]}
            to={bounds.project(tv[0], tv[1])}
            color={CHART_COLORS.accent}
            width={2.8}
            label="T(v)"
          />
        </svg>
      </div>
      <figcaption className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-silver" /> original v = ({Number(v[0]).toFixed(3)}, {Number(v[1]).toFixed(3)})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-accent" /> T(v) = ({Number(tv[0]).toFixed(3)}, {Number(tv[1]).toFixed(3)})
        </span>
        {areaScale !== undefined && areaScale !== null ? (
          <span className="mono">area scale |det T| = {Number(areaScale).toFixed(4)}</span>
        ) : null}
      </figcaption>
    </figure>
  )
}
