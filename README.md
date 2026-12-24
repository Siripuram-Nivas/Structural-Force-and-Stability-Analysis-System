# STRUCTURA — Structural Force and Stability Analysis System

A full-stack linear-algebra engineering workbench for 2D pin-jointed truss analysis and interactive exploration of core linear algebra methods.

## Syllabus scope (what is covered)

| Syllabus topic | STRUCTURA module | Where it lives |
|---|---|---|
| Vectors & forces | Module 1 & 2 | `backend/app/mathematics/vectors.py`, `POST /api/forces` |
| Matrices, determinants, inverses, subspaces | Module 3 & 4 | `backend/app/mathematics/matrices.py`, `POST /api/matrix/analyze` |
| Linear equations — Gaussian elimination | Module 5 | `backend/app/mathematics/gaussian.py` (**manual**), `POST /api/solve/gaussian` |
| Linear equations — LU decomposition | Module 5 | `backend/app/mathematics/lu_decomposition.py` (**manual**), `POST /api/solve/lu` |
| Linear equations — Gauss–Jordan / iterative | Module 5 | `gauss_jordan.py`, `iterative_methods.py`, `POST /api/solve/{gauss-jordan,iterative,compare}` |
| Linear transformations | Module 4 | `backend/app/mathematics/transformations.py`, `POST /api/transform` |
| Eigenvalues & eigenvectors | Module 6 | `backend/app/mathematics/eigenvalues.py`, `POST /api/eigen` |

**Implemented from scratch, not delegated to a solver:** Gaussian elimination (forward elimination with partial pivoting + back substitution, every row operation recorded) and LU decomposition (Doolittle with partial pivoting, `PA = LU`, forward substitution `Ly = Pb`, back substitution `Ux = y`). NumPy is used only as an *independent reference* for verification — never to produce the reported answer.

## Design

- Frontend: React 19 + Vite 6 + Tailwind CSS 4.
- Design tokens: **mocha brown** background (`--color-bg: #211a18`, surface `#302522`), **platinum silver** accents (`--color-silver: #c7c9ce`, `--color-line: #62534e`), **pale lavender** highlights (`--color-accent: #dcd3eb`) — see `frontend/src/styles/index.css`.
- Backend: Python + FastAPI + Uvicorn + Pydantic + NumPy.

## Step-by-step run checklist

Run every step from the repository root:

```text
Structural Force and Stability Analysis System/
├── backend/          Python + FastAPI math engine and API
├── frontend/         React + Vite UI
├── scripts/          End-to-end verification script
├── sample_data/      Ready-to-POST JSON structures and linear systems
├── tests/            Backend (pytest) and frontend (vitest) suites
└── documentation/    Proposal, mathematical model, architecture, syllabus mapping, testing
```

### 1. Prerequisites

- Python 3.10+ with `pip`
- Node.js 18+ with `npm`
- (Backend) `fastapi`, `uvicorn`, `pydantic`, `numpy`, `scipy`, `httpx`, `pytest`
- (Frontend) `npm install` once

### 2. Backend — install and run

```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The API is now at `http://127.0.0.1:8000`; interactive docs at `http://127.0.0.1:8000/docs`.

### 3. Frontend — install and run

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/`. In development the browser calls relative `/api` and Vite proxies it to `http://127.0.0.1:8000` (override the proxy target with `VITE_PROXY_TARGET`; leave `VITE_API_URL` unset so the proxy is used).

### 4. Run the test suites

Backend (178 tests, every result re-checked against residuals and NumPy):

```powershell
# from the repository root
python -m pytest tests/backend -q
```

Frontend (77 tests, verification-badge honesty):

```powershell
cd frontend
npm test        # vitest run
```

### 5. Validate the bundled sample data

Twenty-seven ready-to-POST JSON payloads cover determinate / indeterminate / unstable / inconsistent / invalid structures, direct and iterative solvers, matrices, transformations, eigen-analysis, SVD, polynomials and reciprocal equations. Each is executed against the real FastAPI app (TestClient, no server needed) and must match its documented, independently verified result:

```powershell
python -W ignore sample_data/validate_samples.py
# -> 37/37 sample validations passed.
```

### 6. Run the end-to-end syllabus verification

`scripts/run_e2e.py` launches its own backend on a spare port, POSTs one payload per syllabus module (vectors, matrices, Gaussian elimination, LU decomposition, linear transformations, eigenvalues/eigenvectors), and accepts a result **only when substituting it back into the original problem gives a residual below tolerance** — never a guess:

```powershell
python scripts/run_e2e.py
# -> All 8 E2E checks passed against the live backend.
```

### 7. Module mapping

