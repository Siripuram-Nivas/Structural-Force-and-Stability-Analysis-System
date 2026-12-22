# STRUCTURA — Mathematical Model

This document states every model, convention, algorithm and acceptance criterion implemented
in `backend/app/mathematics/`. Notation: vectors are columns, `A ∈ ℝ^(m×n)`, `x ∈ ℝⁿ`,
`b ∈ ℝᵐ`; `‖·‖∞` is the maximum-row-sum matrix norm or the max-absolute vector norm,
`‖·‖₂` the Euclidean norm, `‖·‖_F` the Frobenius norm.

---

## 1. Conventions

| Quantity | Convention |
| --- | --- |
| Coordinates | Global `x` to the right, `y` up; metres |
| Angles | Degrees, counter-clockwise from `+x`; polar force `(F, θ)` → `(F cos θ, F sin θ)` |
| Forces | kN |
| Member axial force `T_k` | **Tension positive** (a positive `T_k` pulls its end joints toward each other) |
| Reactions | Force of the **support on the structure**, components in global `+x` / `+y` |
| Supports | `pin` → two reactions `(R_x, R_y)`; `roller` with `axis="y"` → vertical reaction; `axis="x"` → horizontal reaction |
| Axial rigidity `EA` | kN, used **only** for the stiffness matrix `K_ff` in the eigenvalue laboratory |
| Working tolerance `tol` | Pivot / rank threshold, default `1e-9` (allowed `0 < tol ≤ 1`) |
| Verification tolerance `verify_tol` | Acceptance bound for checks, default `1e-8` |

---

## 2. Scalars, vectors, forces and direction spaces (`vectors.py`)

A planar force is stored as `(fx, fy)`; a spatial vector for the direction-space analysis as
`(fx, fy, fz)`. Polar and rectangular forms are related by

$$F_x = F\cos\theta,\qquad F_y = F\sin\theta,\qquad
F = \sqrt{F_x^2+F_y^2},\qquad \theta = \operatorname{atan2}(F_y, F_x)\bmod 360^\circ .$$

* **Resultant:** component-wise sum `R = Σ Fᵢ`, with `|R|`, `atan2` direction, quadrant label and
  compass arrow. The sum is checked against an independent recomputation of the rectangular
  components.
* **Unit vector:** `u = F / |F|` (`F ≠ 0`).
* **Angle between vectors:** `arccos(⟨u, v⟩ / (|u||v|))`.
* **Direction space:** for a list of vectors `v₁ … v_k` (as rows of a `k×3` matrix) the engine
  computes the rank by RREF, extracts a basis of the row space, and reports the dimension of
  `span{vᵢ}`. Parallel vectors → dimension 1 (a line), two non-parallel planar vectors →
  dimension 2 (a plane), etc. Zero vectors are skipped and counted. No verification is claimed
  for an empty input.

Forces are decomposed per load (`loads`) and per polar entry (`forces`); the two groups get
separate resultants and each entry is independently recomputed for verification.

---

## 3. Matrices, determinants, inverses and subspaces (`matrices.py`)

* **RREF** by Gauss–Jordan with partial pivoting; a pivot is accepted when its magnitude
  exceeds `tol · max(1, ‖A‖∞)` (scale-aware). `rank` = number of accepted pivots.
* **Determinant** by Gaussian elimination with partial pivoting: `det = (−1)^{swaps} Π pivotᵢ`;
  if the largest candidate pivot in a column is `≤ tol` the determinant is returned as `0`
  (singular within working precision) without fabricating a value.
* **Inverse — two independent methods:**
  1. *Adjugate:* `A⁻¹ = adj(A)/det(A)`, cofactor `Cᵢⱼ = (−1)^{i+j} Mᵢⱼ`, `adj(A) = Cᵀ`.
  2. *Row reduction:* `[A | I] → [I | A⁻¹]` by Gauss–Jordan.
  Both are compared with each other and with `numpy.linalg.inv`; the identity residual
  `‖A A⁻¹ − I‖` is reported. A singular matrix produces **no** inverse.
