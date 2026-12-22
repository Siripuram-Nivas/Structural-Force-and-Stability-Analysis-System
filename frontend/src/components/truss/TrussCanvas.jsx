import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Grid3x3, Magnet, Maximize2, MousePointer2, Plus, Spline, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { CHART_COLORS } from '../../utils/plotTheme'
import { formatFixed } from '../../utils/format'

const W = 1000
const H = 620
const PAD = 82
const SNAP = 0.5
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const snapValue = (value) => Math.round(value / SNAP) * SNAP

function ArrowLine({ x1, y1, x2, y2, color, width = 2, dashed = false, head = 9, opacity = 1 }) {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  if (length < 1) return null
  const ux = dx / length
  const uy = dy / length
  const headLength = Math.min(head, length * 0.5)
  const baseX = x2 - ux * headLength
  const baseY = y2 - uy * headLength
  const half = headLength * 0.46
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
        strokeDasharray={dashed ? '6 4' : undefined}
      />
      <polygon
        points={`${x2},${y2} ${baseX - uy * half},${baseY + ux * half} ${baseX + uy * half},${baseY - ux * half}`}
        fill={color}
      />
    </g>
  )
}

function SupportSymbol({ x, y, support }) {
  const rotate = support.type === 'roller' && support.axis === 'x' ? 90 : 0
  const color = CHART_COLORS.gold
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`} aria-hidden="true">
      <polygon points="0,7 -8,19 8,19" fill="rgba(226,201,160,0.10)" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <line x1={-12} y1={19} x2={12} y2={19} stroke={color} strokeWidth={1.6} />
      {support.type === 'roller' ? (
        <>
          <circle cx={-5} cy={22} r={2} fill="none" stroke={color} strokeWidth={1.2} />
          <circle cx={5} cy={22} r={2} fill="none" stroke={color} strokeWidth={1.2} />
          <line x1={-12} y1={25.5} x2={12} y2={25.5} stroke={color} strokeWidth={1.2} />
        </>
      ) : (
        <>
          <line x1={-10} y1={22} x2={-6} y2={18} stroke={color} strokeWidth={1} />
          <line x1={-5} y1={23} x2={-1} y2={19} stroke={color} strokeWidth={1} />
          <line x1={0} y1={24} x2={4} y2={20} stroke={color} strokeWidth={1} />
          <line x1={5} y1={25} x2={9} y2={21} stroke={color} strokeWidth={1} />
        </>
      )}
    </g>
  )
}

/**
 * Interactive SVG truss editor.
 *
 * World → screen:  sx = tx + k·x,  sy = ty − k·y  (mathematical y points up).
 * The viewBox is fixed at 1000×620 and the CSS height is configurable; pointer
 * coordinates are mapped through the SVG's current transform matrix.
 */
export function TrussCanvas({
  structure,
  analysis = null,
  tool,
  onToolChange,
  selected = null,
  onSelect,
  onAddNode,
  onAddMember,
  onMoveNode,
  onEndDrag,
  onDeleteNode,
  onDeleteMember,
  showForces = true,
  showReactions = true,
  showLabels = true,
  height = 560,
  className = '',
  fitToken = 0,
}) {
  const svgRef = useRef(null)
  const viewRef = useRef({ k: 64, tx: 500, ty: 330 })
  const nodesRef = useRef(structure.nodes)
  nodesRef.current = structure.nodes
  const [view, setView] = useState({ k: 64, tx: 500, ty: 330 })
  viewRef.current = view
  const [internalTool, setInternalTool] = useState('select')
  const activeTool = tool || internalTool
  const setTool = onToolChange || setInternalTool
  const [snap, setSnap] = useState(true)
  const [pendingMember, setPendingMember] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [panning, setPanning] = useState(false)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef(null)
  const panRef = useRef(null)

  const project = useCallback(
    (x, y) => [view.tx + view.k * x, view.ty - view.k * y],
    [view],
  )

  const fitToNodes = useCallback(() => {
    const nodes = nodesRef.current
    if (!nodes.length) {
      setView({ k: 64, tx: W / 2, ty: H / 2 })
      return
    }
    const xs = nodes.map((node) => node.x)
    const ys = nodes.map((node) => node.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const spanX = Math.max(maxX - minX, 2)
    const spanY = Math.max(maxY - minY, 2)
    const k = clamp(Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY), 8, 180)
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    setView({ k, tx: W / 2 - k * cx, ty: H / 2 + k * cy })
  }, [])

  const idSignature = useMemo(
    () =>
      structure.nodes
        .map((node) => node.id)
        .sort((a, b) => a - b)
        .join(','),
    [structure.nodes],
  )

  useEffect(() => {
    fitToNodes()
  }, [idSignature, fitToken, fitToNodes])

  const clientToSvg = useCallback((event) => {
    const svg = svgRef.current
    if (!svg?.createSVGPoint) return { x: 0, y: 0 }
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const matrix = svg.getScreenCTM()
    if (!matrix) return { x: 0, y: 0 }
    const transformed = point.matrixTransform(matrix.inverse())
    return { x: transformed.x, y: transformed.y }
  }, [])

  const toWorld = useCallback(
    (event) => {
      const point = clientToSvg(event)
      const v = viewRef.current
      return { x: (point.x - v.tx) / v.k, y: (v.ty - point.y) / v.k }
    },
    [clientToSvg],
  )

  // Native wheel listener: React's wheel events are passive, so preventDefault
  // has to be attached directly to the SVG.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return undefined
    const handleWheel = (event) => {
      event.preventDefault()
      const v = viewRef.current
      const point = (() => {
        const p = svg.createSVGPoint()
        p.x = event.clientX
        p.y = event.clientY
        const matrix = svg.getScreenCTM()
        return matrix ? p.matrixTransform(matrix.inverse()) : { x: W / 2, y: H / 2 }
      })()
      const wx = (point.x - v.tx) / v.k
      const wy = (v.ty - point.y) / v.k
      const factor = Math.exp(-event.deltaY * 0.0015)
      const k = clamp(v.k * factor, 6, 420)
      setView({ k, tx: point.x - k * wx, ty: point.y + k * wy })
    }
    svg.addEventListener('wheel', handleWheel, { passive: false })
    return () => svg.removeEventListener('wheel', handleWheel)
  }, [])

  useEffect(() => {
    if (pendingMember && !structure.nodes.some((node) => node.id === pendingMember)) {
      setPendingMember(null)
    }
  }, [pendingMember, structure.nodes])

  const nodeById = useMemo(() => {
    const map = new Map()
    structure.nodes.forEach((node) => map.set(node.id, node))
    return map
  }, [structure.nodes])

  const forceById = useMemo(() => {
    const map = new Map()
    ;(analysis?.member_forces || []).forEach((force) => map.set(force.id, force))
    return map
  }, [analysis])

  const maxAbsForce = useMemo(() => {
    const values = (analysis?.member_forces || []).map((force) => Math.abs(force.force || 0))
    return values.length ? Math.max(...values, 1e-9) : 1
  }, [analysis])

  const gridStep = useMemo(() => {
    const candidates = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200]
    return candidates.find((step) => step * view.k >= 34) || 500
  }, [view.k])

  const visible = useMemo(() => {
    const xMin = (0 - view.tx) / view.k
    const xMax = (W - view.tx) / view.k
    const yMax = view.ty / view.k
    const yMin = (view.ty - H) / view.k
    return { xMin, xMax, yMin, yMax }
  }, [view])

  const gridLines = useMemo(() => {
    const vertical = []
    const horizontal = []
    const startX = Math.ceil(visible.xMin / gridStep) * gridStep
    const startY = Math.ceil(visible.yMin / gridStep) * gridStep
    for (let x = startX; x <= visible.xMax + gridStep * 0.5; x += gridStep) {
      vertical.push(Number(x.toFixed(6)))
    }
    for (let y = startY; y <= visible.yMax + gridStep * 0.5; y += gridStep) {
      horizontal.push(Number(y.toFixed(6)))
    }
    return { vertical, horizontal }
  }, [visible, gridStep])

  const handleBackgroundPointerDown = (event) => {
    if (event.button !== 0) return
    if (activeTool === 'add-node') {
      const world = toWorld(event)
      const x = snap ? snapValue(world.x) : Number(world.x.toFixed(3))
      const y = snap ? snapValue(world.y) : Number(world.y.toFixed(3))
      onAddNode?.(x, y)
      return
    }
    onSelect?.(null)
    const start = clientToSvg(event)
    panRef.current = { start, tx: view.tx, ty: view.ty, moved: false, pointerId: event.pointerId }
    setPanning(true)
    svgRef.current?.setPointerCapture?.(event.pointerId)
  }

  const handleNodePointerDown = (event, node) => {
    if (event.button !== 0) return
    event.stopPropagation()
    if (activeTool === 'delete') {
      onDeleteNode?.(node.id)
      return
    }
    if (activeTool === 'add-member') {
      if (!pendingMember) {
        setPendingMember(node.id)
      } else if (pendingMember === node.id) {
        setPendingMember(null)
      } else {
        onAddMember?.(pendingMember, node.id)
        setPendingMember(null)
      }
      return
    }
    onSelect?.({ kind: 'node', id: node.id })
    if (activeTool !== 'select') return
    const start = clientToSvg(event)
    dragRef.current = { id: node.id, start, moved: false, pointerId: event.pointerId }
    setDragging(true)
    svgRef.current?.setPointerCapture?.(event.pointerId)
  }

  const handleMemberPointerDown = (event, member) => {
    if (event.button !== 0) return
    event.stopPropagation()
    if (activeTool === 'delete') {
      onDeleteMember?.(member.id)
      return
    }
    onSelect?.({ kind: 'member', id: member.id })
  }

  const handlePointerMove = (event) => {
    const world = toWorld(event)
    setCursor({ x: world.x, y: world.y })

    if (panRef.current) {
      const point = clientToSvg(event)
      const dx = point.x - panRef.current.start.x
      const dy = point.y - panRef.current.start.y
      if (Math.abs(dx) + Math.abs(dy) > 2) panRef.current.moved = true
      setView((current) => ({ ...current, tx: panRef.current.tx + dx, ty: panRef.current.ty + dy }))
      return
    }

    if (dragRef.current) {
      const point = clientToSvg(event)
      const dx = point.x - dragRef.current.start.x
      const dy = point.y - dragRef.current.start.y
      if (Math.abs(dx) + Math.abs(dy) > 2) dragRef.current.moved = true
      const x = snap ? snapValue(world.x) : Number(world.x.toFixed(3))
      const y = snap ? snapValue(world.y) : Number(world.y.toFixed(3))
      onMoveNode?.(dragRef.current.id, x, y, true)
    }
  }

  const handlePointerUp = (event) => {
    if (panRef.current) {
      if (!panRef.current.moved) onSelect?.(null)
      svgRef.current?.releasePointerCapture?.(panRef.current.pointerId)
      panRef.current = null
      setPanning(false)
    }
    if (dragRef.current) {
      svgRef.current?.releasePointerCapture?.(dragRef.current.pointerId)
      onEndDrag?.()
      dragRef.current = null
      setDragging(false)
    }
  }

  const memberColor = (member) => {
    if (selected?.kind === 'member' && selected.id === member.id) return CHART_COLORS.accent
    if (!showForces) return CHART_COLORS.silver
    const force = forceById.get(member.id)
    if (!force) return CHART_COLORS.silver
    if (force.classification === 'tension') return CHART_COLORS.success
    if (force.classification === 'compression') return CHART_COLORS.warning
    return '#8d817b'
  }

  const memberWidth = (member) => {
    if (selected?.kind === 'member' && selected.id === member.id) return 4.4
    const force = forceById.get(member.id)
    if (!force || !showForces) return 2.5
    return 2.2 + 1.8 * Math.min(1, Math.abs(force.force || 0) / maxAbsForce)
  }

  const loadArrows = useMemo(() => {
    const loads = analysis?.loads?.length
      ? analysis.loads
      : (structure.loads || []).map((load) => ({
          ...load,
          fx: load.magnitude * Math.cos((load.angle_deg * Math.PI) / 180),
          fy: load.magnitude * Math.sin((load.angle_deg * Math.PI) / 180),
        }))
    return loads
      .map((load) => {
        const node = nodeById.get(load.node)
        if (!node) return null
        const magnitude = Math.hypot(load.fx, load.fy)
        if (magnitude < 1e-9) return null
        const ux = load.fx / magnitude
        const uy = load.fy / magnitude
        const lengthWorld = 62 / view.k
        return {
          ...load,
          node,
          magnitude,
          tail: [node.x - ux * lengthWorld, node.y - uy * lengthWorld],
          tip: [node.x, node.y],
        }
      })
      .filter(Boolean)
  }, [analysis, structure.loads, nodeById, view.k])

  const reactionArrows = useMemo(() => {
    if (!showReactions) return []
    return (analysis?.reactions || [])
      .filter((reaction) => Math.abs(reaction.value) > 1e-9)
      .map((reaction) => {
        const node = nodeById.get(reaction.node)
        if (!node) return null
        const sign = reaction.value >= 0 ? 1 : -1
        const ux = reaction.component === 'x' ? sign : 0
        const uy = reaction.component === 'y' ? sign : 0
        const lengthWorld = 56 / view.k
        return {
          ...reaction,
          node,
          tail: [node.x, node.y],
          tip: [node.x + ux * lengthWorld, node.y + uy * lengthWorld],
        }
      })
      .filter(Boolean)
  }, [analysis, nodeById, showReactions, view.k])

  const pendingNode = pendingMember ? nodeById.get(pendingMember) : null
  const cursorClass =
    activeTool === 'add-node'
      ? 'cursor-crosshair'
      : activeTool === 'add-member'
        ? 'cursor-cell'
        : activeTool === 'delete'
          ? 'cursor-not-allowed'
          : panning
            ? 'cursor-grabbing'
            : dragging
              ? 'cursor-grabbing'
              : 'cursor-grab'

  const toolButtons = [
    { id: 'select', icon: MousePointer2, label: 'Select and drag nodes' },
    { id: 'add-node', icon: Plus, label: 'Add node (click empty space)' },
    { id: 'add-member', icon: Spline, label: 'Add member (click two nodes)' },
    { id: 'delete', icon: Trash2, label: 'Delete element' },
  ]

  return (
    <div className={`relative overflow-hidden rounded-2xl border border-line/45 bg-[#1d1715] shadow-card ${className}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={height}
        className={`block touch-none select-none ${cursorClass}`}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setCursor(null)}
        onDoubleClick={fitToNodes}
        role="application"
        aria-label="Interactive truss editor"
      >
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(226,201,160,0.35)" strokeWidth="1" />
          </pattern>
        </defs>

        <rect x={0} y={0} width={W} height={H} fill="transparent" />

        {/* Grid */}
        <g aria-hidden="true">
          {gridLines.vertical.map((x) => {
            const [sx] = project(x, 0)
            return <line key={`vx-${x}`} x1={sx} y1={0} x2={sx} y2={H} stroke="rgba(98,83,78,0.16)" strokeWidth={1} />
          })}
          {gridLines.horizontal.map((y) => {
            const [, sy] = project(0, y)
            return <line key={`hy-${y}`} x1={0} y1={sy} x2={W} y2={sy} stroke="rgba(98,83,78,0.16)" strokeWidth={1} />
          })}
          {visible.xMin <= 0 && visible.xMax >= 0 ? (
            <line x1={project(0, 0)[0]} y1={0} x2={project(0, 0)[0]} y2={H} stroke="rgba(190,182,177,0.34)" strokeWidth={1.2} />
          ) : null}
          {visible.yMin <= 0 && visible.yMax >= 0 ? (
            <line x1={0} y1={project(0, 0)[1]} x2={W} y2={project(0, 0)[1]} stroke="rgba(190,182,177,0.34)" strokeWidth={1.2} />
          ) : null}
          <text x={project(0, 0)[0] + 6} y={project(0, 0)[1] + 13} fontSize="10" fill="rgba(190,182,177,0.55)" fontFamily="IBM Plex Mono, monospace">
            0
          </text>
        </g>

        {/* Members */}
        <g>
          {structure.members.map((member) => {
            const a = nodeById.get(member.nodes[0])
            const b = nodeById.get(member.nodes[1])
            if (!a || !b) return null
            const [x1, y1] = project(a.x, a.y)
            const [x2, y2] = project(b.x, b.y)
            const color = memberColor(member)
            const force = forceById.get(member.id)
            const midX = (x1 + x2) / 2
            const midY = (y1 + y2) / 2
            const length = Math.hypot(x2 - x1, y2 - y1) || 1
            const nx = -(y2 - y1) / length
            const ny = (x2 - x1) / length
            const isSelected = selected?.kind === 'member' && selected.id === member.id
            return (
              <g key={member.id} onPointerDown={(event) => handleMemberPointerDown(event, member)} style={{ cursor: 'pointer' }}>
                <title>
                  {`Member ${member.id} (${a.label || a.id}–${b.label || b.id})`}
                  {force ? ` · ${force.classification} ${formatFixed(force.force, 3)} kN` : ''}
                </title>
                <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={color}
                  strokeWidth={memberWidth(member)}
                  strokeLinecap="round"
                  opacity={isSelected ? 1 : 0.92}
                />
                {showLabels && (force || isSelected) ? (
                  <text
                    x={midX + nx * 12}
                    y={midY + ny * 12 + 3.5}
                    textAnchor="middle"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                    fill={color}
                    paintOrder="stroke"
                    stroke="#1d1715"
                    strokeWidth="3.5"
                    strokeLinejoin="round"
                  >
                    {force ? `${force.symbol} ${formatFixed(force.force, 2)}` : `T${member.id}`}
                  </text>
                ) : null}
              </g>
            )
          })}
        </g>

        {/* Supports */}
        <g>
          {structure.supports.map((support) => {
            const node = nodeById.get(support.node)
            if (!node) return null
            const [sx, sy] = project(node.x, node.y)
            return (
              <g key={support.id}>
                <title>{`${support.type} support at node ${node.label || node.id}${support.type === 'roller' ? ` (reaction ${support.axis})` : ''}`}</title>
                <SupportSymbol x={sx} y={sy} support={support} />
              </g>
            )
          })}
        </g>

        {/* Loads */}
        <g>
          {loadArrows.map((load, index) => {
            const [x1, y1] = project(load.tail[0], load.tail[1])
            const [x2, y2] = project(load.tip[0], load.tip[1])
            return (
              <g key={`${load.id || 'load'}-${index}`}>
                <title>{`Load ${formatFixed(load.magnitude, 2)} kN at ${formatFixed(load.angle_deg, 1)}°`}</title>
                <ArrowLine x1={x1} y1={y1} x2={x2} y2={y2} color={CHART_COLORS.gold} width={2.2} head={10} />
                <text
                  x={x1 + (x2 - x1) * -0.08}
                  y={y1 + (y2 - y1) * -0.08 + (y2 < y1 ? -6 : 14)}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={CHART_COLORS.gold}
                  paintOrder="stroke"
                  stroke="#1d1715"
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                >
                  {`${formatFixed(load.magnitude, 1)} kN`}
                </text>
              </g>
            )
          })}
        </g>

        {/* Reactions */}
        <g>
          {reactionArrows.map((reaction) => {
            const [x1, y1] = project(reaction.tail[0], reaction.tail[1])
            const [x2, y2] = project(reaction.tip[0], reaction.tip[1])
            return (
              <g key={reaction.symbol}>
                <title>{`${reaction.symbol} = ${formatFixed(reaction.value, 3)} kN`}</title>
                <ArrowLine x1={x1} y1={y1} x2={x2} y2={y2} color={CHART_COLORS.silver} width={1.9} head={8} dashed />
                <text
                  x={x2 + (x2 - x1) * 0.08}
                  y={y2 + (y2 - y1) * 0.08 + (y2 < y1 ? -6 : 12)}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={CHART_COLORS.silver}
                  paintOrder="stroke"
                  stroke="#1d1715"
                  strokeWidth="3"
                  strokeLinejoin="round"
                >
                  {`${reaction.symbol} ${formatFixed(reaction.value, 2)}`}
                </text>
              </g>
            )
          })}
        </g>

        {/* Pending member preview */}
        {pendingNode && cursor ? (
          <line
            x1={project(pendingNode.x, pendingNode.y)[0]}
            y1={project(pendingNode.x, pendingNode.y)[1]}
            x2={project(cursor.x, cursor.y)[0]}
            y2={project(cursor.x, cursor.y)[1]}
            stroke={CHART_COLORS.accent}
            strokeWidth={1.6}
            strokeDasharray="5 4"
            pointerEvents="none"
          />
        ) : null}

        {/* Nodes */}
        <g>
          {structure.nodes.map((node) => {
            const [sx, sy] = project(node.x, node.y)
            const isSelected = selected?.kind === 'node' && selected.id === node.id
            const isPending = pendingMember === node.id
            const hasSupport = structure.supports.some((support) => support.node === node.id)
            const hasLoad = structure.loads.some((load) => load.node === node.id)
            return (
              <g
                key={node.id}
                onPointerDown={(event) => handleNodePointerDown(event, node)}
                style={{ cursor: activeTool === 'select' ? 'grab' : 'pointer' }}
              >
                <title>{`Node ${node.label || node.id} (${formatFixed(node.x, 2)}, ${formatFixed(node.y, 2)})`}</title>
                <circle cx={sx} cy={sy} r={15} fill="transparent" />
                {hasSupport ? <circle cx={sx} cy={sy} r={10.5} fill="none" stroke="rgba(226,201,160,0.30)" strokeWidth={1} /> : null}
                <circle
                  cx={sx}
                  cy={sy}
                  r={isSelected || isPending ? 8.5 : 6.5}
                  fill={isSelected || isPending ? CHART_COLORS.accent : '#211A18'}
                  stroke={isSelected || isPending ? CHART_COLORS.accent : hasLoad ? CHART_COLORS.gold : CHART_COLORS.silver}
                  strokeWidth={2}
                />
                {showLabels ? (
                  <text
                    x={sx}
                    y={sy - 13}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontFamily="IBM Plex Mono, monospace"
                    fill={isSelected ? CHART_COLORS.accent : CHART_COLORS.ink}
                    paintOrder="stroke"
                    stroke="#1d1715"
                    strokeWidth="3.5"
                    strokeLinejoin="round"
                  >
                    {node.label || `N${node.id}`}
                  </text>
                ) : null}
              </g>
            )
          })}
        </g>

        {/* Empty hint */}
        {!structure.nodes.length ? (
          <g pointerEvents="none">
            <text x={W / 2} y={H / 2 - 10} textAnchor="middle" fontSize="15" fill={CHART_COLORS.muted} fontFamily="Space Grotesk, sans-serif">
              Empty canvas
            </text>
            <text x={W / 2} y={H / 2 + 14} textAnchor="middle" fontSize="11" fill="rgba(190,182,177,0.7)" fontFamily="Inter, sans-serif">
              Pick a template, or use the Add node tool and click here.
            </text>
          </g>
        ) : null}
      </svg>

      {/* Toolbar */}
      <div className="absolute top-3 left-3 flex items-center gap-1 rounded-xl border border-line/50 bg-surface/95 p-1 shadow-pop backdrop-blur">
        {toolButtons.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTool(id)
              setPendingMember(null)
            }}
            className={`btn-icon ${activeTool === id ? 'border-accent/55 bg-accent/15 text-accent' : ''}`}
            title={label}
            aria-label={label}
            aria-pressed={activeTool === id}
          >
            <Icon size={14} />
          </button>
        ))}
        <span className="mx-0.5 h-5 w-px bg-line/50" />
        <button type="button" className="btn-icon" onClick={() => setView((v) => ({ ...v, k: clamp(v.k * 1.25, 6, 420) }))} title="Zoom in" aria-label="Zoom in">
          <ZoomIn size={14} />
        </button>
        <button type="button" className="btn-icon" onClick={() => setView((v) => ({ ...v, k: clamp(v.k / 1.25, 6, 420) }))} title="Zoom out" aria-label="Zoom out">
          <ZoomOut size={14} />
        </button>
        <button type="button" className="btn-icon" onClick={fitToNodes} title="Fit structure" aria-label="Fit structure">
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          className={`btn-icon ${snap ? 'border-accent/50 bg-accent/12 text-accent' : ''}`}
          onClick={() => setSnap((value) => !value)}
          title={`Snap to ${SNAP} m grid`}
          aria-label="Toggle grid snapping"
          aria-pressed={snap}
        >
          <Magnet size={14} />
        </button>
        <span className="btn-icon pointer-events-none border-transparent bg-transparent text-muted/70" title="Grid spacing">
          <Grid3x3 size={13} />
        </span>
      </div>

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line/40 bg-surface/90 px-2.5 py-1.5 text-[10px] text-muted backdrop-blur">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full" style={{ background: CHART_COLORS.success }} /> tension
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full" style={{ background: CHART_COLORS.warning }} /> compression
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full" style={{ background: CHART_COLORS.gold }} /> load
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full" style={{ background: CHART_COLORS.silver }} /> reaction
        </span>
      </div>

      {/* Status bar */}
      <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-3 rounded-lg border border-line/40 bg-surface/90 px-2.5 py-1.5 font-mono text-[10px] text-muted backdrop-blur">
        <span>{cursor ? `x ${formatFixed(cursor.x, 2)} · y ${formatFixed(cursor.y, 2)}` : '—'}</span>
        <span>k {formatFixed(view.k, 1)}</span>
        <span className="hidden sm:inline">
          {activeTool === 'add-member' ? (pendingMember ? 'pick the second node' : 'pick the first node') : activeTool === 'add-node' ? 'click to place a node' : activeTool === 'delete' ? 'click an element to delete' : 'drag nodes · drag canvas to pan · wheel to zoom'}
        </span>
      </div>
    </div>
  )
}
