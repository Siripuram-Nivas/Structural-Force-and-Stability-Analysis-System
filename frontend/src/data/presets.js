/** Curated, independently checked presets used across the laboratories. */

export const MATRIX_PRESETS = [
  { id: 'invertible', label: '2×2 invertible', matrix: [[4, 1], [2, 3]], note: 'det = 10, κ ≈ 2.618' },
  { id: 'singular', label: '2×2 singular', matrix: [[1, 2], [2, 4]], note: 'rank 1, det = 0' },
  { id: 'rotation', label: 'Rotation 45°', matrix: [[0.7071067812, -0.7071067812], [0.7071067812, 0.7071067812]], note: 'orthogonal, det = 1' },
  { id: 'symmetric3', label: 'Symmetric 3×3', matrix: [[2, 1, 0], [1, 2, 0], [0, 0, 3]], note: 'λ = 1, 3, 3' },
  { id: 'identity3', label: 'Identity 3×3', matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], note: 'rank 3' },
  { id: 'skew3', label: 'Skew-symmetric 3×3', matrix: [[0, 1, 2], [-1, 0, 3], [-2, -3, 0]], note: 'Aᵀ = −A, det = 0' },
  { id: 'projection', label: 'Projection 30°', matrix: [[0.75, 0.4330127019], [0.4330127019, 0.25]], note: 'rank 1, idempotent' },
  { id: 'wide', label: 'Wide 2×3', matrix: [[1, 2, 3], [4, 5, 6]], note: 'rank 2, nullity 1' },
]

export const SYSTEM_PRESETS = [
  {
    id: 'classic',
    label: 'Classic 3×3',
    A: [[2, 1, -1], [-3, -1, 2], [-2, 1, 2]],
    b: [8, -11, -3],
    note: 'unique solution (2, 3, −1)',
  },
  {
    id: 'dominant',
    label: 'Diagonally dominant 4×4',
    A: [[10, -1, 2, 0], [-1, 11, -1, 3], [2, -1, 10, -1], [0, 3, -1, 8]],
    b: [6, 25, -11, 15],
    note: 'Jacobi and Gauss–Seidel both converge',
  },
  {
    id: 'under',
    label: 'Under-determined',
    A: [[1, 2], [2, 4]],
    b: [3, 6],
    note: 'infinitely many solutions, nullity 1',
  },
  {
    id: 'inconsistent',
    label: 'Inconsistent',
    A: [[1, 2], [2, 4]],
    b: [1, 3],
    note: 'rank(A) < rank([A|b]): no solution',
  },
  {
    id: 'singular',
    label: 'Singular (LU error)',
    A: [[1, 2], [2, 4]],
    b: [1, 2],
    note: 'LU reports SINGULAR_MATRIX',
  },
  {
    id: 'hilbert',
    label: 'Hilbert 3×3',
    A: [[1, 0.5, 1 / 3], [0.5, 1 / 3, 0.25], [1 / 3, 0.25, 0.2]],
    b: [1, 0, 0],
    note: 'ill-conditioned but invertible',
  },
]

export const TRANSFORM_VECTORS = [
  { id: 'x', label: '(10, 0)', vector: [10, 0] },
  { id: 'diagonal', label: '(6, 8)', vector: [6, 8] },
  { id: 'oblique', label: '(−5, 12)', vector: [-5, 12] },
  { id: 'unit', label: '(1, 1)', vector: [1, 1] },
]

export const EIGEN_PRESETS = [
  { id: 'symmetric', label: 'Symmetric 2×2', matrix: [[2, 1], [1, 2]], note: 'λ = 1, 3 · orthogonal eigenvectors' },
  { id: 'rotation', label: 'Rotation 90°', matrix: [[0, -1], [1, 0]], note: 'λ = ±i · complex, diagonalizable over ℂ' },
  { id: 'defective', label: 'Defective', matrix: [[1, 2], [0, 1]], note: 'λ = 1 (mult. 2), geometric multiplicity 1' },
  { id: 'three', label: 'Symmetric 3×3', matrix: [[2, 1, 0], [1, 2, 0], [0, 0, 3]], note: 'λ = 1, 3, 3' },
  { id: 'shear', label: 'Shear', matrix: [[1, 1], [0, 1]], note: 'repeated eigenvalue, defective' },
  { id: 'saddle', label: 'Saddle', matrix: [[3, 0], [0, -1]], note: 'λ = 3, −1 · indefinite' },
  { id: 'tall', label: 'Gram of 3×2', matrix: [[1, 2], [3, 4], [5, 6]], note: 'K = AᵀA for the SVD connection' },
]

