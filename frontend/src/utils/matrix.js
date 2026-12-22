/**
 * Small pure matrix / polynomial helpers used for client-side previews and input
 * parsing. All authoritative linear algebra is performed by the Python engine — these
 * helpers only prepare inputs and draw pictures (e.g. rank-k SVD previews).
 */

export function zeros(rows, cols) {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0))
}

export function cloneMatrix(matrix) {
  return matrix.map((row) => row.slice())
}

/** Resize a matrix, preserving existing entries and filling new cells with `fill`. */
export function resizeMatrix(matrix, rows, cols, fill = 0) {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const value = matrix?.[r]?.[c]
      return value === undefined ? fill : value
    }),
  )
}

export function transpose(matrix) {
  if (!matrix.length) return []
  return matrix[0].map((_, c) => matrix.map((row) => row[c]))
}

export function identity(n) {
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (r === c ? 1 : 0)))
}

export function matMul(A, B) {
  const rows = A.length
  const inner = B.length
  const cols = B[0]?.length ?? 0
  const out = zeros(rows, cols)
  for (let r = 0; r < rows; r += 1) {
    for (let k = 0; k < inner; k += 1) {
      const aik = Number(A[r][k]) || 0
      for (let c = 0; c < cols; c += 1) {
        out[r][c] += aik * (Number(B[k][c]) || 0)
      }
    }
  }
  return out
}

export function matVec(A, x) {
  return A.map((row) => row.reduce((sum, value, c) => sum + (Number(value) || 0) * (Number(x[c]) || 0), 0))
}

/** True if every entry is a finite number. */
export function isValidNumberMatrix(matrix) {
  return (
    Array.isArray(matrix) &&
    matrix.length > 0 &&
    matrix.every(
      (row) => Array.isArray(row) && row.length === matrix[0].length && row.every((v) => typeof v === 'number' && Number.isFinite(v)),
    )
  )
}

export function hasInvalidEntries(matrix) {
  return !Array.isArray(matrix) || matrix.some((row) => !Array.isArray(row) || row.some((v) => typeof v !== 'number' || !Number.isFinite(v)))
}

/**
 * Parse a user-typed list of numbers: "1, -4, 1", "[1 −4 1]", "1 -4 1" or "1; -4; 1".
 * Returns { ok, values, error }.
 */
export function parseNumberList(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return { ok: false, values: [], error: 'Enter at least one number.' }
  const cleaned = raw.replace(/[\[\]()]/g, ' ').replace(/[;,]/g, ' ').replace(/\u2212/g, '-')
  const tokens = cleaned.split(/\s+/).filter(Boolean)
  const values = []
  for (const token of tokens) {
    // Accept simple fractions such as 1/3 or -2/5.
    if (/^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(token)) {
      const [num, den] = token.split('/').map(Number)
      if (!den) return { ok: false, values: [], error: `Division by zero in "${token}".` }
      values.push(num / den)
      continue
    }
    const number = Number(token)
    if (!Number.isFinite(number)) {
      return { ok: false, values: [], error: `"${token}" is not a number.` }
    }
    values.push(number)
  }
  if (!values.length) return { ok: false, values: [], error: 'Enter at least one number.' }
  return { ok: true, values, error: null }
}

/**
 * Parse roots for the "form a polynomial from roots" tool.
 * Accepts real or complex numbers: "1, -1, 2", "1+2i, 1-2i, 3", "−i, i", "1/2".
 * Returns { ok, roots, error } where each root is a number or {re, im}.
 */
