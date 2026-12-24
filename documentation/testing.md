# STRUCTURA — Testing and Verification

This document records how STRUCTURA is tested, the exact commands, and the results
observed in this repository. Nothing in the "Results" sections is a projection: each
number was produced by running the command shown.

---

## 1. Test layers

| Layer | Tooling | Location | Command |
|---|---|---|---|
| Backend unit + API tests | pytest, FastAPI `TestClient` (httpx) | `tests/backend/` | `python -m pytest tests/backend -q` |
| Frontend component/unit tests | Vitest, Testing Library, jsdom | `tests/frontend/`, config in `frontend/vite.config.js` | `cd frontend && npm test` (or `npx vitest run`) |
| Sample payload validation | `sample_data/validate_samples.py` using `TestClient` | `sample_data/` | `python -W ignore sample_data/validate_samples.py` |
| Live end-to-end check | `scripts/run_e2e.py` launches uvicorn on a spare port and POSTs real requests | `scripts/` | `python scripts/run_e2e.py` |
| Production build | Vite | `frontend/` | `cd frontend && npm run build` |

Test fixtures for the frontend are recorded from real backend responses
(`tests/frontend/fixtures/apiFixtures.json`); API modules are mocked in component tests
only. No test hardcodes fake API responses in the application source.

---

## 2. Backend test suite — 7 files, 178 tests

| File | Tests | Focus |
|---|---|---|
| `tests/backend/test_api.py` | 20 | Health/root/OpenAPI/overview, CORS headers, templates and their documented classifications, structure CRUD round-trip and generated ids, path-hostile ids / corrupt store recovery, validation-error envelope, verify endpoint (solution, eigenpair, SVD, structures), invalid structures never claim success, unknown route/wrong method |
| `tests/backend/test_vectors_forces.py` | 11 | Force component resolution, vector arithmetic, direction-space rank, invalid inputs |
| `tests/backend/test_linear_solvers.py` | 27 | Gaussian, Gauss–Jordan, LU, Jacobi, Gauss–Seidel, compare; unique/inconsistent/underdetermined/singular/divergent cases; residual and NumPy cross-checks; regression that iterative compare errors return HTTP 200 error rows (`ZERO_DIAGONAL`) instead of 500 |
| `tests/backend/test_structural_solver.py` | 19 | Validation rules, determinate/indeterminate/mechanism/inconsistent classification, reactions, global equilibrium, stiffness/eigen cross-checks, verify endpoint |
| `tests/backend/test_svd_matrix.py` | 16 | RREF, determinant, inverse, subspaces, rank–nullity; SVD reconstruction, orthogonality, pseudo-inverse, Jacobi cross-check, low-rank |
| `tests/backend/test_transformations_eigen.py` | 22 | Transformation presets/custom, linearity, rank/nullity; eigenvalues, eigenvectors, multiplicities, diagonalisation, residuals |
| `tests/backend/test_polynomial_reciprocal.py` | 32 | Roots, rational root test, Vieta, AP/GP/HP, forming/transforming equations; reciprocal recognition honesty, solving, closure |

Test setup (`tests/backend/conftest.py`) injects a temporary `StructureStore` per test
so the real `backend/data/structures.json` is never touched.

**Recorded result (Phase 2, final):**
`178 passed, 1 warning in 7.67s`, exit code 0 (`python -m pytest tests/backend -q`).

---

## 3. Frontend test suite — 7 files, 77 tests