* **Rank–nullity:** `rank + nullity = n`.
* **Four fundamental subspaces** from RREF:
  * `Row(A)` — non-zero rows of RREF;
  * `Null(A)` — special solutions of `Ax = 0` for each free variable;
  * `Col(A)` — pivot columns of the original `A`;
  * `Null(Aᵀ)` (left null space) — null space of `Aᵀ`.
  Orthogonal complements and dimension identities are reported for the web laboratory.
* **Condition number:** `κ₂ = σ_max/σ_min` from the SVD (`∞` for a singular square matrix).
* **Verification** (`lab.matrix_lab`): determinant against `numpy.linalg.det` and a cofactor
  expansion, inverse against `numpy.linalg.inv`, `A A⁻¹ ≈ I`, rank against the numerical SVD
  rank, and subspace residuals `A v ≈ 0`, `Aᵀ w ≈ 0`.

---

## 4. Systems of linear equations (Module 5)

### 4.1 Gaussian elimination with partial pivoting (`gaussian.py`)

For `k = 0 … min(m,n)−1`: choose the row `p ≥ k` with the largest `|a_{pk}|`. If
`|a_{pk}| ≤ tol` the column has no usable pivot (skip it — rank-revealing behaviour for
rectangular / rank-deficient systems). Otherwise swap rows `k` and `p`, record the pivot and the
elimination multipliers `m_{ik} = a_{ik}/a_{kk}`, and update the trailing rows and the
right-hand side. Every operation is appended to a `steps` trace (matrix snapshot, pivot,
multipliers, description) for the UI.

Back substitution then classifies the system from the echelon form:

| Condition | `status` | `solution` | `unique` |
| --- | --- | --- | --- |
| Row `[0 … 0 | c]`, `|c| > tol` | `inconsistent` | `null` | `false` |
| `rank(A) = n = m` | `unique` | `x` | `true` |
| `rank(A) < n`, consistent | `underdetermined` | particular solution (free variables set to 0) | `false` |
| `m > n`, `rank(A) = n` | `unique` | least-squares solution (full column rank) | `true` |

### 4.2 Gauss–Jordan (`gauss_jordan.py`)

Full reduction to RREF `[R | c]`: partial pivoting, normalisation of the pivot row to 1,
elimination above and below the pivot. From RREF:

* inconsistent ⇔ a row `[0 … 0 | c]`, `c ≠ 0`;
* unique ⇔ pivot in every column;
* otherwise underdetermined with free columns → particular solution (free variables 0) and the
  null-space basis from the RREF.

### 4.3 LU decomposition — Doolittle with partial pivoting (`lu_decomposition.py`)

`P A = L U` with unit lower-triangular `L` and upper-triangular `U`, built column by column
with row interchanges tracked in a permutation vector. If a pivot is `≤ tol` the matrix is
numerically singular and the engine raises `MathError("SINGULAR_MATRIX")` → HTTP 422.
For a non-singular `A` the system is solved in three steps:

1. forward substitution `L y = P b`,
2. back substitution `U x = y`,
3. verification.

A `PA − LU` residual is reported as well.

### 4.4 Iterative methods — Jacobi and Gauss–Seidel (`iterative_methods.py`)

Split `A = D + L + U` (diagonal, strictly lower, strictly upper). Both methods require a
**square** matrix with non-zero diagonal entries (error code otherwise).

* **Jacobi:** `x⁽ᵏ⁺¹⁾ = D⁻¹(b − (L+U)x⁽ᵏ⁾)` — every component uses the previous iterate.
* **Gauss–Seidel:** `xᵢ⁽ᵏ⁺¹⁾ = (bᵢ − Σ_{j<i} aᵢⱼ xⱼ⁽ᵏ⁺¹⁾ − Σ_{j>i} aᵢⱼ xⱼ⁽ᵏ⁾)/aᵢᵢ` — newest
  values are used immediately.

Convergence theory reported with every run: the iteration `x⁽ᵏ⁺¹⁾ = T x⁽ᵏ⁾ + c` converges for
every `x⁽⁰⁾` iff `ρ(T) < 1`, with `T_J = −D⁻¹(L+U)` and `T_GS = −(D+L)⁻¹U`. Strict diagonal
dominance guarantees both; for symmetric positive definite `A`, Gauss–Seidel converges for
every start (Ostrowski–Reich). The engine computes `ρ(T_J)` and `ρ(T_GS)` numerically and lists
the satisfied criteria.

