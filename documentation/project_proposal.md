# STRUCTURA — Project Proposal

**Structural Force and Stability Analysis System**
A linear-algebra workbench that solves 2D pin-jointed trusses by the method of joints and
verifies every numerical answer independently.

| | |
| --- | --- |
| **Course** | Linear Algebra Essentials — engineering application project |
| **Product name** | STRUCTURA |
| **Version** | 1.0.0 |
| **Status** | Implemented, tested and running (backend + frontend + documentation + sample data) |
| **Stack** | React 19 · Vite 6 · Tailwind CSS v4 · Plotly · Lucide — Python 3 · FastAPI · NumPy · SciPy (verification only) · Pydantic v2 |

---

## 1. Problem statement

A pin-jointed truss is in equilibrium when **every joint** satisfies ΣFx = 0 and ΣFy = 0.
Written for all joints at once this is a single linear system

$$A\,X = B,$$

where the unknowns are the axial force in every member (tension positive) and the reaction
components at the supports. The algebra is elementary, but the engineering interpretation is
not: the *same* matrix tells us whether the truss is stable, whether the solution is unique,
and whether the applied loads can be carried at all. Those answers come from rank, null space,
consistency and the singular value decomposition — and students who only ever see a final
number rarely connect the two.

At the same time, the linear-algebra syllabus covers much more than one system of equations:
vectors and direction spaces, Gaussian elimination, Gauss–Jordan, LU, iterative methods,
transformations, eigenvalues, the theory of equations, reciprocal equations and SVD. These
topics are usually taught as isolated procedures with textbook exercises that give no feedback
on whether a result is *right* or merely *plausible*.

STRUCTURA addresses both gaps with one integrated application:

1. a real structural-analysis workbench for 2D pin-jointed trusses built directly on the
   method of joints, with explicit stability and determinacy classification; and
2. ten interactive laboratories, one per syllabus module, that share the same mathematical
   engine, the same verification discipline and a single uniform API.
3. a **verification-first** presentation: a green "Verified" badge appears only when the
   backend has independently recomputed the result and every check passed. Failed, rejected,
   diverging or inconsistent computations are shown as such — never as success.

## 2. Objectives

| # | Objective | How it is met |
| --- | --- | --- |
| O1 | Assemble and solve the joint-equilibrium system of any valid 2D pin-jointed truss | `structural_solver.py`: method of joints, supports as reaction columns, `A X = B` with `B = −F_ext` |
| O2 | Classify trusses rigorously instead of by count alone | Rank-based test (`rank(A)` vs `2n` and `rank([A|b])`); status precedence `invalid > inconsistent > unstable > indeterminate > determinate` |
| O3 | Handle non-unique and unstable cases honestly | Minimum-norm representative `X = A⁺B` for indeterminate trusses flagged `unique: false`; mechanism count for unstable trusses; no solution for inconsistent systems |
| O4 | Implement the numerical linear-algebra procedures by hand | Gaussian elimination with partial pivoting, Gauss–Jordan RREF, Doolittle LU with partial pivoting, Jacobi and Gauss–Seidel iteration — each returning a full step trace / iteration history |
| O5 | Independently verify every answer | Residual bounds, NumPy/SciPy cross-checks, global and per-joint equilibrium, SVD rank, `AP = PD`, root substitution, Moore–Penrose identities, manual Jacobi SVD |
| O6 | Cover all ten syllabus modules in one coherent product | Twelve pages map to ten modules; see the table in §4 |
| O7 | Present results in a premium engineering interface | Dark mocha theme, self-hosted Space Grotesk / Inter / IBM Plex Mono, interactive SVG truss editor, Plotly charts, Lucide icons, responsive layout |
| O8 | Be testable and reproducible | 177 backend tests, 73 frontend tests, 37 sample validations, documented model, architecture, syllabus mapping and testing strategy |

## 3. Scope

### In scope

- **2D pin-jointed (ideal) trusses.** Straight, two-force axial members; frictionless pins;
  loads applied only at joints; small, static, linear-elastic behaviour; units kN and metres.
