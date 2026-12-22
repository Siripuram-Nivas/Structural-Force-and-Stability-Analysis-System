import { useEffect, useRef, useState } from 'react'
import api from '../services/api'

/**
 * Debounced automatic structural analysis. Every edit to the structure schedules a
 * new POST /api/analyze; older in-flight responses are ignored by sequence number.
 */
export function useAnalysis(structure, { delay = 380, enabled = true } = {}) {
  const [state, setState] = useState({ loading: Boolean(enabled), data: null, error: null })
  const seq = useRef(0)
  const key = JSON.stringify(structure)

  useEffect(() => {
    if (!enabled) return undefined
    const id = ++seq.current
    setState((prev) => ({ ...prev, loading: true }))
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.analyze(structure)
        if (id === seq.current) setState({ loading: false, data, error: null })
      } catch (error) {
        if (id === seq.current) setState({ loading: false, data: null, error })
      }
    }, delay)
    return () => window.clearTimeout(timer)
    // `key` captures every structural change; `structure` itself is intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, delay])

  return state
}