Stopping rule (scaled tolerance `tolerance_used = tol · max(1, ‖b‖∞)`):

* **converged** — `‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞ ≤ tolerance_used` (equivalently the residual on the same
  scale); then `solution` is exposed and independently verified with the residual bound and a
  NumPy reference;
* **diverged** — a non-finite iterate appears or `‖x⁽ᵏ⁾‖∞` exceeds the blow-up threshold
  `10¹² · max(1, ‖x⁽⁰⁾‖∞)`; `solution = null`, `verified = false`;
* **not_converged** — the iteration budget `max_iter` is exhausted; `solution = null`,
  `verified = false`.

A converged run whose independent verification fails also reports `solution = null`.

`/api/solve/iterative` runs Jacobi, Gauss–Seidel or both. With `normal_equations: true` a
rectangular system is replaced by the square normal equations `AᵀA x = Aᵀb` first.
`/api/solve/compare` runs Gaussian, Gauss–Jordan, LU, Jacobi and Gauss–Seidel on the same
system and reports per-method solutions, iteration counts, residuals, verification flags and
their agreement with Gaussian elimination. The overall `verification.verified` is `true` only
when **every** method produced a verified solution.

---

## 5. Linear transformations (`transformations.py`)

A 2×2 matrix `T` maps a force vector `F` to `F′ = T F`. Presets:

| Preset | Matrix | det | Notes |
| --- | --- | --- | --- |
| `rotation` (θ) | `[[cos θ, −sin θ], [sin θ, cos θ]]` | 1 | orthogonal, preserves lengths and angles |
| `reflection_x` | `[[1, 0], [0, −1]]` | −1 | `Fy → −Fy` |
| `reflection_y` | `[[−1, 0], [0, 1]]` | −1 | `Fx → −Fx` |
| `reflection_line` (θ) | `[[cos 2θ, sin 2θ], [sin 2θ, −cos 2θ]]` | −1 | reflection in the line at angle θ |
| `scale` (kx, ky) | `[[kx, 0], [0, ky]]` | `kx·ky` | area scales by `|det|` |
| `shear_x` (k) / `shear_y` (k) | `[[1, k], [0, 1]]` / `[[1, 0], [k, 1]]` | 1 | preserves area, not lengths |
| `projection` (θ) | `uuᵀ`, `u = (cos θ, sin θ)` | 0 | rank 1, kernel = line perpendicular to `u` |
| `frame_rotation` (θ) | `R(θ)ᵀ = R(−θ)` | 1 | re-expresses the vector in axes rotated by θ |
| `custom` | user 2×2 matrix | any | shape and finiteness validated |

For each transformation the engine reports the matrix, `det`, `tr`, eigenvalues, rank, nullity,
kernel basis, image basis, the transformed vector, and the verification checks

* `F′ = T·F` recomputed independently, and
* linearity `T(cu + dv) = c T(u) + d T(v)` for fixed probe vectors `u, v` and scalars `c, d`.

The rotation family satisfies `RᵀR = I`; singular presets report rank 1 and a non-trivial kernel
instead of pretending to be invertible.

---

## 6. Structural model — 2D pin-jointed truss (`structural_solver.py`)

### 6.1 Unknowns and equations

Let `n` = number of nodes, `m` = number of members, `r` = number of reaction components
(pin: 2, roller: 1). The unknown vector is

$$X = [\,T_1,\dots,T_m,\; R_1,\dots,R_r\,]^\top \in \mathbb{R}^{m+r}.$$

There are `2n` joint-equilibrium equations: for every node `i`, one row `ΣFx = 0` and one row
`ΣFy = 0`. For member `k` joining node `a` to node `b` with

$$\Delta = (x_b-x_a,\; y_b-y_a),\quad L = \|\Delta\|_2,\quad e = (c, s) = \Delta / L,$$