| File | Tests | Focus |
|---|---|---|
| `tests/frontend/apiErrors.test.js` | 8 | `resolveApiBaseUrl` normalisation (bare origin, `/api` suffix, default) and error normalisation (envelope, HTTP fallback, validation array, timeout, offline) |
| `tests/frontend/format.test.js` | 7 | Number / complex / matrix formatting utilities |
| `tests/frontend/structureReducer.test.js` | 9 | Reducer actions: add/update/move/delete node, member, support, load; clear; undo/redo history |
| `tests/frontend/verification.test.jsx` | 11 | Badge/panel honesty: green only when `verified: true`, failed checks warning, unknown neutral |
| `tests/frontend/mathPages.test.jsx` | 19 | Loads & Forces, Matrix Laboratory, Equation Solver, Transformations, Eigen, Polynomial, Reciprocal, SVD pages against mocked API responses |
| `tests/frontend/structurePages.test.jsx` | 14 | Dashboard independent section loading, Structure Designer, Loads & Forces (including edited inputs submitted on Resolve & verify), Results & Reports, Syllabus Mapping, analysis error display |
| `tests/frontend/matrixSolver.test.jsx` | 9 | MatrixEditor / solver step views and interactions |

**Recorded result (Phase 2, final):**
`Test Files 7 passed (7)`, `Tests 77 passed (77)`, exit code 0 (`npx vitest run`,
duration 13.02 s).

Dashboard test coverage includes the Phase 2 independent-loading behaviour: overview,
templates and saved structures each fail/render separately; a failing overview still
renders templates and saved projects with a retryable `ErrorBanner`. The Phase 2
Loads & Forces regression test edits force/vector inputs and asserts that the second
`/api/forces` request carries the edited values (the first request uses defaults).
Vitest still prints a harmless React duplicate-key warning in this file because the
template-detail mock returns the same fixture id for every template id; the API's
template ids are unique.

---

## 4. Sample payload validation — 37/37

`sample_data/` holds 27 JSON payloads covering determinate, indeterminate, unstable,
inconsistent and invalid structures, vector lab, direct/iterative solvers, matrices,
transformations, eigen, SVD, polynomials and reciprocal equations.
`sample_data/validate_samples.py` posts each to the real FastAPI app via `TestClient`
and compares the response with the documented expected outcome (including explicit
non-success expectations: singular LU must be rejected, inconsistent systems must have
no solution, divergent iteration must return `verified: false`, non-reciprocal
polynomials must return `is_reciprocal: false`).

**Recorded result (Phase 2):** `37/37 sample validations passed.`, exit code 0.

---

## 5. End-to-end syllabus verification — used as a mathematical check

`scripts/run_e2e.py` starts its own backend on a spare localhost port, waits for
`/api/health`, then runs **8 checks** and accepts each only when substituting the
returned values back into the original problem gives a residual below tolerance:

| Check | What is re-checked |
|---|---|
| Vectors & forces | Resultant magnitude/components and span rank |
| Matrices | Rank, determinant, `‖A·A⁻¹ − I‖` |
| Gaussian elimination (manual) | `‖Ax − b‖∞` and recorded step count |
| Gaussian inconsistent detection | Status `inconsistent`, no solution |
| LU decomposition (manual) | `‖PA − LU‖∞` and `‖Ax − b‖∞` |
| LU singular rejection | HTTP 422 `SINGULAR_MATRIX` |
| Linear transformation | Rotated vector components and linearity check |
| Eigenvalues & eigenvectors | Multiplicities, diagonalisability, worst `‖Av − λv‖₂` |

**Recorded result (Phase 2):**

```
resultant = (10.0, 10.0), |R| = 14.1421, span rank = 2
rank 2, det -2, A·A⁻¹ residual 0.00e+00
x = [2.0, 3.0, -1.0], ‖Ax−b‖∞ = 0.00e+00, steps = 9
x = [1.0, 2.0], ‖PA−LU‖∞ = 2.00e-10, ‖Ax−b‖∞ = 0.00e+00, swaps = 1
rotation 30° of (10, 0) → (8.6603, 5.0000), linearity checked
2 distinct eigenvalues (λ=2 mult 2, λ=4 mult 1), diagonalizable = True, worst ‖Av−λv‖₂ = 3.14e-16
All 8 E2E checks passed against the live backend.
```

---

## 6. How mathematical correctness is enforced