export const POLYNOMIAL_PRESETS = [
  { id: 'quad-irrational', label: 'x² − 4x + 1', coeffs: [1, -4, 1], note: 'irrational roots 2 ± √3' },
  { id: 'cubic-trig', label: 'x³ − 3x + 1', coeffs: [1, 0, -3, 1], note: 'three real irrational roots' },
  { id: 'cubic-radical', label: 'x³ − 2', coeffs: [1, 0, 0, -2], note: 'one real and two complex roots' },
  { id: 'ap', label: 'Roots in AP', coeffs: [1, -9, 23, -15], note: 'roots 1, 3, 5' },
  { id: 'gp', label: 'Roots in GP', coeffs: [1, -7, 14, -8], note: 'roots 1, 2, 4' },
  { id: 'hp', label: 'Roots in HP', coeffs: [6, -11, 6, -1], note: 'roots 1, 1/2, 1/3' },
  { id: 'repeated', label: 'Repeated root', coeffs: [1, -2, 1], note: '(x − 1)²' },
  { id: 'complex', label: 'x² + 1', coeffs: [1, 0, 1], note: 'purely imaginary roots ±i' },
  { id: 'quartic', label: 'Quartic', coeffs: [1, 0, -5, 0, 4], note: 'roots ±1, ±2' },
]

export const ROOT_FORM_PRESETS = [
  { id: 'real', label: '1, 2, 3', roots: [1, 2, 3] },
  { id: 'conjugate', label: '1, 2 ± 3i', roots: [1, { re: 2, im: 3 }, { re: 2, im: -3 }] },
  { id: 'imaginary', label: 'i, −i', roots: [{ re: 0, im: 1 }, { re: 0, im: -1 }] },
  { id: 'unit', label: '1/2, 2', roots: [0.5, 2] },
]

export const RECIPROCAL_PRESETS = [
  { id: 'quartic', label: '3x⁴ − 16x³ + 26x² − 16x + 3', coeffs: [3, -16, 26, -16, 3], note: 'u² − 5.333u + 6.667' },
  { id: 'quintic', label: '2x⁵ − 5x⁴ + 3x³ + 3x² − 5x + 2', coeffs: [2, -5, 3, 3, -5, 2], note: 'odd palindromic: factor (x + 1)' },
  { id: 'quartic-b', label: '3x⁴ − 16x³ + 22x² − 16x + 3', coeffs: [3, -16, 22, -16, 3], note: 'complex u-roots' },
  { id: 'anti', label: 'x⁴ + 3x³ − 3x − 1 (anti)', coeffs: [1, 3, 0, -3, -1], note: 'anti-palindromic: ±1 are roots' },
  { id: 'quadratic', label: 'x² − 4x + 1', coeffs: [1, -4, 1], note: 'u = x + 1/x = 4' },
  { id: 'unit-circle', label: 'x² + 1', coeffs: [1, 0, 1], note: 'u = 0, roots ±i' },
  { id: 'non-reciprocal', label: 'x³ − 3x + 1 (not reciprocal)', coeffs: [1, 0, -3, 1], note: 'recogniser must refuse' },
]

export const CLOSURE_MATRIX_PRESETS = [
  { id: 'sym', label: '[[2, 1], [1, 2]]', matrix: [[2, 1], [1, 2]], note: 'p = λ² − 4λ + 3' },
  { id: 'spiral', label: '[[1, −1], [1, 1]]', matrix: [[1, -1], [1, 1]], note: 'p = λ² − 2λ + 2' },
  { id: 'rotation', label: '[[0, −1], [1, 0]]', matrix: [[0, -1], [1, 0]], note: 'p = λ² + 1' },
  { id: 'shear', label: '[[1, 1], [0, 1]]', matrix: [[1, 1], [0, 1]], note: 'p = λ² − 2λ + 1' },
  { id: 'diagonal', label: '[[2, 0], [0, 3]]', matrix: [[2, 0], [0, 3]], note: 'p = λ² − 5λ + 6' },
]

export const SVD_PRESETS = [
  { id: 'tall', label: 'Tall 3×2', matrix: [[1, 2], [3, 4], [5, 6]], note: 'σ = 9.5255, 0.5143' },
  { id: 'wide', label: 'Wide 2×3', matrix: [[1, 2, 3], [4, 5, 6]], note: 'null space dimension 1' },
  { id: 'rank1', label: 'Rank 1', matrix: [[1, 2], [2, 4]], note: 'σ = 5, 0 · singular' },
  { id: 'diagonal', label: 'Diagonal', matrix: [[3, 0], [0, 2]], note: 'σ = 3, 2' },
  { id: 'zero', label: 'Zero matrix', matrix: [[0, 0], [0, 0]], note: 'rank 0' },
  { id: 'symmetric', label: 'Symmetric 3×3', matrix: [[2, 1, 0], [1, 2, 0], [0, 0, 3]], note: 'σ = 3, 3, 1' },
  { id: 'ill', label: 'Ill-conditioned', matrix: [[1, 1], [1, 1.0001]], note: 'large condition number' },
]