the member column of `A` contains `+e` in node `a`'s two rows and `−e` in node `b`'s two rows
(tension pulls `a` along `+e` and `b` along `−e`). A pin at node `i` adds a unit column in row
`(i, x)` and another in row `(i, y)`; a roller adds a unit column in its axis row. External
loads `F_ext` (sum of every load resolved at its node) move to the right-hand side:

$$A X = B,\qquad B = -F_{\text{ext}}.$$

All member forces and reactions follow from one solve. The matrix `A`, `B`, the symbolic row
and column labels (`Tk`, `R{node}{x|y}`) and the equations `row: Σ = 0` are returned for display.

### 6.2 Worked example — the triangle truss

Nodes `1 = (0,0)`, `2 = (4,0)`, `3 = (2,3)`; members `1 = 1–2`, `2 = 1–3`, `3 = 2–3`;
pin at 1, vertical roller at 2; `10 kN` downward at node 3. With `√13` and
`c = 2/√13`, `s = 3/√13`:

```
            T1     T2     T3    R1x   R1y   R2y        B
node1 Fx [  1     c      0      1     0     0    ]    0
node1 Fy [  0     s      0      0     1     0    ]    0
node2 Fx [ -1     0     -c      0     0     0    ]    0
node2 Fy [  0     0      s      0     0     1    ]    0
node3 Fx [  0    -c      c      0     0     0    ]    0
node3 Fy [  0    -s     -s      0     0     0    ]  +10
```

Row `node3 Fy` is `+(10)` because `B = −F_ext = −(0, −10) = (0, +10)`. Solving by symmetry
(`T2 = T3 = t`): `−2 s t = 10` gives

$$T_2 = T_3 = -\frac{5\sqrt{13}}{3} \approx -6.00925\ \text{kN (compression)},\qquad
T_1 = -c\,T_2 = +\frac{10}{3} \approx +3.33333\ \text{kN (tension)},$$

$$R_{1y} = -s\,T_2 = 5\ \text{kN},\qquad R_{2y} = 5\ \text{kN},\qquad R_{1x} = 0.$$

These are exactly the values asserted in `test_triangle_truss_matches_hand_calculation` and in
`sample_data/01_triangle_determinate.json`.

### 6.3 Rank-based classification

Let `rankA = rank(A)`, `rankAug = rank([A | b])` (computed from RREF with tolerance `tol`).

| Test | Meaning |
| --- | --- |
| `consistent` | `rankA = rankAug` (Rouché–Capelli) |
| `stable` | `rankA = 2n = rows` — no non-trivial mechanism |
| `mechanisms` | `2n − rankA` independent mechanisms |
| degree of indeterminacy | `cols − rows` when stable |
| self-stress dimension | `cols − rows` when stable; otherwise `nullity − mechanisms` |
| Maxwell count | `m + r` compared with `2n` — a necessary count only, reported for teaching |

Status precedence (first match wins):

1. **invalid** — validation errors (no matrix is built; `solution = null`, `verification = null`);
2. **inconsistent** — `rank([A|b]) > rank(A)`: no equilibrium solution for these loads;
3. **unstable** — `rank(A) < 2n`: mechanisms exist. If the system is consistent, the
   particular solution is still returned and verified as a solution of `A X = B`, but the
   classification remains `unstable`;
4. **indeterminate** — stable with `cols > rows`: infinitely many solutions;
5. **determinate** — stable with `cols = rows` and full rank: unique solution.

### 6.4 Solution strategy per status

* **Unique (`determinate`)**: solved by Gaussian elimination on the square full-rank system —
  the same hand-written elimination as `/api/solve/gaussian` — with partial pivoting.
* **Indeterminate**: the equilibrium equations are consistent but underdetermined. STRUCTURA
  returns the **minimum-norm representative**

  $$X = A^{+} B = \arg\min\{\|X\|_2 : A X = B\}$$

  computed with the Moore–Penrose pseudo-inverse (`numpy.linalg.pinv`). The response sets
  `unique: false`, the UI labels it a *minimum-norm representative*, and the class text explains
  that self-stress states span the null space and that member stiffness / compatibility is
  needed for the true force distribution. The returned vector is still verified as **a**
  solution (`A X ≈ B`).

