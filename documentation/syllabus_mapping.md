# STRUCTURA — Linear Algebra Syllabus Mapping

Every one of the ten modules exposed by STRUCTURA is mapped below to the code that
implements it, the HTTP endpoint that serves it, the page where it is used, and the
tests and sample payloads that exercise it. The mapping mirrors the live `MODULES`
registry in `backend/app/api/routes.py` (served by `GET /api/overview` and rendered on
the `/syllabus` page, with a static copy in `frontend/src/pages/SyllabusMappingPage.jsx`
used only when the API is unreachable).

No module is listed as implemented unless the named files exist in this repository.

---

## 1. Module map

| # | Syllabus module | What STRUCTURA does | Backend implementation | API endpoints | Frontend page(s) | Tests / samples |
|---|---|---|---|---|---|---|
| 1 | Scalars, Vectors & NumPy | Resolve polar forces into `Fx, Fy`, add/subtract vectors, resultant magnitude & direction, unit vectors; resolve and equilibrium-check the loads of a truss | `backend/app/mathematics/vectors.py`, `structural_solver.py` | `POST /api/forces`, `POST /api/analyze` | Loads & Forces, Structure Designer | `tests/backend/test_vectors_forces.py`, `test_structural_solver.py`; `sample_data/09_forces_vector_lab.json` |
| 2 | Vector Spaces, Basis & Dimension | Span, linear independence and dimension of force directions; null space, column space, row space and left null space of a matrix from its RREF | `vectors.py`, `matrices.py`, `svd.py` | `POST /api/forces`, `POST /api/matrix/analyze` | Loads & Forces, Matrix Laboratory | `test_vectors_forces.py`, `test_svd_matrix.py`; `sample_data/09`, `14`–`16` |
| 3 | Matrices, Determinants & Inverses | RREF, determinant by row operations and cofactor expansion, inverse by adjoint and row reduction, rank/nullity and the four subspaces | `matrices.py` | `POST /api/matrix/analyze` | Matrix Laboratory | `tests/backend/test_svd_matrix.py`; `sample_data/14_matrix_invertible_2x2.json`, `15_matrix_singular_2x2.json`, `16_matrix_rank_deficient_3x3.json` |
| 4 | Linear Transformations & Rank–Nullity | Apply 2×2 presets (rotation, reflections, scaling, shears, projection, frame rotation) or a custom matrix to a force `F′ = T·F`; verify linearity, rank and nullity | `transformations.py`, `lab.py` | `GET /api/transform/presets`, `POST /api/transform` | Linear Transformations, Matrix Laboratory | `tests/backend/test_transformations_eigen.py`; `sample_data/17_transform_rotation.json`, `18_transform_custom_shear.json` |
| 5 | Systems of Linear Equations | Gaussian elimination with partial pivoting, Gauss–Jordan, LU (Doolittle `PA = LU`), Jacobi and Gauss–Seidel iterative solvers, and a side-by-side `compare` | `gaussian.py`, `gauss_jordan.py`, `lu_decomposition.py`, `iterative_methods.py`, `verification.py` | `POST /api/solve/gaussian`, `/solve/gauss-jordan`, `/solve/lu`, `/solve/iterative`, `/solve/compare` | Equation Solver, Results & Reports | `tests/backend/test_linear_solvers.py`; `sample_data/10`–`13`; `scripts/run_e2e.py` |
| 6 | Eigenvalues & Eigenvectors | Characteristic polynomial, eigenvalues/eigenvectors, eigenspaces with algebraic/geometric multiplicities, diagonalisation, power-iteration cross-check; stiffness-spectrum interpretation on the current truss | `eigenvalues.py`, `structural_solver.py` (stiffness), `lab.py` | `POST /api/eigen` | Eigenvalue Analysis | `tests/backend/test_transformations_eigen.py`; `sample_data/19_eigen_symmetric_3x3.json` |
| 7 | Theory of Equations: Roots & Vieta | Numerical roots, rational root test, surds, Vieta checks, roots in AP / GP / HP | `polynomial.py` | `POST /api/polynomial/analyze` | Polynomial Analysis | `tests/backend/test_polynomial_reciprocal.py`; `sample_data/22_polynomial_cubic.json`, `25_polynomial_non_reciprocal.json` |
| 8 | Formation & Transformation of Equations | Build a polynomial from given roots; shift, scale, negate or reciprocate roots | `polynomial.py` | `POST /api/polynomial/form`, `/polynomial/transform` | Polynomial Analysis | `test_polynomial_reciprocal.py`; `sample_data/23_polynomial_form_from_roots.json`, `24_polynomial_transform.json` |
| 9 | Reciprocal Equations | Recognise palindromic / anti-palindromic equations, factor and solve via `u = x + 1/x`, and form the reciprocal closure of a characteristic polynomial | `reciprocal_equations.py`, `lab.py` | `POST /api/reciprocal/recognize`, `/reciprocal/solve`, `/reciprocal/closure` | Reciprocal Equations | `test_polynomial_reciprocal.py`; `sample_data/25`–`27` |
| 10 | Singular Value Decomposition | `A = UΣVᵀ`, singular values, rank, pseudo-inverse, four subspaces, low-rank approximation, plus an independent manual Jacobi SVD cross-check | `svd.py`, `lab.py` | `POST /api/svd` | SVD Studio | `tests/backend/test_svd_matrix.py`; `sample_data/20_svd_tall_3x2.json`, `21_svd_rank1.json` |

The 2D truss application layer (`structural_solver.py` + `POST /api/analyze`) is the
engineering context that ties Modules 1, 2, 5 and 6 together: joint equilibrium
`A X = b`, rank-based stability classification and equilibrium verification.

---

## 2. Structural analysis cases (truss application)

