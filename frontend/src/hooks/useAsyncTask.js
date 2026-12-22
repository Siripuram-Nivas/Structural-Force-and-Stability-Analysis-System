import { useCallback, useRef, useState } from 'react'

/**
 * Run an async task with race protection: only the most recent call may update
 * `data`, `error` and `loading`. `run` accepts a thunk so callers never need to
 * memoise API wrappers:
 *
 *   const task = useAsyncTask()
 *   await task.run(() => api.gaussian(payload))
 */
export function useAsyncTask(initialData = null) {
  const initialRef = useRef(initialData)
  const seq = useRef(0)
  const [state, setState] = useState({
    loading: false,
    data: initialData,
    error: null,
    hasRun: false,
  })

  const run = useCallback(async (task) => {
    const id = ++seq.current
    setState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const data = await task()
      if (id === seq.current) {
        setState({ loading: false, data, error: null, hasRun: true })
      }
      return data
    } catch (error) {
      if (id === seq.current) {
        setState({ loading: false, data: null, error, hasRun: true })
      }
      return null
    }
  }, [])

  const reset = useCallback(() => {
    seq.current += 1
    setState({ loading: false, data: initialRef.current, error: null, hasRun: false })
  }, [])

  const clearError = useCallback(() => setState((prev) => ({ ...prev, error: null })), [])

  return { ...state, run, reset, clearError }
}