- **Supports:** pin (2 reactions) and roller (1 reaction, axis `y` vertical or `x` horizontal).
  Multiple supports and multiple loads per joint are allowed.
- **Stability classification:** determinate, indeterminate (degree and self-stress dimension),
  unstable (number of independent mechanisms), inconsistent load pattern, invalid input.
- **Structural stiffness matrix** `K_ff` of the free degrees of freedom, assembled only for the
  eigenvalue laboratory (it is not used to solve for member forces).
- **Teaching laboratories:** vector resolution and direction space; matrix laboratory
  (determinant, inverse, rank, RREF, four subspaces); five linear-system solvers and a
  comparison view; 2D transformations; eigenvalues and diagonalization; polynomial analysis,
  formation and transformation; reciprocal-equation recognition, solution and closure; SVD
  with pseudo-inverse and low-rank approximation.
- **Project persistence:** browser draft (localStorage, undo/redo) plus named saved projects
  through the API (JSON file store).

### Out of scope (explicitly not claimed)

- 3D trusses, space frames, beams or frames with bending moments.
- Large displacement, non-linear material behaviour, buckling, dynamics or load factors.
- True member force distribution in statically indeterminate trusses from equilibrium alone —
  the application returns a minimum-norm representative and says so.
- Design codes, unit systems other than kN/m, or professional certification use.

### Educational assumptions

- Tension is positive; a member in tension pulls its end joints toward each other.
- Reactions are the forces of the support **on** the structure, in global +x / +y.
- Angles are measured counter-clockwise from +x in degrees.
- The truss is an ideal pin-jointed structure; joints are frictionless and loads act at joints.

## 4. Syllabus coverage

| # | Syllabus module | Where it lives in STRUCTURA |
| --- | --- | --- |
| 1 | Scalars, Vectors & NumPy | **Loads & Forces** — polar ↔ rectangular resolution, addition, unit vectors, resultants; `vectors.py` |
| 2 | Vector Spaces, Basis & Dimension | **Loads & Forces** — span of load vectors, rank, basis, dimension; null space and four subspaces in **Matrix Laboratory** |
| 3 | Matrices, Determinants & Inverses | **Matrix Laboratory** — determinant, adjugate inverse, row-reduction inverse, rank–nullity; stiffness matrix in **Eigenvalue Analysis** |
| 4 | Linear Transformations & Rank–Nullity | **Linear Transformations** — rotation, reflection, scaling, shear, projection, frame change, custom 2×2 matrix; **Polynomial Analysis** transformation of equations |
| 5 | Systems of Linear Equations | **Equation Solver** and the structural engine — Gaussian, Gauss–Jordan, LU, Jacobi, Gauss–Seidel, comparison; method of joints; **Structure Designer / Results & Reports** |
| 6 | Eigenvalues & Eigenvectors | **Eigenvalue Analysis** — real/complex spectra, eigenspaces, multiplicity, diagonalization, `K_ff`, Gram matrix |
| 7 | Theory of Equations: Roots & Vieta | **Polynomial Analysis** — rational root test, exact surd forms, classification, Vieta, AP/GP/HP patterns, root residual checks |
| 8 | Formation & Transformation of Equations | **Polynomial Analysis** — build `Π(x − rᵢ)` from roots; shift, scale, negate and reciprocate roots |
| 9 | Reciprocal Equations | **Reciprocal Equations** — palindromic / anti-palindromic recognition, factoring ±1, `u = x + 1/x` substitution, and reciprocal closure |
| 10 | Singular Value Decomposition | **SVD Studio** and the rank test behind every classification — `A = UΣVᵀ`, rank, condition number, pseudo-inverse, low-rank approximation |

The **Syllabus Mapping** page renders this map live from `/api/overview`, lists the 14 required
verification cases with the tests that cover them, and falls back to a bundled copy when the
backend is offline.

## 5. System overview

### 5.1 Pages (12)