| Case | Behaviour | Where it is verified |
|---|---|---|
| Statically determinate & stable (`m + r = 2n`, `rank(A) = 2n`) | Unique member forces and reactions | `triangle`, `warren-bridge`, `pratt-truss` templates; `sample_data/01`–`03`; `test_structural_solver.py` |
| Indeterminate but stable (valid structure, extra members) | Solvable equilibrium system with a **minimum-norm representative** solution; flagged `unique: false`; verified residual only | `braced-square` template; `sample_data/04_braced_square_indeterminate.json` |
| Mechanism / unstable | Classified unstable (`status: "unstable"`), no forces claimed | `four-bar-mechanism` template; `sample_data/05_four_bar_mechanism.json` |
| Mechanism with sway load (inconsistent) | Classified inconsistent, `solution: null`, `verified: false` | `sample_data/06_mechanism_sway_load_inconsistent.json` |
| Invalid definition (bad member reference, duplicate ids, disconnected node, etc.) | Validation errors returned as `VALIDATION_ERROR` / `INVALID_STRUCTURE` rather than numbers | `sample_data/07`, `08`; `validate_structure` tests |
| Re-verification on demand | `POST /api/verify` recomputes joint equilibrium residual and global `ΣFx = ΣFy = ΣM = 0` from the submitted structure/solution | `tests/backend`, `ResultsReportsPage` |

---

## 3. Representative linear-system cases

| Case | Expected truthful behaviour | Sample |
|---|---|---|
| Unique solution, diagonally suitable | All direct solvers + Jacobi + Gauss–Seidel converge and verify; `compare` reports all verified | `10_linear_system_3x3.json` (x = [1, 2, 1]) |
| Iterative methods diverge | Direct solvers solve correctly; iterative rows return `solution: null`, `verified: false`; overall `compare.verified: false` | `11_linear_system_divergent_iteration.json` |
| Inconsistent `Ax = b` | Gaussian / Gauss–Jordan report `inconsistent` with no solution; LU rejects with `422 SINGULAR_MATRIX` | `12_linear_system_inconsistent.json` |
| Singular but consistent | `underdetermined`, `unique: false`, particular solution reported with residual check only; LU rejects with `422 SINGULAR_MATRIX` | `13_linear_system_singular.json` |
| Singular LU comparison | `POST /api/solve/compare` returns HTTP 200 with the LU row marked `status: "error"`, `code: "SINGULAR_MATRIX"`, overall `verified: false` — no 500 | checked manually and by solver tests |

---

## 4. Verification methods per module

| Module | Independent check computed and returned |
|---|---|
| 1–2 Vectors | Component recomputation from magnitude/angle, vector sum, direction-space rank |
| 3 Matrices | `A·A⁻¹ = I`, determinant cross-check (row operations, cofactor expansion, NumPy), rank–nullity theorem, null-space residual `A·n ≈ 0` |
| 4 Transformations | Direct `T·F` recomputation, linearity `T(cu+dv) = cT(u)+dT(v)`, rank/nullity from SVD |
| 5 Linear systems | Residual `‖Ax − b‖∞` against a scale-aware bound, agreement with an independent NumPy solve, LU factorisation check `‖PA − LU‖∞`; iterative methods report spectral radius and convergence status |
| 6 Eigenvalues | Every eigenpair `‖Av − λv‖₂`, `trace = Σλ`, `det = Πλ`, `P·D·P⁻¹` re-substitution, power-iteration cross-check |
| 7–8 Polynomials | Root substitution residual `|p(r)|`, Vieta identities, coefficient transformation checks |
| 9 Reciprocal equations | Recognition requires exact (tolerance-checked) `a_k = ±a_{n−k}`; non-reciprocal input returns `is_reciprocal: false` with no roots; solved roots are paired `r, 1/r` and residual-checked |
| 10 SVD | Reconstruction `‖A − UΣVᵀ‖`, orthogonality of `U` and `V`, Moore–Penrose identities, manual Jacobi SVD agreement |

All checks feed a single `verification` object per response (`checks[]`, `verified`);
the frontend only shows a positive badge when the backend sets `verified: true`.

---

## 5. Frontend navigation map

Defined in `frontend/src/config/navigation.js` and `frontend/src/App.jsx`:

| Sidebar group | Route | Page |
|---|---|---|
| Overview | `/` | Dashboard |
| Structural analysis | `/designer` | Structure Designer |
| | `/loads` | Loads & Forces |
| | `/results` | Results & Reports |
| Linear algebra core | `/matrix` | Matrix Laboratory |
| | `/solver` | Equation Solver |
| | `/transformations` | Linear Transformations |
| | `/eigen` | Eigenvalue Analysis |
| Theory of equations | `/polynomial` | Polynomial Analysis |
| | `/reciprocal` | Reciprocal Equations |
| Decomposition | `/svd` | SVD Studio |
| Reference | `/syllabus` | Syllabus Mapping |

---

## 6. Scope notes

- `README.md` ("Honest scope note") names the required syllabus scope as vectors,
  matrices, linear equations (Gaussian elimination, LU decomposition), linear
  transformations and eigenvalues/eigenvectors. Modules 7–10 (polynomial theory,
  equation formation/transformation, reciprocal equations, SVD) and the truss
  application layer are implemented extra modules in this codebase; they are tested
  and exposed like the rest, but are not presented as part of the minimum required
  scope.
- Numerical methods and their tolerances are documented in
  `documentation/mathematical_model.md`; the code remains the source of truth.
- Model assumptions/limitations (small displacements, joint loads only, ideal supports,
  no bending/shear/buckling/yielding, minimum-norm representative for indeterminate
  trusses) are listed in `documentation/architecture.md` §7 and repeated by
  `GET /api/overview`.
