import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Minus, Plus } from 'lucide-react'

const toText = (value) => (Number.isFinite(Number(value)) ? String(value) : '')

function normalize(value, minRows, minCols) {
  const rows = Math.max(minRows, Array.isArray(value) ? value.length : 0)
  const cols = Math.max(minCols, Array.isArray(value?.[0]) ? value[0].length : 0)
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => Number(value?.[r]?.[c]) || 0),
  )
}

/**
 * Spreadsheet-style matrix editor with keyboard navigation, row/column resizing
 * and multi-cell paste. Invalid text is highlighted locally and never submitted.
 */
export function MatrixEditor({
  value,
  onChange,
  minRows = 1,
  minCols = 1,
  maxRows = 8,
  maxCols = 8,
  label,
  hint,
  rowLabels,
  colLabels,
  onValidityChange,
  className = '',
  inputClassName = 'cell-input',
  name = 'matrix',
}) {
  const normalized = normalize(value, minRows, minCols)
  const rows = normalized.length
  const cols = normalized[0].length
  const shapeKey = `${rows}x${cols}`

  const [drafts, setDrafts] = useState(() => normalized.map((row) => row.map(toText)))
  const [invalid, setInvalid] = useState(() => new Set())
  const [focused, setFocused] = useState(null)
  const refs = useRef([])
  const lastCommittedRef = useRef(null)

  // Sync text drafts when `value` changes externally (e.g. preset/reset or resize),
  // without clobbering in-progress edits from this editor.
  useEffect(() => {
    if (value === lastCommittedRef.current) return
    lastCommittedRef.current = null
    setDrafts(normalize(value, minRows, minCols).map((row) => row.map(toText)))
    setInvalid(new Set())
  }, [value, minRows, minCols])

  useEffect(() => {
    onValidityChange?.(invalid.size > 0)
  }, [invalid, onValidityChange])

  const commit = (matrix) => {
    lastCommittedRef.current = matrix
    onChange(matrix)
  }

  const setCell = (r, c, raw) => {
    setDrafts((current) =>
      current.map((row, ri) => (ri === r ? row.map((text, ci) => (ci === c ? raw : text)) : row)),
    )
    const cleaned = raw.trim().replace(/,/g, '.')
    const number = Number(cleaned)
    const key = `${r}:${c}`
    if (cleaned === '' || !Number.isFinite(number)) {
      setInvalid((current) => new Set(current).add(key))
      return
    }
    setInvalid((current) => {
      if (!current.has(key)) return current
      const next = new Set(current)
      next.delete(key)
      return next
    })
    commit(
      normalize(value, minRows, minCols).map((row, ri) =>
        ri === r ? row.map((entry, ci) => (ci === c ? number : entry)) : row,
      ),
    )
  }

  const resize = (nextRows, nextCols) => {
    const safeRows = Math.min(maxRows, Math.max(minRows, nextRows))
    const safeCols = Math.min(maxCols, Math.max(minCols, nextCols))
    const base = normalize(value, minRows, minCols)
    const next = Array.from({ length: safeRows }, (_, r) =>
      Array.from({ length: safeCols }, (_, c) => Number(base[r]?.[c]) || 0),
    )
    setDrafts(next.map((row) => row.map(toText)))
    setInvalid(new Set())
    commit(next)
  }

  const focusCell = (r, c) => {
    const target = refs.current?.[r]?.[c]
    if (target) {
      target.focus()
      target.select?.()
    }
  }

  const handleKeyDown = (event, r, c) => {
    if (event.key === 'Enter' || event.key === 'ArrowDown') {
      event.preventDefault()
      focusCell(Math.min(rows - 1, r + 1), c)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusCell(Math.max(0, r - 1), c)
      return
    }
    if (event.key === 'ArrowRight' && event.currentTarget.selectionStart === event.currentTarget.value.length) {
      if (c + 1 < cols) {
        event.preventDefault()
        focusCell(r, c + 1)
      }
      return
    }
    if (event.key === 'ArrowLeft' && event.currentTarget.selectionStart === 0) {
      if (c > 0) {
        event.preventDefault()
        focusCell(r, c - 1)
      }
    }
  }

  const handlePaste = (event, r, c) => {
    const text = event.clipboardData?.getData('text')
    if (!text) return
    const lines = text.replace(/\r/g, '').trim().split('\n')
    const parsed = lines
      .map((line) => line.trim().split(/[\t,;]+|\s+/).map((token) => token.trim()).filter(Boolean))
      .filter((line) => line.length)
    const total = parsed.reduce((sum, line) => sum + line.length, 0)
    if (total <= 1) return // a normal single-cell paste
    event.preventDefault()
    const nextRows = Math.min(maxRows, Math.max(rows, r + parsed.length))
    const widest = Math.max(...parsed.map((line) => line.length))
    const nextCols = Math.min(maxCols, Math.max(cols, c + widest))
    const base = normalize(value, minRows, minCols)
    const next = Array.from({ length: nextRows }, (_, ri) =>
      Array.from({ length: nextCols }, (_, ci) => {
        const token = parsed[ri - r]?.[ci - c]
        if (token === undefined) return Number(base[ri]?.[ci]) || 0
        const number = Number(token.replace(',', '.'))
        return Number.isFinite(number) ? number : 0
      }),
    )
    setDrafts(next.map((row) => row.map(toText)))
    setInvalid(new Set())
    commit(next)
  }

  return (
    <div className={className}>
      {label ? (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="label">{label}</span>
          <span className="mono text-[10px] text-muted">
            {rows}×{cols}
          </span>
        </div>
      ) : null}

      <div className="flex items-start gap-2 overflow-x-auto pb-1">
        {rowLabels?.length ? (
          <div className="mono flex shrink-0 flex-col justify-around pt-0.5 text-[9.5px] text-muted">
            {Array.from({ length: rows }).map((_, r) => (
              <span key={r} className="flex h-9 items-center">
                {rowLabels[r] ?? ''}
              </span>
            ))}
          </div>
        ) : null}

        <div className="matrix-bracket shrink-0">
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(46px, 1fr))` }}
            onPaste={(event) => handlePaste(event, focused?.r ?? 0, focused?.c ?? 0)}
          >
            {Array.from({ length: rows }).map((_, r) =>
              Array.from({ length: cols }).map((__, c) => {
                const key = `${r}:${c}`
                const isInvalid = invalid.has(key)
                return (
                  <input
                    key={key}
                    ref={(node) => {
                      if (!refs.current[r]) refs.current[r] = []
                      refs.current[r][c] = node
                    }}
                    type="text"
                    inputMode="decimal"
                    aria-label={`${name} entry row ${r + 1} column ${c + 1}`}
                    aria-invalid={isInvalid}
                    className={`${inputClassName} ${isInvalid ? 'cell-input-invalid' : ''}`}
                    value={drafts?.[r]?.[c] ?? ''}
                    onChange={(event) => setCell(r, c, event.target.value)}
                    onFocus={() => setFocused({ r, c })}
                    onBlur={() => setFocused((current) => (current?.r === r && current?.c === c ? null : current))}
                    onKeyDown={(event) => handleKeyDown(event, r, c)}
                    onPaste={(event) => {
                      event.stopPropagation()
                      handlePaste(event, r, c)
                    }}
                  />
                )
              }),
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1">
          Rows
          <button type="button" className="btn-icon h-6 w-6" onClick={() => resize(rows - 1, cols)} disabled={rows <= minRows} title="Remove last row">
            <Minus size={11} />
          </button>
          <button type="button" className="btn-icon h-6 w-6" onClick={() => resize(rows + 1, cols)} disabled={rows >= maxRows} title="Add row">
            <Plus size={11} />
          </button>
        </span>
        <span className="inline-flex items-center gap-1">
          Cols
          <button type="button" className="btn-icon h-6 w-6" onClick={() => resize(rows, cols - 1)} disabled={cols <= minCols} title="Remove last column">
            <Minus size={11} />
          </button>
          <button type="button" className="btn-icon h-6 w-6" onClick={() => resize(rows, cols + 1)} disabled={cols >= maxCols} title="Add column">
            <Plus size={11} />
          </button>
        </span>
        <span className="inline-flex items-center gap-1 text-muted/80">
          <ClipboardPaste size={11} /> Paste a block from a spreadsheet
        </span>
        {invalid.size ? <span className="text-warning">{invalid.size} invalid cell(s)</span> : null}
      </div>
      {hint ? <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted/85">{hint}</p> : null}
    </div>
  )
}
