import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EA,
  HISTORY_LIMIT,
  initStructureState,
  makeEmptyStructure,
  nextNodeLabel,
  normalizeStructure,
  structureCounts,
  structureReducer,
  toApiStructure,
} from '../../frontend/src/state/structureReducer'

const apply = (state, ...actions) => actions.reduce((current, action) => structureReducer(current, action), state)

describe('structure reducer', () => {
  it('starts from an empty, serialisable structure', () => {
    const state = initStructureState(makeEmptyStructure())
    expect(state.present).toMatchObject({ id: null, name: 'Untitled structure', nodes: [], members: [], supports: [], loads: [] })
    expect(state.past).toEqual([])
    expect(state.future).toEqual([])
  })

  it('normalises untrusted JSON into the canonical editor shape', () => {
    const normalized = normalizeStructure({
      id: 42,
      name: 'Pasted truss',
      nodes: [
        { id: 1, x: '0', y: '0', label: 'A' },
        { id: 2, x: 4, y: 3 },
        { id: 'not-a-node', x: 1, y: 1 },
      ],
      members: [
        { id: 1, nodes: [1, 2] },
        { id: 2, nodes: [1, 2, 3] },
        { id: 3, nodes: [2, 99], EA: -5 },
      ],
      supports: [
        { id: 1, node: 1, type: 'roller', axis: 'x' },
        { id: 2, node: 2, type: 'weird' },
        { id: 3, node: 99, type: 'pin' },
      ],
      loads: [
        { id: 1, node: 2, magnitude: -10, angle_deg: -90 },
        { id: 2, node: 1, magnitude: '5', angle_deg: '30', label: 'Wind' },
        { id: 3, node: 77, magnitude: 3, angle_deg: 0 },
      ],
    })

    expect(normalized.id).toBe('42')
    expect(normalized.nodes).toEqual([
      { id: 1, x: 0, y: 0, label: 'A' },
      { id: 2, x: 4, y: 3 },
    ])
    // Members with invalid arity are dropped; EA defaults when absent.
    expect(normalized.members).toHaveLength(2)
    expect(normalized.members[0]).toMatchObject({ id: 1, nodes: [1, 2], EA: DEFAULT_EA })
    expect(normalized.members[1]).toMatchObject({ id: 3, nodes: [2, 99], EA: -5 })
    // Supports and loads for missing nodes are dropped; invalid types fall back safely.
    expect(normalized.supports).toEqual([
      { id: 1, node: 1, type: 'roller', axis: 'x' },
      { id: 2, node: 2, type: 'pin', axis: 'y' },
    ])
    expect(normalized.loads).toEqual([
      { id: 1, node: 2, magnitude: 0, angle_deg: -90 },
      { id: 2, node: 1, magnitude: 5, angle_deg: 30, label: 'Wind' },
    ])
    expect(normalizeStructure(null)).toEqual(makeEmptyStructure())
  })

  it('builds the API payload with or without a saved id and counts reaction components', () => {
    const withoutId = toApiStructure({ name: 'Draft', nodes: [{ id: 1, x: 0, y: 0 }], supports: [{ node: 1, type: 'pin' }] })
    expect(withoutId).not.toHaveProperty('id')
    expect(withoutId.supports[0]).toMatchObject({ node: 1, type: 'pin', axis: 'y' })

    const withId = toApiStructure({ id: 'abc', name: 'Saved' })
    expect(withId.id).toBe('abc')

    expect(structureCounts(withoutId)).toEqual({ nodes: 1, members: 0, supports: 1, loads: 0, reactionComponents: 2 })
  })

  it('adds nodes with sequential ids and alphabetical labels, then undoes and redoes', () => {
    let state = initStructureState(makeEmptyStructure())
    state = apply(state, { type: 'ADD_NODE', x: 0, y: 0 }, { type: 'ADD_NODE', x: 4, y: 0 }, { type: 'ADD_NODE', x: 2, y: 3 })
    expect(state.present.nodes.map((node) => [node.id, node.label])).toEqual([
      [1, 'A'],
      [2, 'B'],
      [3, 'C'],
    ])
    expect(state.past).toHaveLength(3)

    state = structureReducer(state, { type: 'UNDO' })
    expect(state.present.nodes).toHaveLength(2)
    expect(state.future).toHaveLength(1)

    state = structureReducer(state, { type: 'REDO' })
    expect(state.present.nodes).toHaveLength(3)
    expect(state.future).toHaveLength(0)

    // A new edit after undo clears the redo stack.
    state = structureReducer(structureReducer(state, { type: 'UNDO' }), { type: 'UPDATE_NODE', id: 1, patch: { x: 9 } })
    expect(state.future).toHaveLength(0)
    expect(state.present.nodes[0].x).toBe(9)
    expect(nextNodeLabel(state.present.nodes.map((node) => ({ label: node.label })))).toBe('C')
  })

  it('refuses self-loop and duplicate members and cascades node deletion', () => {
    let state = initStructureState({
      nodes: [
        { id: 1, x: 0, y: 0 },
        { id: 2, x: 4, y: 0 },
        { id: 3, x: 2, y: 3 },
      ],
      members: [{ id: 1, nodes: [1, 2] }],
      supports: [{ id: 1, node: 1, type: 'pin' }],
      loads: [{ id: 1, node: 1, magnitude: 10, angle_deg: -90 }],
    })

    const sameSelfLoop = structureReducer(state, { type: 'ADD_MEMBER', a: 1, b: 1 })
    expect(sameSelfLoop).toBe(state)
    const sameDuplicate = structureReducer(state, { type: 'ADD_MEMBER', a: 2, b: 1 })
    expect(sameDuplicate).toBe(state)

    state = apply(
      state,
      { type: 'ADD_MEMBER', a: 2, b: 3 },
      { type: 'ADD_MEMBER', a: 3, b: 1 },
      { type: 'ADD_LOAD', node: 3, magnitude: 5, angle_deg: 0 },
    )
    expect(state.present.members).toHaveLength(3)
    expect(state.present.loads).toHaveLength(2)

    state = structureReducer(state, { type: 'DELETE_NODE', id: 2 })
    expect(state.present.nodes.map((node) => node.id)).toEqual([1, 3])
    expect(state.present.members.map((member) => member.id)).toEqual([3])
    expect(state.present.supports).toHaveLength(1)
    expect(state.present.loads.map((load) => load.node)).toEqual([1, 3])

    state = structureReducer(state, { type: 'UNDO' })
    expect(state.present.nodes).toHaveLength(3)
    expect(state.present.members).toHaveLength(3)
  })

  it('records a transient drag as a single undo step', () => {
    let state = initStructureState({ nodes: [{ id: 1, x: 0, y: 0 }] })
    state = apply(
      state,
      { type: 'MOVE_NODE', id: 1, x: 1, y: 0, transient: true },
      { type: 'MOVE_NODE', id: 1, x: 2, y: 0, transient: true },
      { type: 'MOVE_NODE', id: 1, x: 3, y: 0, transient: true },
      { type: 'END_DRAG' },
    )
    expect(state.present.nodes[0]).toMatchObject({ x: 3, y: 0 })
    expect(state.past).toHaveLength(1)
    expect(state.dragActive).toBe(false)

    state = structureReducer(state, { type: 'UNDO' })
    expect(state.present.nodes[0]).toMatchObject({ x: 0, y: 0 })
    // A non-transient move always pushes a history entry.
    const moved = structureReducer(state, { type: 'MOVE_NODE', id: 1, x: 5, y: 5 })
    expect(moved.present.nodes[0]).toMatchObject({ x: 5, y: 5 })
    expect(moved.past).toHaveLength(1)
  })

  it('upserts supports per node and removes them by id or node', () => {
    let state = initStructureState({ nodes: [{ id: 1, x: 0, y: 0 }, { id: 2, x: 4, y: 0 }] })
    state = apply(
      state,
      { type: 'SET_SUPPORT', node: 1, supportType: 'pin' },
      { type: 'SET_SUPPORT', node: 2, supportType: 'roller', axis: 'y' },
    )
    expect(state.present.supports).toEqual([
      { id: 1, node: 1, type: 'pin', axis: 'y' },
      { id: 2, node: 2, type: 'roller', axis: 'y' },
    ])

    // Setting again on the same node replaces it without changing its id.
    state = structureReducer(state, { type: 'SET_SUPPORT', node: 1, supportType: 'roller', axis: 'x' })
    expect(state.present.supports).toHaveLength(2)
    expect(state.present.supports[0]).toEqual({ id: 1, node: 1, type: 'roller', axis: 'x' })

    // Unknown nodes are ignored without touching history.
    const before = state
    expect(structureReducer(state, { type: 'SET_SUPPORT', node: 99, supportType: 'pin' })).toBe(before)

    state = structureReducer(state, { type: 'REMOVE_SUPPORT', id: 1 })
    expect(state.present.supports.map((support) => support.node)).toEqual([2])
  })

  it('defaults new loads to a downward load on the chosen node and ignores unknown nodes', () => {
    const state = initStructureState({ nodes: [{ id: 1, x: 0, y: 0 }] })
    expect(structureReducer(state, { type: 'ADD_LOAD', node: 9, magnitude: 5 })).toBe(state)
    const loaded = structureReducer(state, { type: 'ADD_LOAD', node: 1, magnitude: 12.5, angle_deg: -90, label: 'P' })
    expect(loaded.present.loads[0]).toEqual({ id: 1, node: 1, magnitude: 12.5, angle_deg: -90, label: 'P' })
    const updated = structureReducer(loaded, { type: 'UPDATE_LOAD', id: 1, patch: { magnitude: 20 } })
    expect(updated.present.loads[0].magnitude).toBe(20)
    const removed = structureReducer(updated, { type: 'DELETE_LOAD', id: 1 })
    expect(removed.present.loads).toEqual([])
  })

  it('keeps metadata edits out of undo history and caps history length', () => {
    let state = initStructureState(makeEmptyStructure())
    state = structureReducer(state, { type: 'SET_META', patch: { name: 'Renamed', description: 'Notes' } })
    expect(state.present.name).toBe('Renamed')
    expect(state.past).toHaveLength(0)

    for (let i = 0; i < HISTORY_LIMIT + 12; i += 1) {
      state = structureReducer(state, { type: 'ADD_NODE', x: i, y: 0 })
    }
    expect(state.past).toHaveLength(HISTORY_LIMIT)
    expect(state.present.nodes).toHaveLength(HISTORY_LIMIT + 12)

    const cleared = structureReducer(state, { type: 'CLEAR' })
    expect(cleared.present.nodes).toEqual([])
    expect(cleared.past).toEqual([])

    const loaded = structureReducer(state, { type: 'LOAD_STRUCTURE', structure: { name: 'Loaded', nodes: [{ id: 1, x: 0, y: 0 }] } })
    expect(loaded.present.name).toBe('Loaded')
    expect(loaded.past).toEqual([])

    expect(structureReducer(state, { type: 'UNKNOWN_ACTION' })).toBe(state)
  })
})