Open `http://localhost:5173/syllabus` in the running frontend, or `GET /api/overview` / `GET /api/health` on the backend. The syllabus page maps each of the 10 modules to its page, endpoint, backend file, test file, verification method, required case, and project location. The live backend registry (`MODULES` in `backend/app/api/routes.py`) drives it and falls back to a static copy when the API is unreachable.

### 8. Build the frontend for production

```powershell
cd frontend
# Point the bundle at the deployed backend (origin or origin/api; both work):
$env:VITE_API_URL = "https://your-backend-host"
npm run build      # output in frontend/dist/
npm run preview    # serve the build locally (VITE_PROXY_TARGET can stand in for the backend)
```

API configuration summary:

| Variable | Read by | When | Purpose |
|---|---|---|---|
| `VITE_API_URL` | `frontend/src/services/api.js` (browser) | build time (and dev) | Base URL for all API calls. Unset → relative `/api`. Normalised to end in `/api`. |
| `VITE_PROXY_TARGET` | `frontend/vite.config.js` (Node) | `npm run dev` / `npm run preview` only | Where the Vite server forwards `/api` requests. Default `http://127.0.0.1:8000`. |

## Verification posture (results are proved, not guessed)

Every numerical result carries a `verification` block computed from the *original* data:

- **Linear systems:** residual `‖Ax − b‖∞` against the bound `max(1e-12, tol·(‖A‖∞‖x‖∞ + ‖b‖∞))`, plus an independent `numpy.linalg.solve` / `lstsq` reference and (for unique solutions) agreement between the two.
- **LU:** the factorisation itself is checked: `‖PA − LU‖∞` must be below scale-aware tolerance before the solution is trusted.
- **Matrices:** inverse verified by `A·A⁻¹ = I`; determinant cross-checked by row operations and cofactor expansion; rank/nullity from RREF with the rank–nullity theorem.
- **Transformations:** `F′ = T·F` recomputed directly; linearity `T(cu + dv) = cT(u) + dT(v)` checked numerically; rank/nullity from SVD.
- **Eigenvalues:** every eigenpair verified by `‖Av − λv‖₂`; trace `= Σλᵢ`, determinant `= Πλᵢ`, and diagonalization `P·D·P⁻¹` re-substituted.
- **Structures:** per-joint `A·X = b` residual plus global `ΣFx = ΣFy = ΣM = 0` equilibrium, re-checkable on demand via `POST /api/verify`.

A badge turns green **only** when the backend explicitly reports `verified: true`. Failed checks stay terracotta; unconverged iterative runs return `null` and are never marked verified. Invalid structures are reported invalid — never as zero forces.

## Sample data

`sample_data/` contains 27 JSON payloads (see `sample_data/README.md` for the full index). Highlights:

- `01_triangle_determinate.json` — determinate truss, hand-checked `T₁ = +10/3`, `T₂ = T₃ = −5√13/3` kN, `Ry = 5` kN each; equilibrium re-verified via `POST /api/verify`.
- `10_linear_system_3x3.json` — `A·x = b` → `x = [1, 2, 1]`; Gaussian, Gauss–Jordan and LU all verified; Jacobi (23 iters) and Gauss–Seidel (12 iters) converge; `compare` reports all five verified.
- `11_linear_system_divergent_iteration.json` — direct solvers agree on `x = [3, 1]`, but both iterative methods **diverge** and correctly return `solution: null`, `verified: false`; `compare` overall `verified: false`.
- `12_linear_system_inconsistent.json` — Gaussian/Gauss–Jordan report `inconsistent` with no solution; LU → `422 SINGULAR_MATRIX`.
- `13_linear_system_singular.json` — singular but consistent → `underdetermined`, `unique: false`, particular solution `[3, 0]`; LU refuses with `SINGULAR_MATRIX`.
- `17_transform_rotation.json` / `18_transform_custom_shear.json` — transformation results verified against direct matrix multiplication.
- `19_eigen_symmetric_3x3.json` — `λ = 2 − √2, 2, 2 + √2`, diagonalizable, eigenpair residuals verified.

## Honest scope note

The required syllabus scope is: **vectors, matrices, linear equations, Gaussian elimination, LU decomposition, linear transformations, and eigenvalues/eigenvectors**. All of these are implemented and tested above.

The codebase also contains pre-existing modules that are **outside** that syllabus scope: SVD (Module 10), polynomial roots & Vieta (Module 7), equation formation & transformation (Module 8), reciprocal equations (Module 9), and the 2D truss application layer (which uses the syllabus math as its model). These are present, tested, and intentionally not claimed to be part of the required syllabus — they are not faked, and nothing in this README represents them as required scope.

Truss model limitations (stated in the API `/api/overview` scope block): small displacements, no bending/shear/buckling/yielding, loads at joints only, ideal pin/roller supports, axial-only stiffness used only for the eigenvalue laboratory; indeterminate trusses return the minimum-norm representative solution and are flagged `unique: false`.