import { formatComplex, formatNumber } from '../../utils/format'

function entryText(value, { complex, digits }) {
  if (value === null || value === undefined) return '—'
  return complex ? formatComplex(value, { digits, compact: true }) : formatNumber(value, { digits })
}

export function MatrixView({
  matrix,
  digits = 5,
  complex = false,
  bracket = true,
  highlight,
  rowLabels,
  columnLabels,
  className = '',
  caption,
  dense = false,
}) {
  const rows = Array.isArray(matrix) ? matrix : []
  if (!rows.length) return <span className="text-muted">—</span>
  const cols = rows[0]?.length ?? 0
  const isHighlighted = (r, c) => {
    if (!highlight) return false
    if (typeof highlight === 'function') return highlight(r, c)
    if (Array.isArray(highlight)) {
      return highlight.some((cell) => (Array.isArray(cell) ? cell[0] === r && cell[1] === c : cell === `${r}:${c}`))
    }
    if (highlight instanceof Set) return highlight.has(`${r}:${c}`)
    return false
  }

  const table = (
    <table className={`mono border-collapse text-[12px] ${dense ? 'leading-tight' : ''}`}>
      {columnLabels?.length ? (
        <thead>
          <tr>
            {rowLabels?.length ? <th /> : null}
            {columnLabels.map((label, index) => (
              <th key={`${label}-${index}`} className="px-1.5 pb-1 text-center text-[9.5px] font-normal text-muted">
                {label}
              </th>
            ))}
          </tr>
        </thead>
      ) : null}
      <tbody>
        {rows.map((row, r) => (
          <tr key={r}>
            {rowLabels?.length ? (
              <th className="pr-2 text-right text-[9.5px] font-normal whitespace-nowrap text-muted">{rowLabels[r] ?? ''}</th>
            ) : null}
            {row.map((value, c) => (
              <td
                key={c}
                className={`px-1.5 text-right tabular-nums ${dense ? 'py-0.5' : 'py-1'} ${
                  isHighlighted(r, c) ? 'rounded bg-accent/15 text-accent' : 'text-ink/90'
                }`}
              >
                {entryText(value, { complex, digits })}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <figure className={`inline-flex max-w-full flex-col ${className}`}>
      <div className={`max-w-full overflow-x-auto ${bracket ? 'matrix-bracket' : ''}`}>{table}</div>
      {caption ? <figcaption className="mt-1 text-[10.5px] text-muted">{caption}</figcaption> : null}
    </figure>
  )
}

export function VectorView({ vector, digits = 5, complex = false, className = '', label }) {
  const values = Array.isArray(vector) ? vector : []
  if (!values.length) return <span className="text-muted">—</span>
  return (
    <span className={`inline-flex max-w-full items-baseline gap-1.5 ${className}`}>
      {label ? <span className="text-[11px] text-muted">{label}</span> : null}
      <span className="mono text-[12px] whitespace-nowrap text-ink/90">
        ({values.map((value) => entryText(value, { complex, digits })).join(', ')})
      </span>
    </span>
  )
}

export function MatrixEquation({ left, right, className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 overflow-x-auto ${className}`}>
      {left}
      <span className="text-[15px] text-muted">=</span>
      {right}
    </div>
  )
}