The full derivation and tolerances are in `documentation/mathematical_model.md`. In
short:

- **Linear systems** — residual bound
  `‖Ax − b‖∞ ≤ max(1e-12, tol·(‖A‖∞‖x‖∞ + ‖b‖∞))`; independent NumPy solve/lstsq
  reference; LU additionally checks `‖PA − LU‖∞`.
- **Structures** — per-joint `A·X = b` residual, global `ΣFx = ΣFy = ΣM = 0`,
  re-verifiable through `POST /api/verify`; rank classification via SVD tolerance.
- **Matrices** — inverse identity, determinant cross-checks, rank–nullity, subspace
  residuals.
- **Transformations** — direct recomputation and linearity test.
- **Eigenvalues** — eigenpair residual, trace/determinant identities, diagonalisation
  re-substitution, power-iteration cross-check.
- **SVD** — reconstruction, orthogonality, Moore–Penrose identities, manual Jacobi SVD.
- **Polynomials / reciprocal equations** — root substitution, Vieta identities,
  reciprocal pairing; recognition is refusal-first (non-reciprocal input gets no roots).

Failure modes are asserted as failures, not success: singular LU → HTTP 422
`SINGULAR_MATRIX`; inconsistent system → `status: "inconsistent"`, `solution: null`;
divergent iteration → `solution: null`, `verified: false`; unstable mechanism →
`status: "unstable"` with no forces claimed; non-reciprocal polynomial →
`is_reciprocal: false`.

---

## 7. Error handling and input validation coverage

Backend tests and sample payloads cover: malformed JSON bodies / wrong types
(`VALIDATION_ERROR`), out-of-range tolerances, non-square or empty matrices, singular
matrices, inconsistent and underdetermined systems, non-convergent iteration, invalid
truss definitions (bad member endpoint, duplicate ids, missing/out-of-range load or
support references, disconnected joints), unknown structure ids (`404
STRUCTURE_NOT_FOUND`), duplicate structure ids (`409 STRUCTURE_EXISTS`), and both
success (200/201) and error (404/409/422) envelopes.

Manual API checks performed in Phase 2 are recorded in the Phase 2 Audit Report
(endpoint status table): a 26-check script against the running local backend returned
`26/26 API checks passed`, including the regression where `POST /api/solve/compare`
with a zero-diagonal matrix previously returned HTTP 500 and now returns HTTP 200 with
LU solution `[2, 1]` and `ZERO_DIAGONAL` rows for Jacobi and Gauss–Seidel.

---

## 8. Frontend / UI verification

### 8.1 Automated

The 77 Vitest tests cover pages, reducer logic, verification honesty, error
normalisation and API base URL resolution (see §3). The production build is run with
`cd frontend && npm run build`.

**Recorded result (Phase 2, final):** `vite build` transformed 1706 modules and
`✓ built in 26.56s`, exit code 0. The main bundle is `dist/assets/index-TZIUBH26.js`
at 5,429.08 kB (gzip 1,628.55 kB) and CSS is 80.63 kB (gzip 12.41 kB). Vite emitted only
the expected chunk-size warning (>500 kB) for the Plotly-heavy bundle. The generated
build output is not committed; the tracked `frontend/dist` snapshot was restored after
verifying the build.

### 8.2 Browser / responsive / theme checks

Performed in Phase 2 with the in-app browser against local servers: backend
`http://127.0.0.1:8000` (using a temporary `STRUCTURA_DATA_FILE`, not production data)
and Vite dev server `http://127.0.0.1:5173`. No browser-automation package was
installed; in-page DOM events were used only where the browser tool has no coordinate
click (SVG canvas nodes, some pointer-driven controls), and `window.confirm` was
temporarily stubbed only for delete/new confirmation dialogs.

**Interactive checks** (all completed without unexpected console errors; expected
HTTP 422 responses from deliberate invalid-input tests excepted):

