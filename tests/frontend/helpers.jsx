import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StructureProvider } from '../../frontend/src/state/StructureContext'
import { AnalysisProvider } from '../../frontend/src/state/AnalysisContext'
import { ToastProvider } from '../../frontend/src/state/ToastContext'

export const STORAGE_KEY = 'structura.structure.v1'

/**
 * Render a page inside the same providers main.jsx uses, in the same order:
 * ToastProvider → StructureProvider → AnalysisProvider (which reads the active
 * structure through useStructure).
 */
export function renderWithProviders(
  ui,
  { route = '/', state, structure, withStructure = false, withAnalysis = false, withToast = false } = {},
) {
  window.localStorage.clear()
  if (structure) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(structure))
  let tree = ui
  if (withToast) tree = <ToastProvider>{tree}</ToastProvider>
  if (withAnalysis) tree = <AnalysisProvider>{tree}</AnalysisProvider>
  if (withStructure) tree = <StructureProvider>{tree}</StructureProvider>
  return render(
    <MemoryRouter initialEntries={[state ? { pathname: route, state } : route]}>{tree}</MemoryRouter>,
  )
}

/** A minimal saved structure used to seed the designer / reports / dashboard pages. */
export const SIMPLE_STRUCTURE = {
  name: 'Seeded test truss',
  description: 'Two bars and a support, used by the frontend test-suite.',
  category: 'Custom',
  nodes: [
    { id: 1, x: 0, y: 0, label: 'A' },
    { id: 2, x: 4, y: 0, label: 'B' },
    { id: 3, x: 2, y: 3, label: 'C' },
  ],
  members: [
    { id: 1, nodes: [1, 2], EA: 20000 },
    { id: 2, nodes: [1, 3], EA: 20000 },
    { id: 3, nodes: [2, 3], EA: 20000 },
  ],
  supports: [
    { id: 1, node: 1, type: 'pin', axis: 'y' },
    { id: 2, node: 2, type: 'roller', axis: 'y' },
  ],
  loads: [{ id: 1, node: 3, magnitude: 10, angle_deg: -90, label: 'P' }],
}

export function makeDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