export function parseRootList(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return { ok: false, roots: [], error: 'Enter at least one root.' }
  const cleaned = raw.replace(/[\[\]()]/g, ' ').replace(/\u2212/g, '-').trim()
  // Commas / semicolons separate roots; without them, whitespace separates roots.
  // Complex roots are written without spaces, e.g. "1+2i".
  const parts = /[,;]/.test(cleaned) ? cleaned.split(/[,;]+/) : cleaned.split(/\s+/)
  const tokens = parts.map((part) => part.replace(/\s+/g, '')).filter(Boolean)
  const roots = []
  const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/

  for (const token of tokens) {
    // Pure real number or simple fraction
    if (NUMBER.test(token) || /^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(token)) {
      if (token.includes('/')) {
        const [a, b] = token.split('/').map(Number)
        if (!b) return { ok: false, roots: [], error: `Division by zero in "${token}".` }
        roots.push(a / b)
      } else {
        roots.push(Number(token))
      }
      continue
    }
    // Complex number a+bi, a-bi, bi, i, -i
    if (/^[+-]?(\d+\.?\d*|\.\d+)?([+-](\d+\.?\d*|\.\d+)?)?i$/.test(token)) {
      const body = token.slice(0, -1)
      if (body === '' || body === '+') {
        roots.push({ re: 0, im: 1 })
        continue
      }
      if (body === '-') {
        roots.push({ re: 0, im: -1 })
        continue
      }
      let split = -1
      for (let i = body.length - 1; i > 0; i -= 1) {
        if (body[i] === '+' || body[i] === '-') {
          split = i
          break
        }
      }
      const reText = split > 0 ? body.slice(0, split) : ''
      const imText = split > 0 ? body.slice(split) : body
      if (reText && !NUMBER.test(reText)) {
        return { ok: false, roots: [], error: `"${token}" is not a valid complex root.` }
      }
      let im
      if (imText === '' || imText === '+') im = 1
      else if (imText === '-') im = -1
      else if (NUMBER.test(imText)) im = Number(imText)
      else return { ok: false, roots: [], error: `"${token}" is not a valid complex root.` }
      const re = reText ? Number(reText) : 0
      if (!Number.isFinite(re) || !Number.isFinite(im)) {
        return { ok: false, roots: [], error: `"${token}" is not a valid complex root.` }
      }
      roots.push(Math.abs(im) < 1e-15 ? re : { re, im })
      continue
    }
    return { ok: false, roots: [], error: `"${token}" is not a recognised number or complex root.` }
  }
  if (!roots.length) return { ok: false, roots: [], error: 'Enter at least one root.' }
  return { ok: true, roots, error: null }
}

/** Horner evaluation of a real polynomial with descending coefficients. */
export function polyEvalReal(coeffs, x) {
  let acc = 0
  for (const c of coeffs) acc = acc * x + c
  return acc
}

/** Format a plain text list of coefficients, e.g. "1, -4, 1". */
export function listToText(values) {
  return values.map((v) => (Object.is(v, -0) ? '0' : String(v))).join(', ')
}

/** Format roots as editable text for the root-form tool. */
export function rootsToText(roots) {
  return roots
    .map((root) => {
      if (typeof root === 'number') return String(root)
      const { re, im } = root
      if (!im) return String(re)
      if (!re) return `${im < 0 ? '-' : ''}${Math.abs(im) === 1 ? '' : Math.abs(im)}i`
      return `${re}${im < 0 ? ' - ' : ' + '}${Math.abs(im) === 1 ? '' : Math.abs(im)}i`
    })
    .join(', ')
}

/** Rank-k truncated reconstruction U_k Σ_k Vᵀ_k from an SVD result. */
export function reconstructRankK(svd, k) {
  if (!svd?.U || !svd?.Vt || !svd?.singular_values) return null
  const U = svd.U
  const Vt = svd.Vt
  const s = svd.singular_values
  const rows = U.length
  const cols = Vt[0]?.length ?? 0
  const out = zeros(rows, cols)
  const limit = Math.max(0, Math.min(k, s.length))
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let sum = 0
      for (let i = 0; i < limit; i += 1) sum += U[r][i] * s[i] * Vt[i][c]
      out[r][c] = sum
    }
  }
  return out
}