* **Unstable, consistent**: a particular solution of the consistent system is returned and
  verified, while the status and message state that the truss is a mechanism and cannot carry
  arbitrary loads.
* **Inconsistent / invalid**: `solution = null`, `verification = null`; no member forces or
  reactions are fabricated.

### 6.5 Verification of a structural solution

`verification` contains named checks, each with `name`, value, bound and `passed`:

| Check | Criterion |
| --- | --- |
| Residual `‖A X − b‖∞` | ≤ `max(1e-12, tol·(‖A‖∞‖X‖∞ + ‖b‖∞))` |
| NumPy reference residual | independent `numpy.linalg.lstsq` solution satisfies the same bound |
| Agreement with NumPy solution | `max|X_manual − X_numpy|` below tolerance (for the minimum-norm solution: agreement with `lstsq`/`pinv`) |
| Global equilibrium `ΣFx = 0`, `ΣFy = 0`, `ΣM(origin) = 0` | sum of all applied loads and all reactions (forces of the support on the structure) vanishes |
| Joint equilibrium (max residual over all nodes) | `‖A X − B‖∞` below the scaled bound |

`verified` is `true` only when **every** check passed. `POST /api/verify` with
`kind: "structure"` re-runs validation, re-solves and re-verifies independently of the stored
analysis result.

### 6.6 Validation rules (`validate_structure`)

Validation never raises for malformed input; it collects error and warning objects
`{severity, code, message, field, index}`. Errors make the structure **invalid**:

| Area | Error codes |
| --- | --- |
| Nodes | `TOO_FEW_NODES` (< 2), `TOO_MANY_NODES` (> 80), `INVALID_NODE`, `INVALID_NODE_ID`, `DUPLICATE_NODE_ID`, `INVALID_NODE_COORDINATES` |
| Members | `INVALID_MEMBER`, `INVALID_MEMBER_ID`, `DUPLICATE_MEMBER_ID`, `INVALID_MEMBER_NODES`, `MEMBER_SELF_LOOP`, `MEMBER_INVALID_NODE`, `MEMBER_ZERO_LENGTH`, `DUPLICATE_MEMBER`, `INVALID_MEMBER_EA` (≤ 0) |
| Supports | invalid node reference, duplicate support at a node, invalid type / axis, too many restraints at a node |
| Loads | invalid node reference, invalid magnitude / angle |
| Global | `DISCONNECTED_STRUCTURE` — every node must belong to one connected framework |

Warnings (not fatal): `COINCIDENT_NODES` (two nodes at the same coordinates), zero-magnitude
loads, and similar non-fatal situations. A member referencing a non-existent node produces only
`MEMBER_INVALID_NODE` for that member (no cascading duplicates).

### 6.7 Stiffness matrix and free-DOF reduction (`assemble_stiffness`)

For the eigenvalue laboratory only, the global stiffness matrix of the pin-jointed truss is

$$K = \sum_{k} \frac{EA_k}{L_k}
\begin{bmatrix} c^2 & cs & -c^2 & -cs \\ cs & s^2 & -cs & -s^2 \\ -c^2 & -cs & c^2 & cs \\ -cs & -s^2 & cs & s^2 \end{bmatrix}_k$$

scattered into the 4 global DOFs `(u_xa, u_ya, u_xb, u_yb)` of member `k`. Constrained DOFs
(pin: both; roller: its reaction direction) are removed, leaving the free-DOF matrix `K_ff`
(kN/m). `K_ff` is symmetric positive definite for a stable, suitably restrained truss and
singular with a zero eigenvalue for a mechanism — which is exactly what the eigenvalue
laboratory demonstrates (`source: "stiffness"`). The stiffness matrix is **never** used to
compute the static member forces.

---

## 7. Eigenvalues and eigenvectors (`eigenvalues.py`)

Sources: `"A"` (the given square matrix), `"gram"` (`AᵀA`, symmetric positive semi-definite),
`"stiffness"` (`K_ff` of the active structure; requires a valid structure with free DOFs), and
`"auto"` (square → `A`, rectangular → `gram`). Using `source: "A"` on a rectangular matrix is
rejected with 422 `MATRIX_NOT_SQUARE`.

