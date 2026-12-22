import { createContext, useContext, useMemo } from 'react'
import { useStructure } from './StructureContext'
import { useAnalysis } from '../hooks/useAnalysis'

const AnalysisContext = createContext(null)

/**
 * One automatic analysis shared by the whole application. The Structure Designer,
 * Dashboard, Loads page and Reports page all read the same result, so a number shown
 * in one place can never disagree with another.
 */
export function AnalysisProvider({ children }) {
  const { structure } = useStructure()
  const { loading, data, error } = useAnalysis(structure)
  const value = useMemo(
    () => ({ analysis: data, loading, error, structure }),
    [data, loading, error, structure],
  )
  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>
}

export function useAnalysisContext() {
  const context = useContext(AnalysisContext)
  if (!context) throw new Error('useAnalysisContext must be used inside <AnalysisProvider>.')
  return context
}