| Area | Observed result |
|---|---|
| Navigation | Drawer links (`Dashboard`, `Structure designer`, `Loads & Forces`, `Matrix Laboratory`, `Equation Solver`, `Linear Transformations`, `Eigenvalue Analysis`, `Polynomial Analysis`, `Reciprocal Equations`, `SVD Studio`, `Results & Reports`, `Syllabus Mapping`) opened the expected route and `h1`. |
| Dashboard | All three sections loaded independently; 5 templates loaded. Two saved projects appeared, opened into `/designer` as the loaded draft, and were deleted through the UI (`DELETE /api/structures` count reached 0, empty state `No saved projects yet`). Template `Load` actions loaded the template and re-solved (`Braced square (indeterminate)` showed indeterminate degree 1, stable; `Blank canvas` produced an empty unsaved draft). |
| Structure Designer | Default triangle analysed as statically determinate and verified. Add node → 4 nodes / `DISCONNECTED_STRUCTURE`; add member N4–N1 → mechanism `rank(A)=7<8`; undo/redo restored node/member counts. Delete node/load, support changes (Free inconsistent, Pin determinate, Roller axis controls), member selection, zoom in/out, fit, snap all responded. Save created id `d8d6b713dcd5`; rename + Update kept the id; Save as new created `78e4cbb9c8e3`; JSON export/import round-trip restored the 3-node/3-member/2-support/1-load triangle; New produced an empty `TOO_FEW_NODES` draft. |
| Matrix Laboratory | Singular `2×2` preset loaded `[1,2;2,4]`, determinant 0, rank 1, RREF `[1 2; 0 0]` verified. Dimension `+`/`−` controls ran; `Analyse A` produced a verified 2×2 rank/determinant result. |
| Equation Solver | Classic 3×3 compare-all returned `Not verified` (Jacobi/Gauss–Seidel do not converge on that non-diagonally-dominant system; 5 method rows shown). Diagonally dominant 4×4 converged for Jacobi and Gauss–Seidel and compare-all returned `Verified` with all five methods agreeing. LU on singular preset showed the `SINGULAR_MATRIX` error banner; inconsistent 2×2 was reported inconsistent; “Use truss equilibrium system” populated a 6×6 system. |
| Loads & Forces | Resolved default loads (`P₁=10 kN` at −90°, `P₂=6 kN` at 0°) to `R=11.6619 kN` at `300.964°`. “Import active structure loads” loaded 1 force/vector. Adding a force row, then editing forces to `F₁=8 kN @ 0°` and `F₂=6 kN @ 90°` and clicking `Resolve & verify` returned `R=10 kN` at `36.87°` (`Rx=8, Ry=6`), proving the stale-default bug fix works in the browser. |
| Transformations | Rotating `(10,0)` by 30° gave `T(v)=(8.660,5.000)`, verified; selecting force `(6,8)` and preset `Reflection in x-axis` gave `(6.000,−8.000)`; switching to `Rotation`, editing θ to 90° and applying gave `(6,8) → (−8.000,6.000)`, verified. |
| Eigenvalue Analysis | `Defective` 2×2 preset (`[[1,2],[0,1]]`) reported `non-symmetric not diagonalizable (defective)` with 1 distinct eigenvalue; `Truss stiffness K_ff` source analysed `K_ff` and reported a verified spectrum with 6 checks. |
| Polynomial Analysis | Quartic preset `x⁴−5x²+4` returned roots ±1, ±2 and Vieta checks verified. `Form from roots` preset `1, 2, 3` built the polynomial from those roots and verified. `Transform roots` with shift `h=2` produced `q(y)` coefficients `[1,−8,19,−12,0]` and root mapping max error `4.00×10⁻¹⁵`, verified. |
| Reciprocal Equations | Default palindromic quartic solved and verified. Negative-control preset `x³−3x+1` returned `is_reciprocal=false` with no solution/success claim. `Closure from 2×2 matrix` with `[[2,1],[1,2]]` built the palindromic closure and reported 3/3 checks verified. |
| SVD Studio | `Rank 1` preset gave reconstruction error `2.08×10⁻¹⁵` and orthogonality errors at machine precision, verified; `Zero matrix` gave rank 0; restoring `Tall 3×2` rendered the Plotly spectrum without error. |
| Results & Reports | Verified determinate structure showed 7/7 independent checks (`Residual ‖·‖∞ 4.81×10⁻¹¹`), 3 reactions and 3 member forces. `Re-verify` returned success toast; `Export JSON` and `Markdown report` returned export toasts. |
| Syllabus Mapping | Showed 10 modules, 14 required cases, 17 endpoints; `Verification cases` and `Solution structure` tabs switched; `Refresh live overview` completed with no alert. |

