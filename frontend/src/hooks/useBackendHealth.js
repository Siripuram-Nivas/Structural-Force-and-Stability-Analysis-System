import { useEffect, useState } from 'react'
import api from '../services/api'

/** Poll the backend health endpoint so the sidebar can show a truthful connection state. */
export function useBackendHealth(intervalMs = 30000) {
  const [health, setHealth] = useState({ status: 'checking', data: null, error: null })

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const data = await api.health()
        if (!cancelled) setHealth({ status: 'online', data, error: null })
      } catch (error) {
        if (!cancelled) setHealth({ status: 'offline', data: null, error })
      }
    }
    check()
    const timer = window.setInterval(check, intervalMs)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [intervalMs])

  return health
}