* **Characteristic polynomial:** Faddeev–LeVerrier for `p(λ) = det(λI − A)`, cross-checked with
  `numpy.poly`. Coefficients are returned for reuse in the Polynomial and Reciprocal pages.
* **Eigenvalues:** `numpy.linalg.eig` for the numerical spectrum; conjugates are reported as
  `{re, im}` pairs. Each distinct eigenvalue is grouped with its **algebraic multiplicity**
  (root multiplicity of `p`) and **geometric multiplicity** (`dim ker(A − λI) = n − rank(A − λI)`).
  The characteristic polynomial coefficient helpers use exact/rational arithmetic where
  possible and round-off-cleaned tolerance checks.
* **Eigenvectors:** a basis of `ker(A − λI)` from RREF of the shifted matrix, normalised and
  returned as complex vectors.
* **Diagonalizability:** `A` is diagonalizable iff the algebraic and geometric multiplicities
  agree for every eigenvalue. For defective matrices the response says explicitly that no `P`
  with `P⁻¹AP = D` exists; no diagonalization is fabricated. Real symmetric matrices are flagged
  symmetric.
* **Power iteration:** starting from a deterministic vector, with Rayleigh quotient estimates
  and convergence description (for a dominant real eigenvalue).
* **Checks** (`verification.checks`): `AP = PD`, `P⁻¹AP = D`, eigenpair residuals
  `‖Avⱼ − λⱼvⱼ‖₂`, `Σλᵢ = tr(A)`, `Πλᵢ = det(A)`, characteristic polynomial `p(λᵢ) = 0`, and
  power-iteration agreement. `verified` requires all checks to pass.

---

## 8. Theory of equations — polynomials (`polynomial.py`)

Coefficients are given in descending powers `[aₙ, aₙ₋₁, …, a₁, a₀]`; leading zeros are trimmed
but counted; the polynomial must not be identically zero.

### 8.1 Analysis

* **Rational root test:** exact `fractions.Fraction` arithmetic on divisors of `a₀` over
  divisors of `aₙ` finds rational roots and their multiplicities; deflation reduces the
  polynomial to a factor of degree ≤ 2 for exact radical forms.
* **Roots:** exact rational roots, exact quadratic surds `(−b ± √Δ)/(2a)` for degree-2
  remainders (quadratic formula when factoring succeeds), and `numpy.roots` (companion-matrix
  eigenvalues) for everything else. Each root is classified (`rational`, `irrational`,
  `complex conjugate pair`, repeated, …) with its multiplicity.
* **Numeric verification:** every recovered root is substituted into the original polynomial;
  relative residuals must vanish to tolerance. Vieta's formulas `Σrᵢ`, `Σrᵢrⱼ`, …, `Πrᵢ` are
  computed from the roots and compared with the coefficients from `p(x) = aₙΠ(x − rᵢ)`.
* **Patterns:** the sorted real roots are tested for arithmetic, geometric and harmonic
  progression (only when all roots are real and distinct) — and a pattern is claimed only when
  it actually holds; the note explains a negative result.
* **Reciprocal recognition** is attached to every analysis (see §9.1) — usually `is_reciprocal:
  false`, stated plainly.

### 8.2 Forming a polynomial from roots

`Π(x − rᵢ)` is multiplied out (complex conjugate pairs first, so real coefficients are
preserved). Non-real roots that are not closed under conjugation are rejected with a structured
error. Each given root is re-substituted into the expanded polynomial for verification.

### 8.3 Transforming roots

For `p(x)` with roots `rᵢ` the engine builds `q(y)` whose roots are the images of `rᵢ`:

| Operation | Mapping | Relation |
| --- | --- | --- |
| `shift` by `h` | `r → r + h` | `q(y) = p(y − h)` |
| `scale` by `k` (`k ≠ 0`) | `r → k·r` | `q(y) = p(y / k)` |
| `negate` | `r → −r` | `q(y) = p(−y)` |
| `reciprocal` | `r → 1/r` (`a₀ ≠ 0`) | `q(y) = yⁿ p(1/y)` |

