import { CHART_COLORS } from '../../utils/plotTheme'

/** Small non-interactive truss preview used in cards and lists. */
export function TrussThumbnail({ structure, width = 220, height = 132, className = '' }) {
  const nodes = structure?.nodes || []
  const members = structure?.members || []
  const byId = new Map(nodes.map((node) => [node.id, node]))

  let content
  if (!nodes.length) {
    content = (
      <text x={width / 2} y={height / 2} textAnchor="middle" fontSize="10" fill={CHART_COLORS.muted} fontFamily="Inter, sans-serif">
        No geometry yet
      </text>
    )
  } else {
    const xs = nodes.map((node) => node.x)
    const ys = nodes.map((node) => node.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const spanX = Math.max(maxX - minX, 1)
    const spanY = Math.max(maxY - minY, 1)
    const pad = 18
    const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY)
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    const project = (x, y) => [width / 2 + (x - cx) * scale, height / 2 - (y - cy) * scale]

    content = (
      <g>
        {members.map((member) => {
          const a = byId.get(member.nodes[0])
          const b = byId.get(member.nodes[1])
          if (!a || !b) return null
          const [x1, y1] = project(a.x, a.y)
          const [x2, y2] = project(b.x, b.y)
          return <line key={member.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(199,201,206,0.75)" strokeWidth={1.6} strokeLinecap="round" />
        })}
        {nodes.map((node) => {
          const [x, y] = project(node.x, node.y)
          const support = structure.supports?.find((item) => item.node === node.id)
          return (
            <g key={node.id}>
              {support ? (
                <polygon
                  points={`${x},${y + 3} ${x - 4.5},${y + 9} ${x + 4.5},${y + 9}`}
                  fill="none"
                  stroke={CHART_COLORS.gold}
                  strokeWidth={1.1}
                />
              ) : null}
              <circle cx={x} cy={y} r={2.8} fill="#211A18" stroke={CHART_COLORS.accent} strokeWidth={1.4} />
            </g>
          )
        })}
      </g>
    )
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      className={`rounded-lg border border-line/30 bg-[#1d1715] ${className}`}
      role="img"
      aria-label={structure?.name ? `Preview of ${structure.name}` : 'Truss preview'}
    >
      <g opacity={0.5}>
        {Array.from({ length: 7 }).map((_, index) => (
          <line
            key={`v-${index}`}
            x1={(index * width) / 6}
            y1={0}
            x2={(index * width) / 6}
            y2={height}
            stroke="rgba(98,83,78,0.22)"
            strokeWidth={0.8}
          />
        ))}
        {Array.from({ length: 5 }).map((_, index) => (
          <line
            key={`h-${index}`}
            x1={0}
            y1={(index * height) / 4}
            x2={width}
            y2={(index * height) / 4}
            stroke="rgba(98,83,78,0.22)"
            strokeWidth={0.8}
          />
        ))}
      </g>
      {content}
    </svg>
  )
}