| Page | Route | Primary endpoints |
| --- | --- | --- |
| Dashboard | `/` | `GET /api/health`, `/api/overview`, `/api/templates`, `/api/structures` |
| Structure Designer | `/designer` | `POST /api/analyze`, `POST /api/structures` |
| Loads & Forces | `/loads` | `POST /api/forces` |
| Matrix Laboratory | `/matrix` | `POST /api/matrix/analyze` |
| Equation Solver | `/solver` | `POST /api/solve/{gaussian,gauss-jordan,lu,iterative,compare}`, `POST /api/verify` |
| Linear Transformations | `/transformations` | `GET /api/transform/presets`, `POST /api/transform` |
| Eigenvalue Analysis | `/eigen` | `POST /api/eigen`, `POST /api/verify` |
| Polynomial Analysis | `/polynomial` | `POST /api/polynomial/{analyze,form,transform}` |
| Reciprocal Equations | `/reciprocal` | `POST /api/reciprocal/{recognize,solve,closure}` |
| SVD Studio | `/svd` | `POST /api/svd`, `POST /api/verify` |
| Results & Reports | `/results` | `POST /api/verify`, `POST /api/structures/{id}/analyze` |
| Syllabus Mapping | `/syllabus` | `GET /api/overview`, `GET /api/health` |

### 5.2 Backend engine modules

`backend/app/mathematics/`: `vectors.py`, `matrices.py`, `gaussian.py`, `gauss_jordan.py`,
`lu_decomposition.py`, `iterative_methods.py`, `transformations.py`, `eigenvalues.py`,
`polynomial.py`, `reciprocal_equations.py`, `svd.py`, `structural_solver.py`,
`verification.py`, `exceptions.py`.

`backend/app/services/`: `lab.py` (orchestration for the interactive labs), `store.py`
(file-backed project store), `templates.py` (five teaching templates), `normalize.py`.

### 5.3 Core API

All routes are mounted under `/api`: `health`, `overview`, `templates`, `templates/{id}`,
`structures` CRUD + `structures/{id}/analyze`, `forces`, `validate`, `analyze`,
`solve/{gaussian,gauss-jordan,lu,iterative,compare}`, `matrix/analyze`, `transform/presets`,
`transform`, `eigen`, `svd`, `verify`, `polynomial/{analyze,form,transform}`,
`reciprocal/{recognize,solve,closure}`.

A single error envelope is used everywhere:

```json
HTTP 422
{ "detail": { "code": "SINGULAR_MATRIX", "message": "…", "details": { … } } }
```

## 6. Verification-first design

No solver declares success on its own. Each numerical path computes an independent check and
returns a `verification` object with named checks, measured values, bounds and a `verified`
flag. The general rule for a linear solve is

$$\|Ax-b\|_\infty \;\le\; \max\!\big(10^{-12},\; \mathrm{tol}\,\big(\|A\|_\infty\|x\|_\infty+\|b\|_\infty\big)\big),$$

in addition to a comparison with an independent NumPy reference and, for structures, global
equilibrium ΣFx = ΣFy = ΣM = 0 and the maximum joint equilibrium residual. Eigenpairs are
checked with `‖Av − λv‖₂`, Σλᵢ = tr(A), Πλᵢ = det(A) and `p(λᵢ) = 0`; SVD with
reconstruction, orthogonality, Moore–Penrose identities and a manual Jacobi SVD; polynomials
with root substitution, Vieta and pairing checks.

The user interface mirrors this: `VerificationBadge` only turns green when the backend says
`verified: true` (or status `"verified"`) and no listed check has `passed: false`. Unknown or
missing verification stays neutral, and failed checks use the warning colour. Convergence
failures, singular matrices and rejected inputs never display a solution.