The output coefficients, the mapped roots and independently recomputed roots of `q` are
compared; the root-mapping residual is the verification value.

---

## 9. Reciprocal equations (`reciprocal_equations.py`)

### 9.1 Recognition (honest by construction)

A polynomial `aₙxⁿ + … + a₀` (`aₙ ≠ 0`) is first normalised by `aₙ`. With
`scale = max(1, max|a_k|)` it is

* **palindromic** (standard reciprocal) iff `|a_k − a_{n−k}| ≤ tol·scale` for every `k`;
* **anti-palindromic** (negative reciprocal) iff `|a_k + a_{n−k}| ≤ tol·scale` for every `k`;
* otherwise it is **not reciprocal**: `is_reciprocal: false`, `kind: null`, with the coefficient
  pair audit showing which pairs fail.

The reciprocal property is `r ↔ 1/r` for palindromic and `r ↔ −1/r` for anti-palindromic
equations (with the usual `x ≠ 0` requirement, hence `a₀ ≠ 0` is required for solving).
Non-reciprocal polynomials are **never** labelled reciprocal and the solver returns
`is_reciprocal: false`, `roots: []`, `verification: null`.

### 9.2 Solving a genuine reciprocal equation

* **Even degree `2m` (palindromic):** divide by `x^m` and substitute `u = x + 1/x`; the
  Chebyshev-like recurrence `S₀ = 2`, `S₁ = u`, `S_k = u S_{k−1} − S_{k−2}` gives
  `x^k + x^{−k} = S_k(u)`. The resulting degree-`m` polynomial `U(u)` is solved numerically
  (with rational-root detection where applicable), and each `u` is mapped back through
  `x² − u x + 1 = 0`, so reciprocal pairs automatically satisfy `r·r′ = 1`.
* **Odd degree (palindromic):** `x = −1` is a guaranteed root; divide by `x + 1` and apply the
  even-degree method. Repeated `−1` roots are reported.
* **Anti-palindromic:** `x = 1` is always a root; odd-degree equations are divided by `x − 1`,
  even-degree equations by `x² − 1`, then the even palindromic reduction applies.
* **Verification:** root count equals the degree; every root is substituted into the original
  polynomial; every reciprocal pair satisfies `r·r′ = 1` (anti-palindromic: `r·r′ = −1`).

### 9.3 Reciprocal closure of a characteristic polynomial

The engine does **not** claim that a truss stiffness matrix or a general characteristic
polynomial is reciprocal. Instead it offers the mathematically valid closure: for any `p` of
degree `n` with `p(0) ≠ 0`, define

$$q(x) = p(x)\cdot x^{n}\,p(1/x).$$

**Proposition.** `q` is palindromic of degree `2n`, and its roots are the roots of `p` together
with their reciprocals.

*Proof sketch.* Write `p(x) = Σ_{k=0}^{n} a_k x^k`; then `xⁿ p(1/x) = Σ_{k=0}^{n} a_k x^{n−k}`.
The coefficient of `x^j` in `q` is `c_j = Σ_{i} a_i a_{n+i−j}`, and the substitution `i → n+i−j`
is an involution pairing `c_j` with `c_{2n−j}`, so `c_j = c_{2n−j}`. Roots are immediate from
the product: `q(x) = 0` iff `p(x) = 0` or `p(1/x) = 0`. ∎

For the characteristic polynomial `p(λ) = λ² − 4λ + 3` of the 2×2 matrix `T = [[2,1],[1,2]]`
this gives `x² p(1/x) = 3x² − 4x + 1` and

$$q(x) = (x^2 - 4x + 3)(3x^2 - 4x + 1) = 3x^4 - 16x^3 + 26x^2 - 16x + 3,$$

a palindromic quartic whose roots are `{1, 3, 1, 1/3}` — verified both as roots of `q` and
against the set `{roots of p} ∪ {1/roots of p}`. The API accepts either explicit coefficients
`coeffs` (any `p` with `p(0) ≠ 0`) or a 2×2 `matrix` whose characteristic polynomial is used as
`p`. The closure is verified by checking that `q` is palindromic, solving `q` as a reciprocal
equation, and comparing the resulting root set with the independently computed roots of `p` and
their reciprocals.

