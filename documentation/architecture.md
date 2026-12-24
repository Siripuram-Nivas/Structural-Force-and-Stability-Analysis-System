# STRUCTURA — Architecture

This document describes the system as it exists in the repository. Where a feature is
listed, its source file is named. Where something is not implemented, it is listed under
[Known limitations](#known-limitations) rather than implied.

Companion documents:

- `documentation/project_proposal.md` — scope, syllabus mapping and rationale.
- `documentation/mathematical_model.md` — equations, algorithms and tolerances.
- `documentation/syllabus_mapping.md` — module-by-module map of the ten syllabus topics.
- `documentation/testing.md` — suites, commands and recorded verification results.

---

## 1. System overview

STRUCTURA is a two-tier single-page application:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Browser (React 19 + Vite 6 SPA)                                      │
│                                                                      │
│  App.jsx routes ──► 12 pages inside AppLayout (Sidebar + Topbar)      │
│        │                                                             │
│  State: StructureContext (truss draft, undo/redo, localStorage)      │
│         AnalysisContext (auto /api/analyze of the current draft)     │
│         ToastContext (notifications)                                 │
│        │                                                             │
│  services/api.js — axios client, single error normaliser             │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTP/JSON  base URL = VITE_API_URL (normalised to …/api)
                                │            or relative /api (Vite dev proxy → VITE_PROXY_TARGET)
┌───────────────────────────────▼──────────────────────────────────────┐
│ Backend (FastAPI, mounted under /api)                                │
│                                                                      │
│  app/main.py            create_app(), CORS, exception handlers       │
│  app/api/routes.py      30 endpoints, MODULES registry, /health      │
│  app/models/schemas.py  Pydantic request models                      │
│  app/services/          lab.py, normalize.py, store.py, templates.py │
│  app/mathematics/       14 numerical / verification modules          │
│  app/utils/errors.py    uniform error envelope                       │
│                                                                      │
│  Persistence: JSON file store (backend/data/structures.json)         │
└──────────────────────────────────────────────────────────────────────┘
```

The backend never calls the frontend. The frontend holds no numerical engine: every
displayed number except client-side formatting and the static syllabus fallback comes
from an API response.

---

## 2. Repository layout

```
backend/
  app/
    main.py                 FastAPI factory, CORS, error handlers, GET /
    api/routes.py           All REST endpoints, MODULES registry
    mathematics/            Numerical engine (see §4)
    models/schemas.py       Pydantic request models
    services/
      lab.py                Orchestration for matrix/transform/eigen/polynomial labs
      normalize.py          Canonical truss structure + validation helper
      store.py              File-backed saved-project store (locked, atomic writes)
      templates.py          Five built-in teaching templates
    utils/errors.py         MathError / store errors → HTTP error envelope
  data/                     Runtime JSON store (gitignored)
  requirements.txt          fastapi, uvicorn[standard], pydantic, numpy, scipy, httpx, pytest
frontend/
  src/
    App.jsx                 Route table (12 pages + catch-all redirect)
    main.jsx                React root, providers, font imports, global CSS
    config/navigation.js    Sidebar groups, page titles
    layouts/AppLayout.jsx   Shell, sidebar toggle, global undo/redo shortcuts
    pages/                  12 page components
    components/             layout, truss, ui, charts, diagrams
    state/                  StructureContext + structureReducer, AnalysisContext, ToastContext
    hooks/                  useAnalysis, useAsyncTask, useBackendHealth
    services/api.js         Axios client and ApiError normalisation
    styles/index.css        Tailwind v4 theme tokens, base styles, print styles
    utils/                  format.js, matrix.js, plotTheme.js
  vite.config.js            Dev/preview proxy, test aliases, Vitest config
  package.json              React 19, Vite 6, Tailwind 4, axios, Plotly, Lucide
tests/
  backend/                  7 pytest files (178 tests)
  frontend/                 7 Vitest files (77 tests) + helpers + recorded fixtures
sample_data/                27 JSON payloads + validate_samples.py (37 checks) + README
scripts/run_e2e.py          Live-backend end-to-end checks (8 checks)
documentation/              Proposal, mathematical model, architecture, mapping, testing
render.yaml, Procfile       Deployment build/start descriptors (backend)
.env.example                Documented environment variables (no secrets)
```

---

## 3. Frontend architecture

### 3.1 Routing and pages

`frontend/src/App.jsx` mounts every route inside `AppLayout`. Unknown paths redirect to `/`.

| Route | Page component | Primary API calls (from page source) |
|---|---|---|
| `/` | `DashboardPage.jsx` | `GET /overview`, `GET /templates`, `GET /templates/{id}`, `GET /structures`, `GET /structures/{id}`, `DELETE /structures/{id}` |
| `/designer` | `StructureDesignerPage.jsx` | `GET /templates`, `GET /templates/{id}`, `POST /structures`, `PUT /structures/{id}`; auto-analysis via `AnalysisContext` → `POST /analyze` |
| `/loads` | `LoadsForcesPage.jsx` | `POST /forces` |
| `/matrix` | `MatrixLabPage.jsx` | `POST /matrix/analyze` |
| `/solver` | `EquationSolverPage.jsx` | `POST /solve/gaussian`, `/solve/gauss-jordan`, `/solve/lu`, `/solve/iterative`, `/solve/compare` |
| `/transformations` | `TransformationsPage.jsx` | `GET /transform/presets`, `POST /transform` (bundled preset fallback if presets cannot load) |
| `/eigen` | `EigenPage.jsx` | `POST /eigen` |
| `/polynomial` | `PolynomialPage.jsx` | `POST /polynomial/analyze`, `/polynomial/form`, `/polynomial/transform` |
| `/reciprocal` | `ReciprocalPage.jsx` | `POST /reciprocal/recognize`, `/reciprocal/solve`, `/reciprocal/closure` |
| `/svd` | `SvdStudioPage.jsx` | `POST /svd` |
| `/results` | `ResultsReportsPage.jsx` | `POST /verify`; renders the current `AnalysisContext` result |
| `/syllabus` | `SyllabusMappingPage.jsx` | `GET /overview` (static `FALLBACK_MODULES` copy if unreachable); health shown in the sidebar |

`DashboardPage` loads overview, templates and saved structures **independently**:
each section has its own try/catch, its own error state, a retry action and a
`ErrorBanner`, so a failing endpoint never blanks the other sections.

### 3.2 Layout and navigation

- `Sidebar.jsx` renders `NAV_GROUPS` from `config/navigation.js` and a health footer
  driven by `useBackendHealth()` (`GET /api/health`, polled every 30 s; states
  "Checking API" / "API online" / "API offline").
- `Topbar.jsx` shows the current page title, sidebar toggle on small screens, undo/redo
  buttons and shortcuts to Designer and Results.
- `AppLayout.jsx` owns the mobile sidebar state, scroll restoration on route change and
  global `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo (ignored while typing in a field).
- The layout is a fixed sidebar at `lg` and wider; below `lg` the sidebar becomes an
  off-canvas drawer opened from the top bar.

### 3.3 State management

| Context / hook | File | Responsibility |
|---|---|---|
| `StructureContext` | `state/StructureContext.jsx` | Current truss draft (`nodes`, `members`, `supports`, `loads`, `name`, metadata), loaded template/source, persisted to `localStorage` under `structura.structure.v1`, exposes `loadStructure`, `loadTemplate`, `newStructure`, `undo`, `redo` |
| `structureReducer` | `state/structureReducer.js` | Pure reducer: `LOAD_STRUCTURE`, `SET_META`, `ADD_NODE`, `UPDATE_NODE`, `MOVE_NODE`, `END_DRAG`, `DELETE_NODE`, `ADD_MEMBER`, `UPDATE_MEMBER`, `DELETE_MEMBER`, `SET_SUPPORT`, `REMOVE_SUPPORT`, `ADD_LOAD`, `UPDATE_LOAD`, `DELETE_LOAD`, `CLEAR`, `UNDO`, `REDO` (history stacks) |
| `AnalysisContext` | `state/AnalysisContext.jsx` | Debounced (380 ms) automatic `POST /api/analyze` of the current draft through `useAnalysis`, exposing `loading`, `data`, `error` to all pages |
| `useAsyncTask` | `hooks/useAsyncTask.js` | Runs an async lab request, clears stale results on failure, tracks `loading`/`data`/`error` |
| `ToastContext` | `state/ToastContext.jsx` | Non-blocking notifications for save/delete errors and successes |
| `useBackendHealth` | `hooks/useBackendHealth.js` | Sidebar connection indicator |

The draft is user-editable in the **Structure Designer** (`TrussCanvas.jsx`):
add node tool, add member tool (two joints), select/drag joints, delete nodes/members,
supports (pin/roller), joint loads; panels for node, member, support and load editing;
template dropdown; save (new or update existing) and delete saved projects; JSON
export and import; undo/redo toolbar and keyboard shortcuts.

### 3.4 API client and environment configuration

`frontend/src/services/api.js`:

- `resolveApiBaseUrl(VITE_API_URL)` trims trailing slashes, returns `/api` when unset,
  and appends `/api` when the value is a bare origin — so both
  `https://api.example.com` and `https://api.example.com/api` work.
- One axios instance (`timeout: 45000`), all endpoint wrappers listed in the table above.
- `normalizeError()` converts every failure into an `ApiError` with
  `{ code, message, details, status }`: unwraps the backend envelope
  `{detail: {code, message, details}}`, maps FastAPI validation arrays to
  `VALIDATION_ERROR`, axios timeouts to `TIMEOUT`, and unreachable backends to
  `NETWORK_ERROR` with a start-the-backend hint.

Environment variables (documented in `.env.example` and `README.md`):

| Variable | Read by | Role |
|---|---|---|
| `VITE_API_URL` | Browser bundle (`import.meta.env`) | API base URL. Leave unset in development to use relative `/api`; set at build time for a separately hosted backend. |
| `VITE_PROXY_TARGET` | `vite.config.js` (Node, dev/preview server only) | Where `/api` is proxied during `npm run dev` / `npm run preview`. Default `http://127.0.0.1:8000`. |

### 3.5 Styling and theme

Tailwind CSS v4 (`@tailwindcss/vite`) with design tokens in `frontend/src/styles/index.css`:

| Token | Value | Role |
|---|---|---|
| `--color-bg` | `#211a18` | Mocha brown background |
| `--color-surface` | `#302522` | Raised panels / cards |
| `--color-ink` | `#f4f0ed` | Primary text |
| `--color-muted` | `#beb6b1` | Secondary text |
| `--color-line` | `#62534e` | Borders |
| `--color-silver` | `#c7c9ce` | Platinum silver |
| `--color-accent` | `#dcd3eb` | Pale lavender highlights |
| `--color-success` / `--color-warning` | `#9bc9b0` / `#d99a91` | Verified / failure states |

Fonts are self-hosted via `@fontsource` (Space Grotesk, Inter, IBM Plex Mono).
`@media print` in `index.css` hides the application chrome and resets colours for
printing the report. `plotTheme.js` supplies matching Plotly colours.

---

## 4. Backend architecture

### 4.1 Application and request lifecycle

- `backend/app/main.py` defines `create_app(store=None)`. Tests inject a temporary
  `StructureStore`; the module-level `app = create_app()` is what uvicorn serves.
- Middleware: `CORSMiddleware` with `allow_origins=["*"]`, no credentials, all methods
  and headers (a stateless public teaching API).
- `register_exception_handlers` (`utils/errors.py`) maps `MathError` → HTTP 422 and
  request-validation errors → HTTP 422 `VALIDATION_ERROR` in one envelope:
  `{"detail": {"code", "message", "details"}}`. Project routes map store outcomes in
  `routes.py`: `404 STRUCTURE_NOT_FOUND`, `409 STRUCTURE_EXISTS`,
  `422 INVALID_STRUCTURE_ID` / `422 INVALID_STRUCTURE`.
- `GET /` returns service metadata (`docs: /docs`).
- The API router is mounted at `/api`; interactive OpenAPI docs at `/docs`.

### 4.2 Endpoints (30)

| Group | Endpoints |
|---|---|
| System | `GET /api/health`, `GET /api/overview` |
| Templates | `GET /api/templates`, `GET /api/templates/{template_id}` |
| Structures | `GET /api/structures`, `POST /api/structures`, `GET /api/structures/{id}`, `PUT /api/structures/{id}`, `DELETE /api/structures/{id}`, `POST /api/structures/{id}/analyze` |
| Structural analysis | `POST /api/forces`, `POST /api/validate`, `POST /api/analyze`, `POST /api/verify` |
| Linear systems | `POST /api/solve/gaussian`, `/solve/gauss-jordan`, `/solve/lu`, `/solve/iterative`, `/solve/compare` |
| Matrices | `POST /api/matrix/analyze` |
| Transformations | `GET /api/transform/presets`, `POST /api/transform` |
| Eigenvalues | `POST /api/eigen` |
| SVD | `POST /api/svd` |
| Polynomials | `POST /api/polynomial/analyze`, `/polynomial/form`, `/polynomial/transform` |
| Reciprocal equations | `POST /api/reciprocal/recognize`, `/reciprocal/solve`, `/reciprocal/closure` |

`GET /api/health` is wrapped in a defensive try/except and returns a locally computed
payload (`status`, `service`, `version`, `time`, `modules_loaded`, `docs`); on an
unexpected exception it returns `status: "degraded"` instead of raising HTTP 500.

`GET /api/overview` returns the `MODULES` registry (ten syllabus modules with their
pages, endpoints, summaries, sample/test references), the template count, the saved
project count and the scope/limitations block.

### 4.3 Services

- `services/normalize.py` — canonicalises a structure payload (nodes, members,
  supports, loads, ids, numeric types) before validation, storage or solving.
- `services/store.py` — `StructureStore` persists saved projects to a JSON document.
  Path resolution: `STRUCTURA_DATA_FILE` env var if set, otherwise
  `backend/data/structures.json`. Writes are guarded by a `threading.Lock` and written
  atomically (`*.tmp` then `os.replace`). CRUD + summaries for list endpoints.
- `services/templates.py` — five built-in templates, defined in code, each with full
  geometry, supports and loads: `triangle`, `warren-bridge`, `pratt-truss`,
  `braced-square` (indeterminate), `four-bar-mechanism` (mechanism). They are listed
  by `GET /api/templates` and returned in full by `GET /api/templates/{id}`.
- `services/lab.py` — orchestration of the interactive laboratories: force lab,
  matrix lab, transformation lab, eigen lab, verification, polynomial lab and
  reciprocal closure. Solvers live in `mathematics/`; `lab.py` shapes responses for the
  UI (complex number formatting, step summaries, verification blocks).

### 4.4 Mathematical engine (`backend/app/mathematics/`)

| Module | Responsibility | Implementation note |
|---|---|---|
| `vectors.py` | Force components from polar form, vector add/subtract, resultant, unit vector, direction space (span/independence) | Input validation raises `MathError` |
| `matrices.py` | RREF, determinant, inverse, null/column/row/left-null spaces, rank–nullity | Row-reduction algorithms written out; NumPy used to verify |
| `gaussian.py` | Gaussian elimination with partial pivoting + back substitution, rejects/solves/classifies inconsistent & underdetermined systems | Manual, every row operation recorded for the step timeline |
| `gauss_jordan.py` | Gauss–Jordan to reduced row echelon form | Manual |
| `lu_decomposition.py` | Doolittle LU with partial pivoting `PA = LU`, forward `Ly = Pb` and back `Ux = y` substitution; refuses singular matrices with `SINGULAR_MATRIX` | Manual; checks `‖PA − LU‖∞` |
| `iterative_methods.py` | Jacobi and Gauss–Seidel iteration with convergence / divergence status | Never reports an unconverged iterate as a solution (`solution: null`, `verified: false`) |
| `transformations.py` | `TRANSFORM_PRESETS` (rotation, x/y/inclined-line reflection, axis scaling, x/y shear, projection onto an axis, rotating coordinate axes, custom matrix) and `F′ = T·F` with linearity, rank/nullity verification | NumPy used as reference |
| `eigenvalues.py` | Faddeev–LeVerrier characteristic polynomial, eigenvalues/eigenvectors, eigenspaces, multiplicities, diagonalisation, power iteration check | `numpy.linalg.eig` used as independent reference; every eigenpair residual checked |
| `svd.py` | Full SVD `A = UΣVᵀ`, rank, pseudo-inverse, four subspaces, low-rank approximation, Moore–Penrose identities | LAPACK SVD plus manual one-sided Jacobi SVD cross-check |
| `polynomial.py` | Roots, rational root test, surds, Vieta, roots in AP/GP/HP; forming a polynomial from roots; transforming roots | Roots via companion-matrix eigenvalues; exact `Fraction` for rational test |
| `reciprocal_equations.py` | Recognise palindromic / anti-palindromic polynomials, solve by `u = x + 1/x`, reciprocal closure of a characteristic polynomial | Recognition requires symmetry; non-reciprocal input returns `is_reciprocal: false` and no roots |
| `structural_solver.py` | Validate structure, assemble joint equilibrium `A X = b` (member tensions + reaction components), rank-based classification (determinate / indeterminate / unstable / inconsistent / invalid), minimum-norm representative for non-unique systems, axial stiffness assembly and free-DOF reduction | Every result carries verification and equilibrium residuals |
| `verification.py` | Residual `‖Ax − b‖∞` against scale-aware bound, independent LAPACK comparison, global equilibrium `ΣFx = ΣFy = ΣM = 0`, eigenpair/polynomial checks | A solver never declares success on its own |

`exceptions.py` defines `MathError(code, message, details)`, the only exception type the
mathematical layer raises for rejected or untrustworthy computations.

### 4.5 Structural model summary

Unknowns are the axial force of every member (tension positive) plus one reaction
component per constrained degree of freedom (pin: `Rx, Ry`; roller: one component along
its `axis`). Each free joint contributes `ΣFx = 0`, `ΣFy = 0`; constrained degrees of
freedom are replaced by reaction unknowns. Classification uses `rank(A)` and
`rank([A|b])` against `2n` and the number of unknowns. Details and worked examples are
in `documentation/mathematical_model.md`.

---

## 5. Verification-first design

No solver is trusted by itself:

- Linear solves: residual `‖Ax − b‖∞ ≤ max(1e-12, tol·(‖A‖∞‖x‖∞ + ‖b‖∞))`, plus
  agreement with an independent `numpy.linalg.solve` / `lstsq` reference. LU also
  verifies `‖PA − LU‖∞` before trusting the solve.
- Structures: per-joint equilibrium residual plus global `ΣFx = ΣFy = ΣM = 0`,
  re-checkable via `POST /api/verify`.
- Matrices: `A·A⁻¹ = I`, determinant cross-check (row operations vs cofactor vs NumPy),
  rank–nullity theorem.
- Transformations: direct `T·F` recomputation and linearity check.
- Eigenvalues: every eigenpair `‖Av − λv‖₂`, trace = Σλ, determinant = Πλ,
  diagonalisation re-substitution.
- SVD: reconstruction, orthogonality of `U`/`V`, Moore–Penrose identities, Jacobi
  cross-check.
- Polynomials and reciprocal equations: root substitution residual, Vieta identities,
  reciprocal pairing.

Frontend `VerificationBadge` / `VerificationPanel` only show a positive state when the
API returns `verified: true`; failures remain warning-coloured, unknown/missing
verification is neutral, and unconverged/singular cases never display a solution.

---

## 6. Configuration, development and deployment

Local development (defaults): backend `uvicorn app.main:app --reload --port 8000` in
`backend/`; frontend `npm run dev` in `frontend/` (Vite proxies `/api` to
`http://127.0.0.1:8000`).

Production descriptors added in Phase 2:

- `render.yaml` — Render Blueprint describing one Python web service:
  - build: `pip install -r backend/requirements.txt`
  - start: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - `PYTHON_VERSION=3.11`
  - optional `STRUCTURA_DATA_FILE`; `PORT` is injected by Render.
- `Procfile` — fallback for platforms that read it:
  `web: cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- The frontend is built separately (`npm run build` → `frontend/dist/`) with
  `VITE_API_URL` set to the deployed backend origin (or origin + `/api`). `.env.example`
  documents this without any secrets.

These files must still be applied by the deployer (commit + Render service). No Render
dashboard changes are made from this repository.

---

## 7. Known limitations

These are stated by the code/API overview and are intentional:

- 2D pin-jointed trusses only: small displacements, loads at joints only, ideal pin /
  roller supports, no bending, shear, buckling or yielding.
- Indeterminate trusses return a minimum-norm representative solution that satisfies
  equilibrium; it is flagged `unique: false` and is not claimed to be the physical
  stiffness solution.
- The axial stiffness assembly / eigenvalue laboratory uses axial-only stiffness for the
  eigenvalue interpretation; it is not a full frame analysis.
- Saved projects use a single JSON file with an in-process lock: suitable for one
  process / a teaching deployment; not multi-instance or transactional storage.
- Large frontend bundle because Plotly is bundled (`plotly.js-dist-min`); no code
  splitting is implemented.
- The syllabus page and transformation presets keep bundled static fallbacks when the
  API is unreachable; those fallbacks describe the mapping only and contain no computed
  results.
- Polynomial roots are numerical (companion-matrix eigenvalues); repeated/ill-conditioned
  roots are reported with residuals rather than symbolic guarantees.
- Live Render endpoints could not be verified from the repository. In Phase 1 the live
  deployment returned HTTP 500 on `/api/health`, `/api/templates`, `/api/overview`; the
  repository now contains the defensive health probe and deployment descriptors, but the
  live service must be redeployed for the fix to take effect.
