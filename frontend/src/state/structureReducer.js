/**
 * STRUCTURA — pure structure reducer.
 *
 * The editor state is kept deliberately serialisable: it is exactly the JSON shape the
 * FastAPI engine consumes (`nodes`, `members`, `supports`, `loads`), plus a name,
 * description and category. All edits go through this reducer so that undo / redo,
 * localStorage persistence and backend saves stay consistent.
 */

export const DEFAULT_EA = 20000
export const HISTORY_LIMIT = 80
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export function makeEmptyStructure() {
  return {
    id: null,
    name: 'Untitled structure',
    description: '',
    category: 'Custom',
    nodes: [],
    members: [],
    supports: [],
    loads: [],
  }
}

export function nextId(items = []) {
  return items.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0) + 1
}

/** Pick the first unused alphabetic node label: A, B, C … then A1, B1 … */
export function nextNodeLabel(nodes = []) {
  const used = new Set(nodes.map((node) => String(node?.label || '').toUpperCase()).filter(Boolean))
  for (let i = 0; i < LETTERS.length; i += 1) {
    if (!used.has(LETTERS[i])) return LETTERS[i]
  }
  for (let round = 1; round < 100; round += 1) {
    for (let i = 0; i < LETTERS.length; i += 1) {
      const label = `${LETTERS[i]}${round}`
      if (!used.has(label)) return label
    }
  }
  return `N${nodes.length + 1}`
}

const finite = (value, fallback = 0) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

/** Coerce arbitrary JSON into the canonical editor shape. */
export function normalizeStructure(input) {
  if (!input || typeof input !== 'object') return makeEmptyStructure()
  const nodes = Array.isArray(input.nodes)
    ? input.nodes
        .filter((node) => node && Number.isFinite(Number(node.id)))
        .map((node) => ({
          id: Number(node.id),
          x: finite(node.x),
          y: finite(node.y),
          ...(node.label ? { label: String(node.label) } : {}),
        }))
    : []

  const nodeIds = new Set(nodes.map((node) => node.id))

  const members = Array.isArray(input.members)
    ? input.members
        .filter((member) => member && Array.isArray(member.nodes) && member.nodes.length === 2)
        .map((member, index) => ({
          id: Number.isFinite(Number(member.id)) ? Number(member.id) : index + 1,
          nodes: member.nodes.map((id) => Number(id)),
          EA: finite(member.EA, DEFAULT_EA),
          ...(member.label ? { label: String(member.label) } : {}),
        }))
    : []

  const supports = Array.isArray(input.supports)
    ? input.supports
        .filter((support) => support && nodeIds.has(Number(support.node)))
        .map((support, index) => ({
          id: Number.isFinite(Number(support.id)) ? Number(support.id) : index + 1,
          node: Number(support.node),
          type: support.type === 'roller' ? 'roller' : 'pin',
          axis: support.axis === 'x' ? 'x' : 'y',
        }))
    : []

  const loads = Array.isArray(input.loads)
    ? input.loads
        .filter((load) => load && nodeIds.has(Number(load.node)))
        .map((load, index) => ({
          id: Number.isFinite(Number(load.id)) ? Number(load.id) : index + 1,
          node: Number(load.node),
          magnitude: Math.max(0, finite(load.magnitude)),
          angle_deg: finite(load.angle_deg),
          ...(load.label ? { label: String(load.label) } : {}),
        }))
    : []

  return {
    id: input.id ? String(input.id) : null,
    name: String(input.name || 'Untitled structure'),
    description: String(input.description || ''),
    category: input.category ? String(input.category) : 'Custom',
    nodes,
    members,
    supports,
    loads,
  }
}

/** The exact payload sent to POST /api/analyze, PUT /api/structures/:id, etc. */
export function toApiStructure(structure) {
  const normalized = normalizeStructure(structure)
  return {
    ...(normalized.id ? { id: normalized.id } : {}),
    name: normalized.name,
    description: normalized.description,
    category: normalized.category,
    nodes: normalized.nodes,
    members: normalized.members,
    supports: normalized.supports,
    loads: normalized.loads,
  }
}

export function structureCounts(structure) {
  return {
    nodes: structure?.nodes?.length ?? 0,
    members: structure?.members?.length ?? 0,
    supports: structure?.supports?.length ?? 0,
    loads: structure?.loads?.length ?? 0,
    reactionComponents: (structure?.supports ?? []).reduce(
      (sum, support) => sum + (support.type === 'pin' ? 2 : 1),
      0,
    ),
  }
}

export function structureFingerprint(structure) {
  const normalized = normalizeStructure(structure)
  return JSON.stringify({
    nodes: normalized.nodes,
    members: normalized.members,
    supports: normalized.supports,
    loads: normalized.loads,
    name: normalized.name,
    description: normalized.description,
    category: normalized.category,
  })
}

function pushHistory(state, nextPresent) {
  return {
    ...state,
    present: nextPresent,
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    future: [],
    dragActive: false,
  }
}

function withNodes(state, nodes) {
  return { ...state, present: { ...state.present, nodes } }
}