This is also how a reciprocal equation naturally appears in the linear-algebra workflow: the
**Linear Transformations** and **Eigenvalue Analysis** pages pass the characteristic polynomial
of a 2×2 transformation matrix to the Reciprocal page as a closure payload.

---

## 10. Singular value decomposition (`svd.py`)

For `A ∈ ℝ^(m×n)` (real, finite, non-empty, rectangular allowed):

$$A = U \Sigma V^\top,\qquad U^\top U = I_m,\; V^\top V = I_n,\; \Sigma = \operatorname{diag}(\sigma_1 \ge \dots \ge \sigma_{\min(m,n)} \ge 0).$$

* **Computation:** `numpy.linalg.svd` (LAPACK) with a deterministic sign convention (largest
  entry of each `U` column positive, paired `V` column flipped to keep `UΣVᵀ` unchanged).
* **Independent manual check:** one-sided Jacobi SVD on `A` (or `Aᵀ` for wide matrices) is
  implemented from scratch and compared with LAPACK.
* **Numerical rank:** `r = #{i : σᵢ > max(m,n)·ε·σ₁}` (`ε` machine epsilon); `κ₂ = σ₁/σ_r`
  (`∞` when `σ_r = 0`, i.e. singular); `nullity = n − r`; left nullity `= m − r`.
* **Four subspaces:** orthonormal bases of `Col(A)`, `Null(A)`, `Row(A)` (from the right singular
  vectors) and `Null(Aᵀ)` (from left singular vectors), plus the link `λᵢ(AᵀA) = σᵢ²(A)`.
* **Pseudo-inverse:** `A⁺ = V Σ⁺ Uᵀ` with `σᵢ⁺ = 1/σᵢ` for non-zero singular values.
* **Low-rank approximation (Eckart–Young):** `A_k = Σ_{i≤k} σᵢ uᵢ vᵢᵀ` is the best rank-`k`
  approximation in the spectral and Frobenius norms, with the error equal to the discarded
  singular values; the optimal `k` for a relative error target is reported together with the
  compression ratio.
* **Verification checks (7):** reconstruction `‖A − UΣVᵀ‖_F`, orthogonality `‖UᵀU − I‖_F`,
  orthogonality `‖VVᵀ − I‖_F`, `rank + nullity = n`, `λ(AᵀA) = σ²(A)`, Moore–Penrose identities
  (`AA⁺A = A`, `A⁺AA⁺ = A⁺`, symmetry of `AA⁺` and `A⁺A`), and agreement of the manual Jacobi
  SVD with LAPACK. The SVD verification remains `verified: true` for rank-deficient and zero
  matrices — the decomposition is correct; the rank and `κ = ∞` are reported honestly alongside.

---

## 11. Verification tolerance summary

| Quantity | Rule |
| --- | --- |
| Residual of a linear solve | `‖Ax − b‖∞ ≤ max(1e-12, tol·(‖A‖∞‖x‖∞ + ‖b‖∞))` |
| Reference agreement | `max|x_manual − x_numpy|` within the scaled verification tolerance |
| Pivot / rank threshold | entries with magnitude `≤ tol` (scaled) are treated as zero; `tol` default `1e-9` |
| SVD rank | `σᵢ > max(m,n)·ε·σ_max` |
| Iterative convergence | `‖x⁽ᵏ⁾ − x⁽ᵏ⁻¹⁾‖∞ ≤ tol·max(1, ‖b‖∞)`, `tol` default `1e-10` |
| Equilibrium checks | same scaled residual bound for `ΣF`; the moment bound scales with the lever arms |
| Eigenpair residual | `‖Av − λv‖₂ ≤ verify_tol` (scaled) |
| Polynomial root residual | relative `|p(r)|` below the numeric tolerance |
| Reciprocal pairing | `|r·r′ − 1|` (or `+ 1` for anti-palindromic) below tolerance |
| Overall `verified` | `true` **iff** every named check has `passed: true` |

A check whose measured value is missing, or a result whose verification object is absent, is
never displayed as verified in the user interface.