**Responsive checks:** all 12 application routes (`/`, `/designer`, `/loads`, `/matrix`,
`/solver`, `/transformations`, `/eigen`, `/polynomial`, `/reciprocal`, `/svd`,
`/results`, `/syllabus`) were rendered in same-origin iframes at 1440 px desktop and
390 px mobile widths. Every route reported `scrollWidth == clientWidth` at both widths
(zero horizontal overflow; including `/results` where the chart/canvas layout is
widest). No page-level horizontal scrolling was observed.

**Theme checks (computed styles resolved in the browser):**

| Token / element | Observed |
|---|---|
| `--color-bg` | `#211a18` (Mocha Brown); computed body background `rgb(33, 26, 24)` |
| `--color-surface` | `#302522`; cards use a translucent variant of this surface |
| `--color-silver` | `#c7c9ce` (Platinum Silver) |
| `--color-accent` | `#dcd3eb` (Pale Lavender); `.btn-primary` background `rgb(220, 211, 235)`, text `rgb(42, 33, 30)` |
| Typography | `--font-display` Space Grotesk (headings), `--font-sans` Inter (body/buttons), `--font-mono` IBM Plex Mono |

**Bugs found and fixed during Phase 2 browser testing:**

1. **Loads & Forces stale defaults** — `LoadsForcesPage.jsx` built the request payload
   inside `useCallback(..., [])` while the `Resolve & verify` button called `runLab()`
   with no arguments, so edited force/vector inputs were ignored. Fixed by depending on
   `[forces, vectors, lab.run]`; covered by a new Vitest regression test and re-checked
   in the browser (see table row).
2. **Plotly resize console error on route change** — `PlotlyChart.jsx`'s
   `ResizeObserver` called `Plotly.Plots.resize(node)` after the chart div was hidden
   or unmounted, producing `Resize must be passed a displayed plot div element.` Fixed
   by skipping disconnected/hidden nodes and swallowing rejected resize promises.
   Navigating from chart pages to other routes afterwards produced no new console
   errors.
3. **Responsive overflow** — Dashboard, Transformations, Polynomial and SVD pages
   overflowed at 390 px until responsive grids were given an explicit `grid-cols-1` base
   track, `.chip` was allowed to wrap, and `StatCard` values could break; re-test
   confirmed `scrollWidth == clientWidth` on all 12 routes.

---

## 9. Known testing gaps

- No automated visual-regression or E2E browser suite is committed to the repository
  (browser checks were ad hoc; installing Playwright was not done because no package
  installation was requested).
- The live Render deployment was not modified or deployed. When re-checked at the end
  of Phase 2, `GET /` returned HTTP 200 but `GET /api/health`, `GET /api/templates` and
  `GET /api/overview` still returned HTTP 500; local API checks all pass, so the live
  service needs redeployment from the fixed repository.
- The Phase 2 browser checks are ad hoc (in-app browser, same-origin iframe resizing)
  rather than a committed Playwright/Cypress suite; no browser-test package was
  installed.
- Numerical verification is tolerance-based (floating point); symbolic equivalence is
  not attempted.
- Load/performance/stress testing of the JSON store is not covered.
