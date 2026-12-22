import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from 'react'
import {
  initStructureState,
  makeEmptyStructure,
  normalizeStructure,
  structureReducer,
  toApiStructure,
} from './structureReducer'

const STORAGE_KEY = 'structura.structure.v1'
const StructureContext = createContext(null)

function readPersisted() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && Array.isArray(parsed.nodes)) return normalizeStructure(parsed)
  } catch {
    // A corrupted entry must never stop the application from loading.
  }
  return null
}

export function StructureProvider({ children }) {
  const [state, dispatch] = useReducer(structureReducer, undefined, () =>
    initStructureState(readPersisted() || makeEmptyStructure()),
  )
  const [source, setSource] = useState({ label: 'Local draft', templateId: null, notes: [] })

  // Persist the working draft (debounced) so a reload never loses edits.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.present))
      } catch {
        // Storage can be full or disabled; the app still works in memory.
      }
    }, 220)
    return () => window.clearTimeout(timer)
  }, [state.present])

  const loadStructure = useCallback((structure, meta = {}) => {
    const normalized = normalizeStructure(structure)
    dispatch({ type: 'LOAD_STRUCTURE', structure: normalized })
    setSource({
      label: meta.label || (normalized.id ? 'Saved project' : 'Local draft'),
      templateId: meta.templateId || null,
      notes: Array.isArray(meta.notes) ? meta.notes : [],
    })
  }, [])

  const newStructure = useCallback(() => {
    dispatch({ type: 'CLEAR' })
    setSource({ label: 'New structure', templateId: null, notes: [] })
  }, [])

  const loadTemplate = useCallback(
    (template) => {
      if (!template) return
      loadStructure(
        {
          name: template.name,
          description: template.description || '',
          category: template.category || 'Template',
          nodes: template.nodes,
          members: template.members,
          supports: template.supports,
          loads: template.loads,
        },
        { label: `Template · ${template.name}`, templateId: template.id, notes: template.teaching_notes },
      )
    },
    [loadStructure],
  )

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), [])
  const redo = useCallback(() => dispatch({ type: 'REDO' }), [])

  const value = useMemo(
    () => ({
      structure: state.present,
      dispatch,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      undo,
      redo,
      loadStructure,
      loadTemplate,
      newStructure,
      source,
      payload: toApiStructure(state.present),
      counts: {
        nodes: state.present.nodes.length,
        members: state.present.members.length,
        supports: state.present.supports.length,
        loads: state.present.loads.length,
      },
    }),
    [state, undo, redo, loadStructure, loadTemplate, newStructure, source],
  )

  return <StructureContext.Provider value={value}>{children}</StructureContext.Provider>
}

export function useStructure() {
  const context = useContext(StructureContext)
  if (!context) throw new Error('useStructure must be used inside <StructureProvider>.')
  return context
}