## 7. Technology stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React 19, Vite 6, React Router 7 | Component model, fast dev server with `/api` proxy |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`, `@theme`) | Consistent design tokens for the dark mocha palette |
| Icons / charts / diagrams | Lucide React, Plotly (`plotly.js-dist-min`), hand-built interactive SVG | No static images; every figure is generated from live data |
| Fonts | Self-hosted Space Grotesk, Inter, IBM Plex Mono (`@fontsource`) | Offline-safe, consistent typography |
| Backend | Python 3, FastAPI, Pydantic v2 | Typed request/response models, automatic OpenAPI docs |
| Numerics | NumPy; SciPy used only as a verification reference | Hand-written algorithms, independent cross-checks |
| Persistence | Browser localStorage for the draft; JSON file store on the server | Zero external database setup for a teaching lab |
| Tests | pytest + httpx for backend; Vitest + Testing Library + jsdom for frontend | Fast, deterministic, real responses recorded as fixtures |

## 8. Deliverables

| Deliverable | Location |
| --- | --- |
| Backend application | `backend/app/` (14 engine modules, services, API, models) |
| Frontend application | `frontend/src/` (12 pages, reusable components, contexts, hooks, utils) |
| Backend test suite (177 tests) | `tests/backend/` |
| Frontend test suite (73 tests) | `tests/frontend/` + `frontend/src/test/setup.js` |
| Sample data and validator | `sample_data/` (27 payloads, `validate_samples.py` → 37 checks) |
| Documentation | `documentation/` (this proposal, mathematical model, architecture, syllabus mapping, testing) |
| Run instructions | `README.md` |

## 9. Evaluation criteria

1. **Correctness** — every solver agrees with hand calculations and an independent NumPy/SciPy
   reference within documented tolerances.
2. **Honesty** — unstable, inconsistent, indeterminate, singular, divergent and non-reciprocal
   cases are reported with their true status; no false "verified" claims.
3. **Coverage** — all ten modules and all 14 required verification cases are present and tested.
4. **Usability** — a first-time user can choose a template, load it, read the verdict and the
   verification panel without reading the docs.
5. **Maintainability** — engine modules are independent of the HTTP layer; the API error
   envelope is uniform; the test suites can be run with two commands.

## 10. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Floating-point rank misclassification | SVD-based rank checks with scale-aware tolerance; RREF residuals; classification tested on determinate, indeterminate, mechanism and inconsistent templates |
| A "verified" result presented for a non-unique solution | `verification.verified` checks only that the returned vector solves `A X = B`; `unique` and the status badge report non-uniqueness separately and the UI labels the indeterminate solution as a minimum-norm representative |
| False reciprocity claims | Recognition requires exact (tolerance-checked) symmetry `a_k = ±a_{n−k}` after normalisation; non-reciprocal polynomials return `is_reciprocal: false` and no roots |
| Silent iterative divergence | Spectral radius is reported and the iteration stops with `status: "diverged"`; no solution is exposed |
| Stale frontend state after a failed call | `useAsyncTask` clears the previous result when a request fails; error banners replace the result region |
| Backend offline | Syllabus page and transformation presets keep bundled fallbacks; the top bar shows live health status |
| Large JavaScript bundle (Plotly) | Accepted for this offline teaching tool; documented in the architecture notes as a future code-splitting opportunity |

## 11. Phases and current status

| Phase | Content | Status |
| --- | --- | --- |
| 1 | Mathematical engine: vectors, matrices, direct and iterative solvers | Done — backend tests green |
| 2 | Structural solver: validation, method of joints, classification, stiffness, verification | Done — templates and sample cases verified |
| 3 | Transformations, eigenvalues, SVD, polynomials, reciprocal equations | Done |
| 4 | FastAPI routes, Pydantic schemas, error envelope, store, templates | Done — 177 backend tests pass |
| 5 | Frontend shell, theme, state management, API service, layout | Done |
| 6 | Twelve pages and interactive components | Done — all pages wired to real endpoints |
| 7 | Frontend tests and build | Done — 73 tests pass, production build succeeds |
| 8 | Sample data, documentation, run scripts, final end-to-end smoke test | Done — 37/37 sample validations pass |

## 12. Summary

STRUCTURA turns the method of joints into a complete linear-algebra workbench. The same rank,
consistency and singular-value ideas that decide whether a truss is stable also drive the
matrix, solver, transformation, eigenvalue, polynomial, reciprocal and SVD laboratories — and
every number on screen carries an independent verification behind it.
