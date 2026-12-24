import { useEffect, useRef } from 'react'
import Plotly from 'plotly.js-dist-min'
import { baseConfig, mergeLayout } from '../../utils/plotTheme'

/**
 * Thin Plotly wrapper. Plotly is only used for charts that genuinely benefit from
 * it (spectra, convergence histories, heatmaps, root loci); the truss and vector
 * diagrams are hand-drawn SVG so they stay crisp and interactive.
 */
export default function PlotlyChart({ data, layout, config, className = '', style, ariaLabel, revision = 0 }) {
  const container = useRef(null)

  useEffect(() => {
    const node = container.current
    if (!node || !Array.isArray(data)) return undefined
    const mergedLayout = mergeLayout(layout)
    try {
      Plotly.react(node, data, mergedLayout, { ...baseConfig, ...config })
    } catch (error) {
      // A malformed trace should not crash the whole page.
      console.error('Plotly render failed', error)
      return undefined
    }

    let observer = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        // Plotly.Plots.resize returns a promise that rejects (asynchronously) when
        // the plot div is hidden or being unmounted during a route transition.
        if (!node.isConnected || node.offsetParent === null) return
        try {
          const pending = Plotly.Plots.resize(node)
          if (pending && typeof pending.catch === 'function') pending.catch(() => {})
        } catch {
          // Ignore resize errors during teardown.
        }
      })
      observer.observe(node)
    }

    return () => {
      observer?.disconnect()
      try {
        Plotly.purge(node)
      } catch {
        // Ignore teardown errors.
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, layout, config, revision])

  return (
    <div
      ref={container}
      className={`w-full ${className}`}
      style={{ minHeight: 240, ...style }}
      role="img"
      aria-label={ariaLabel || 'Data chart'}
    />
  )
}