export function initStructureState(structure) {
  return {
    present: normalizeStructure(structure || makeEmptyStructure()),
    past: [],
    future: [],
    dragActive: false,
  }
}

export function structureReducer(state, action) {
  switch (action.type) {
    case 'LOAD_STRUCTURE':
      return initStructureState(action.structure)

    case 'SET_META': {
      // Metadata edits are cheap and should not flood the undo stack.
      return { ...state, present: { ...state.present, ...action.patch } }
    }

    case 'ADD_NODE': {
      const id = nextId(state.present.nodes)
      const node = {
        id,
        x: finite(action.x),
        y: finite(action.y),
        label: action.label ? String(action.label) : nextNodeLabel(state.present.nodes),
      }
      return pushHistory(state, { ...state.present, nodes: [...state.present.nodes, node] })
    }

    case 'UPDATE_NODE': {
      const nodes = state.present.nodes.map((node) =>
        node.id === action.id ? { ...node, ...action.patch } : node,
      )
      return pushHistory(state, { ...state.present, nodes })
    }

    case 'MOVE_NODE': {
      const nodes = state.present.nodes.map((node) =>
        node.id === action.id ? { ...node, x: finite(action.x), y: finite(action.y) } : node,
      )
      const next = { ...state.present, nodes }
      if (!action.transient) return pushHistory(state, next)
      if (state.dragActive) return { ...state, present: next }
      // First transient move of a drag: snapshot the pre-drag geometry once.
      return {
        ...state,
        present: next,
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        future: [],
        dragActive: true,
      }
    }

    case 'END_DRAG':
      return state.dragActive ? { ...state, dragActive: false } : state

    case 'DELETE_NODE': {
      const nodes = state.present.nodes.filter((node) => node.id !== action.id)
      const members = state.present.members.filter((member) => !member.nodes.includes(action.id))
      const supports = state.present.supports.filter((support) => support.node !== action.id)
      const loads = state.present.loads.filter((load) => load.node !== action.id)
      return pushHistory(state, { ...state.present, nodes, members, supports, loads })
    }

    case 'ADD_MEMBER': {
      const { a, b } = action
      if (a === b) return state
      const duplicate = state.present.members.some(
        (member) =>
          (member.nodes[0] === a && member.nodes[1] === b) ||
          (member.nodes[0] === b && member.nodes[1] === a),
      )
      if (duplicate) return state
      const member = {
        id: nextId(state.present.members),
        nodes: [a, b],
        EA: finite(action.EA, DEFAULT_EA),
      }
      return pushHistory(state, { ...state.present, members: [...state.present.members, member] })
    }

    case 'UPDATE_MEMBER': {
      const members = state.present.members.map((member) =>
        member.id === action.id ? { ...member, ...action.patch } : member,
      )
      return pushHistory(state, { ...state.present, members })
    }

    case 'DELETE_MEMBER':
      return pushHistory(state, {
        ...state.present,
        members: state.present.members.filter((member) => member.id !== action.id),
      })

    case 'SET_SUPPORT': {
      const node = Number(action.node)
      if (!state.present.nodes.some((item) => item.id === node)) return state
      const existing = state.present.supports.find((support) => support.node === node)
      const support = {
        id: existing ? existing.id : nextId(state.present.supports),
        node,
        type: action.supportType === 'roller' ? 'roller' : 'pin',
        axis: action.axis === 'x' ? 'x' : 'y',
      }
      const supports = existing
        ? state.present.supports.map((item) => (item.node === node ? support : item))
        : [...state.present.supports, support]
      return pushHistory(state, { ...state.present, supports })
    }

    case 'REMOVE_SUPPORT': {
      const supports = state.present.supports.filter(
        (support) => support.id !== action.id && support.node !== action.node,
      )
      return pushHistory(state, { ...state.present, supports })
    }

    case 'ADD_LOAD': {
      if (!state.present.nodes.some((node) => node.id === action.node)) return state
      const load = {
        id: nextId(state.present.loads),
        node: Number(action.node),
        magnitude: Math.max(0, finite(action.magnitude)),
        angle_deg: finite(action.angle_deg, -90),
        ...(action.label ? { label: String(action.label) } : {}),
      }
      return pushHistory(state, { ...state.present, loads: [...state.present.loads, load] })
    }

    case 'UPDATE_LOAD': {
      const loads = state.present.loads.map((load) =>
        load.id === action.id ? { ...load, ...action.patch } : load,
      )
      return pushHistory(state, { ...state.present, loads })
    }

    case 'DELETE_LOAD':
      return pushHistory(state, {
        ...state.present,
        loads: state.present.loads.filter((load) => load.id !== action.id),
      })

    case 'CLEAR':
      return initStructureState(makeEmptyStructure())

    case 'UNDO': {
      if (!state.past.length) return state
      const previous = state.past[state.past.length - 1]
      return {
        present: previous,
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
        dragActive: false,
      }
    }

    case 'REDO': {
      if (!state.future.length) return state
      const [next, ...rest] = state.future
      return {
        present: next,
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        future: rest,
        dragActive: false,
      }
    }

    default:
      return state
  }
}
