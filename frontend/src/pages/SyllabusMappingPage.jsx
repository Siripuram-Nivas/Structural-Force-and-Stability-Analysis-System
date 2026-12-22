import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  Database,
  FlaskConical,
  FolderTree,
  Layers,
  ListChecks,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import api from '../services/api'
import { useBackendHealth } from '../hooks/useBackendHealth'
import { PageHeader, SectionTitle } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { LoadingBlock, Spinner } from '../components/ui/Spinner'
import { Disclosure } from '../components/ui/Disclosure'
import { SegmentedControl } from '../components/ui/SegmentedControl'

const PAGE_ROUTES = {
  Dashboard: '/',
  'Structure Designer': '/designer',
  'Loads & Forces': '/loads',
  'Results & Reports': '/results',
  'Matrix Laboratory': '/matrix',
  'Equation Solver': '/solver',
  'Linear Transformations': '/transformations',
  'Eigenvalue Analysis': '/eigen',
  'Polynomial Analysis': '/polynomial',
  'Reciprocal Equations': '/reciprocal',
  'SVD Studio': '/svd',
  'Syllabus Mapping': '/syllabus',
}

/** Fallback copy used only when GET /api/overview cannot be reached. */
const FALLBACK_MODULES = [
  {
    id: 1,
    title: 'Scalars, Vectors & NumPy',
    summary: 'Resolve forces into components, add vectors, compute resultants and unit directions.',
    pages: ['Loads & Forces', 'Structure Designer'],
    endpoints: ['POST /api/forces', 'POST /api/analyze'],
  },
  {
    id: 2,
    title: 'Vector Spaces, Basis & Dimension',
    summary: 'Span, linear independence and dimension of load directions; null, row and column spaces of A.',
    pages: ['Loads & Forces', 'Matrix Laboratory'],
    endpoints: ['POST /api/forces', 'POST /api/matrix/analyze'],
  },
  {
    id: 3,
    title: 'Matrices, Determinants & Inverses',
    summary: 'RREF, determinant by row operations and cofactor expansion, inverse by adjoint and row reduction.',
    pages: ['Matrix Laboratory'],
    endpoints: ['POST /api/matrix/analyze'],
  },
  {
    id: 4,
    title: 'Linear Transformations & Rank–Nullity',
    summary: 'Apply 2×2 transformations to force vectors and verify linearity, rank and nullity.',
    pages: ['Linear Transformations', 'Matrix Laboratory'],
    endpoints: ['POST /api/transform', 'POST /api/matrix/analyze'],
  },
  {
    id: 5,
    title: 'Systems of Linear Equations',
    summary: 'Gaussian elimination, Gauss–Jordan, LU decomposition and Jacobi / Gauss–Seidel with verification.',
    pages: ['Equation Solver', 'Results & Reports'],
    endpoints: [
      'POST /api/solve/gaussian',
      'POST /api/solve/gauss-jordan',
      'POST /api/solve/lu',
      'POST /api/solve/iterative',
      'POST /api/solve/compare',
    ],
  },
  {
    id: 6,
    title: 'Eigenvalues & Eigenvectors',
    summary: 'Characteristic equation, eigenspaces, multiplicities, diagonalization and stiffness-spectrum interpretation.',
    pages: ['Eigenvalue Analysis'],
    endpoints: ['POST /api/eigen'],
  },
  {
    id: 7,
    title: 'Theory of Equations: Roots & Vieta',
    summary: "Roots, rational root test, surds, Vieta's formulas and roots in AP / GP / HP.",
    pages: ['Polynomial Analysis'],
    endpoints: ['POST /api/polynomial/analyze'],
  },
  {
    id: 8,
    title: 'Formation & Transformation of Equations',
    summary: 'Build an equation from its roots and shift, scale, negate or reciprocate the roots.',
    pages: ['Polynomial Analysis'],
    endpoints: ['POST /api/polynomial/form', 'POST /api/polynomial/transform'],
  },
  {
    id: 9,
    title: 'Reciprocal Equations',
    summary: 'Recognise palindromic / anti-palindromic equations, factor them and solve by u = x + 1/x substitution.',
    pages: ['Reciprocal Equations'],
    endpoints: ['POST /api/reciprocal/recognize', 'POST /api/reciprocal/solve', 'POST /api/reciprocal/closure'],
  },
  {
    id: 10,
    title: 'Singular Value Decomposition',
    summary: 'Compute A = UΣVᵀ, rank, pseudo-inverse, four subspaces, low-rank approximation and a manual Jacobi cross-check.',
    pages: ['SVD Studio'],
    endpoints: ['POST /api/svd'],
  },
]

/** How each module's claims are checked — backed by backend verification blocks and pytest cases. */
const MODULE_VERIFICATION = {
  1: 'Each force is resolved into Fx = F·cos θ, Fy = F·sin θ and recombined with atan2; the result is compared against a direct NumPy computation. Force-vector tests cover 0°/90°/180°/270°, 3-4-5 components and polar round-trips.',
  2: 'Span and dependence are decided from the RREF of the vector matrix; the rank is cross-checked against NumPy matrix_rank. The null space basis is verified by A·v = 0 and the dimension theorem dim(col) + dim(null) = n.',
  3: 'The determinant is computed twice (row operations and cofactor expansion) and the inverse is verified by A·A⁻¹ = I and A⁻¹·A = I; singular matrices return no inverse instead of a fabricated one.',
  4: 'The transformed force is computed manually from the 2×2 matrix and verified against NumPy. Linearity f(u + v) = f(u) + f(v) is checked numerically, and rank/nullity are read from the RREF.',
  5: 'Every direct solver substitutes its solution back, checks ‖Ax − b‖∞ against a relative bound, and compares with numpy.linalg.solve. Iterative methods verify the residual only when the method converged; compare requires agreement across methods.',
  6: 'Each eigenpair is verified by ‖Av − λv‖₂; trace/determinant invariants are checked, diagonalization P·D·P⁻¹ is compared with A, and defective matrices are reported as not diagonalizable. Stiffness sources use K_ff with zero eigenvalues flagged as mechanisms.',
  7: 'Every computed root r is substituted into p(r) and the relative residual |p(r)| / Σ|cₖ||r|ᵏ is bounded. Vieta’s symmetric sums are compared to the coefficients, and rational candidates p/q are tested exactly before companion eigenvalues are used.',
  8: 'The expanded polynomial is evaluated at each prescribed root. A transformed equation has its roots recomputed and matched componentwise to the mapped roots; reciprocal transformation refuses p(0) = 0.',
  9: 'The recogniser compares every coefficient pair aₖ against ±aₙ₋ₖ and rejects non-symmetric equations. Solved roots are substituted into the original polynomial, and root pairs are verified to satisfy r·r′ = 1. The closure q is verified to be palindromic and its root set is compared to roots of p plus their reciprocals.',
  10: 'LAPACK SVD is verified by ‖A − UΣVᵀ‖_F, orthogonality of U and V, rank + nullity = n, λ(AᵀA) = σ², and the four Moore–Penrose identities. A manual one-sided Jacobi SVD must agree singular value by singular value.',
}

const REQUIRED_CASES = [
  {
    id: 1,
    name: 'Force vectors',
    detail: 'Rectangular ↔ polar conversion at standard angles, 3-4-5 components, vector addition, unit vectors and resultant magnitude/direction.',
    backend: 'app/mathematics/vectors.py',
    tests: 'tests/backend/test_vectors_forces.py',
  },
  {
    id: 2,
    name: 'Triangle truss',
    detail: 'The 3-member, 3-joint determinate triangle truss is solved by the method of joints and matches the hand calculation (T₁ = +10/3 kN, T₂ = T₃ = −10√13/3 kN, R₁y = R₂y = 5 kN).',
    backend: 'app/mathematics/structural_solver.py',
    tests: 'tests/backend/test_structural_solver.py::test_triangle_truss_matches_hand_calculation',
  },
  {
    id: 3,
    name: 'Multiple loads & superposition',
    detail: 'Several loads acting on different joints are resolved and solved; the Warren bridge, Pratt wind load and a superposition check (sum of single-load solutions = solution for the combined loads) are verified.',
    backend: 'app/mathematics/structural_solver.py',
    tests: 'tests/backend/test_structural_solver.py, tests/backend/test_api.py',
  },
  {
    id: 4,
    name: 'Gaussian elimination',
    detail: 'Partial pivoting, every row operation recorded as a step, back-substitution, under-determined and inconsistent outcomes, rectangular systems and residual agreement with numpy.linalg.solve.',
    backend: 'app/mathematics/gaussian.py',
    tests: 'tests/backend/test_linear_solvers.py',
  },
  {
    id: 5,
    name: 'Gauss–Jordan elimination',
    detail: 'Reduction to reduced row echelon form, pivots and free columns recorded, unique/under-determined/inconsistent systems, and RREF compared with an independent computation.',
    backend: 'app/mathematics/gauss_jordan.py',
    tests: 'tests/backend/test_linear_solvers.py',
  },
  {
    id: 6,
    name: 'LU decomposition',
    detail: 'Doolittle LU with partial row swaps (PA = LU), forward and back substitution, hand-checked 3×3 system, and structured rejection of singular or non-square matrices.',
    backend: 'app/mathematics/lu_decomposition.py',
    tests: 'tests/backend/test_linear_solvers.py',
  },
  {
    id: 7,
    name: 'Linear transformations',
    detail: 'Rotation, reflections, scaling, shears, projection and custom 2×2 maps are applied to force vectors; areas, orientation, rank and nullity are verified against direct matrix algebra.',
    backend: 'app/mathematics/transformations.py',
    tests: 'tests/backend/test_transformations_eigen.py',
  },
  {
    id: 8,
    name: 'Eigenvalues & eigenvectors',
    detail: 'Characteristic polynomial, eigenspaces, algebraic/geometric multiplicities, real symmetric spectra, complex rotation spectra, defective matrices and 3×3 repeated eigenvalues.',
    backend: 'app/mathematics/eigenvalues.py',
    tests: 'tests/backend/test_transformations_eigen.py',
  },
  {
    id: 9,
    name: 'Singular matrix detection',
    detail: 'A singular matrix is detected consistently by RREF, determinant, inverse and every direct solver; no inverse is fabricated, and LU returns a structured SINGULAR_MATRIX error.',
    backend: 'app/mathematics/matrices.py, gaussian.py, lu_decomposition.py',
    tests: 'tests/backend/test_svd_matrix.py, tests/backend/test_linear_solvers.py',
  },
  {
    id: 10,
    name: 'SVD reconstruction',
    detail: '‖A − UΣVᵀ‖_F within tolerance for tall, wide, rank-deficient and zero matrices; orthogonality, pseudo-inverse Moore–Penrose identities, low-rank Eckart–Young errors and manual Jacobi agreement.',
    backend: 'app/mathematics/svd.py',
    tests: 'tests/backend/test_svd_matrix.py',
  },
  {
    id: 11,
    name: 'Invalid structure rejection',
    detail: 'Missing nodes, unknown member references, duplicate ids, zero-length members, disconnected parts and malformed payloads return structured issues with status "invalid" and never report success.',
    backend: 'app/services/structure_validation.py',
    tests: 'tests/backend/test_structural_solver.py, tests/backend/test_api.py',
  },
  {
    id: 12,
    name: 'Equilibrium verification',
    detail: 'Every analysed truss is checked by ‖Ax − b‖∞, an independent NumPy reference solve, global ΣFx/ΣFy/ΣM(origin) and per-joint equilibrium; the API only reports success when all checks pass.',
    backend: 'app/mathematics/verification.py',
    tests: 'tests/backend/test_structural_solver.py, tests/backend/test_api.py',
  },
  {
    id: 13,
    name: 'Iterative convergence & divergence',
    detail: 'Jacobi and Gauss–Seidel converge on diagonally dominant systems, Gauss–Seidel is faster, a spectral radius above one diverges, and an unconverged run returns no solution and is never marked verified.',
    backend: 'app/mathematics/iterative_methods.py',
    tests: 'tests/backend/test_linear_solvers.py',
  },
  {
    id: 14,
    name: 'Polynomials & reciprocal honesty',
    detail: 'Exact surds, rational-root candidates, AP/GP/HP patterns, Vieta checks, formation from conjugate pairs, root transformations, and a recognition step that never labels a non-reciprocal equation reciprocal.',
    backend: 'app/mathematics/polynomial.py, reciprocal_equations.py',
    tests: 'tests/backend/test_polynomial_reciprocal.py',
  },
]

const PROJECT_TREE = [
  {
    path: 'backend/app/mathematics/',
    role: 'Numerical engine — pure Python/NumPy modules, each with its own verification helper.',
    files:
      'vectors.py · matrices.py · gaussian.py · gauss_jordan.py · lu_decomposition.py · iterative_methods.py · transformations.py · eigenvalues.py · polynomial.py · reciprocal_equations.py · svd.py · structural_solver.py · verification.py',
  },
  {
    path: 'backend/app/services/',
    role: 'Application layer — structure validation, lab response assembly, template library and verification endpoints.',
    files: 'structure_validation.py · structural_analysis.py · lab.py · templates.py · store.py · verification.py',
  },
  {
    path: 'backend/app/api/',
    role: 'FastAPI routers, request models and the uniform error envelope {detail: {code, message, details}}.',
    files: 'routes.py · errors.py',
  },
  {
    path: 'frontend/src/',
    role: 'React 19 + Vite + Tailwind v4 interface: 12 pages, reusable UI primitives, interactive SVG truss canvas and Plotly charts.',
    files: 'pages/ · components/ · layouts/ · state/ · hooks/ · services/ · utils/ · config/ · data/ · styles/',
  },
  {
    path: 'tests/',
    role: 'Automated verification. Backend pytest suite (177 tests) checks every formula against hand calculations and NumPy/SciPy; frontend Vitest suite checks UI logic and verification honesty.',
    files: 'tests/backend/ · tests/frontend/',
  },
  {
    path: 'sample_data/',
    role: 'Ready-to-run JSON structures and linear systems for the API, including determinate, indeterminate, mechanism and invalid examples.',
    files: '*.json',
  },
  {
    path: 'documentation/',
    role: 'Project proposal, mathematical model, architecture, syllabus mapping and testing report.',
    files: 'project_proposal.md · mathematical_model.md · architecture.md · syllabus_mapping.md · testing.md',
  },
]

const LIMITATIONS = [
  'Small displacements, no bending moments or shear in members, no buckling or yielding.',
  'Loads act at joints only (no member loads); supports are ideal pins or rollers.',
  'The stiffness matrix assumes axial-only linear elastic members and is used only for the eigenvalue laboratory.',
  'Indeterminate trusses return the minimum-norm representative solution (unique = false); a full stiffness-based solution is outside the scope of this educational model.',
  'Reciprocal closure is defined for 2×2 matrices (degree-2 seed) and general polynomials with a non-zero constant term; it constructs a new palindromic polynomial rather than claiming the seed was reciprocal.',
]

function moduleCards(modules) {
  return modules.map((module) => ({
    ...module,
    verificationNote: MODULE_VERIFICATION[module.id],
  }))
}

export function SyllabusMappingPage() {
  const health = useBackendHealth()
  const [state, setState] = useState({ loading: true, overview: null, error: null })
  const [activeView, setActiveView] = useState('modules')

  const loadOverview = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const overview = await api.overview()
      setState({ loading: false, overview, error: null })
    } catch (error) {
      setState({ loading: false, overview: null, error })
    }
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const overview = state.overview
  const modules = useMemo(
    () => moduleCards(overview?.modules?.length ? overview.modules : FALLBACK_MODULES),
    [overview],
  )
  const scope = overview?.scope
  const endpointCount = useMemo(() => {
    const set = new Set()
    modules.forEach((module) => (module.endpoints || []).forEach((endpoint) => set.add(endpoint)))
    return set.size
  }, [modules])

  const healthOk = health.status === 'ok' || health.online === true || health.data?.status === 'ok'

  return (
    <div>
      <PageHeader
        eyebrow="Reference · Curriculum ledger"
        title="Syllabus mapping & verification ledger"
        description="Every linear-algebra module in the syllabus, the page where it is taught, the API endpoint that computes it and the independent check that proves the numbers are right. A module is only as trustworthy as the verification attached to it."
        actions={
          <button type="button" className="btn btn-secondary" onClick={loadOverview} disabled={state.loading}>
            {state.loading ? <Spinner size={14} /> : <RefreshCw size={14} />} Refresh live overview
          </button>
        }
        meta={[
          { label: 'modules', value: modules.length },
          { label: 'unique endpoints', value: endpointCount },
          { label: 'required cases', value: REQUIRED_CASES.length },
          { label: 'source', value: overview ? 'GET /api/overview' : 'static fallback' },
        ]}
      />

      {state.error ? (
        <ErrorBanner
          error={state.error}
          title="Live overview unavailable — showing the bundled syllabus map"
          onRetry={loadOverview}
          className="mb-4"
        />
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Syllabus modules" value={modules.length} hint="all 10 units mapped to working code" tone="accent" small />
        <StatCard label="API surface" value={endpointCount} hint="distinct compute endpoints used" small />
        <StatCard label="Required test cases" value={REQUIRED_CASES.length} hint="each traced to backend tests below" tone="success" small />
        <StatCard
          label="Verification posture"
          value="Independent"
          hint="NumPy reference + residual bounds on every result"
          tone="success"
          mono={false}
          small
        />
      </div>

      {/* Backend banner */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
          overview ? 'border-line/40 bg-bg/25' : 'border-warning/40 bg-warning/[0.05]'
        }`}
      >
        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          {healthOk ? <Server size={13} className="text-success" /> : <AlertTriangle size={13} className="text-warning" />}
          <span>
            {overview
              ? `${overview.service} · v${overview.version} · ${overview.summary?.modules ?? modules.length} modules loaded · ${overview.summary?.templates ?? '—'} templates · ${overview.summary?.saved_structures ?? 0} saved structure(s)`
              : 'The API did not answer. Modules below come from the static fallback; verification claims are still true of the codebase, but live counts are unavailable.'}
          </span>
        </div>
        <Badge tone={overview ? 'success' : 'warning'} dot>
          {overview ? 'live overview' : 'offline fallback'}
        </Badge>
      </div>

      <div className="mt-5 mb-4">
        <SegmentedControl
          ariaLabel="Syllabus views"
          value={activeView}
          onChange={setActiveView}
          options={[
            { id: 'modules', label: 'Modules', icon: BookOpen, badge: modules.length },
            { id: 'cases', label: 'Verification cases', icon: ListChecks, badge: REQUIRED_CASES.length },
            { id: 'solution', label: 'Solution structure', icon: FolderTree },
          ]}
        />
      </div>

      {/* ================================================================== */}
      {/* MODULES                                                            */}
      {/* ================================================================== */}
      {activeView === 'modules' ? (
        <div className="space-y-4">
          {state.loading && !overview ? <LoadingBlock label="Reading the module registry from the backend…" rows={6} /> : null}

          <div className="grid gap-4 lg:grid-cols-2">
            {modules.map((module) => (
              <article key={module.id} className="card flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span className="mono flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent/[0.08] text-[13px] font-medium text-accent">
                    {String(module.id).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[14px] leading-snug font-semibold text-ink">{module.title}</h2>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{module.summary}</p>
                  </div>
                  <ShieldCheck size={15} className="mt-1 shrink-0 text-success/80" aria-hidden="true" />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {(module.pages || []).map((page) => {
                    const route = PAGE_ROUTES[page]
                    return route ? (
                      <Link key={page} to={route} className="chip border-accent/35 bg-accent/[0.07] text-accent transition hover:bg-accent/[0.14]">
                        {page}
                        <ArrowRight size={10} />
                      </Link>
                    ) : (
                      <span key={page} className="chip border-line/45 bg-elevated/35 text-muted">
                        {page}
                      </span>
                    )
                  })}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(module.endpoints || []).map((endpoint) => (
                    <code key={endpoint} className="mono rounded-md border border-line/40 bg-bg/40 px-1.5 py-0.5 text-[10px] text-ink/80">
                      {endpoint}
                    </code>
                  ))}
                </div>

                <div className="mt-3 flex-1 rounded-lg border border-line/30 bg-bg/25 px-3 py-2.5">
                  <p className="eyebrow mb-1 text-[9.5px]">How it is verified</p>
                  <p className="text-[11px] leading-relaxed text-muted">
                    {module.verificationNote || 'The endpoint returns a verification block that is checked independently against NumPy / closed-form values.'}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {/* ================================================================== */}
      {/* VERIFICATION CASES                                                 */}
      {/* ================================================================== */}
      {activeView === 'cases' ? (
        <div className="space-y-4">
          <div className="card p-4">
            <SectionTitle icon={FlaskConical} hint="14 required cases · each implemented in backend pytest and reflected in the UI">
              Test coverage matrix
            </SectionTitle>
            <div className="table-wrap">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Required case</th>
                    <th>What is asserted</th>
                    <th>Engine module</th>
                    <th>Test suite</th>
                  </tr>
                </thead>
                <tbody>
                  {REQUIRED_CASES.map((item) => (
                    <tr key={item.id}>
                      <td className="mono align-top text-muted">{String(item.id).padStart(2, '0')}</td>
                      <td className="align-top font-medium whitespace-nowrap text-ink">{item.name}</td>
                      <td className="align-top text-[11.5px] leading-relaxed text-muted">{item.detail}</td>
                      <td className="mono align-top text-[10.5px] leading-relaxed text-accent/85">{item.backend}</td>
                      <td className="mono align-top text-[10.5px] leading-relaxed text-muted">{item.tests}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              The backend suite is executed with <span className="mono text-ink/85">python -m pytest tests/backend</span> from the repository root. Manual solvers are never
              trusted on their own: Gaussian, Gauss–Jordan, LU, iterative and truss solutions are compared with independent NumPy or SciPy results and with the residual
              ‖Ax − b‖∞. The frontend suite (<span className="mono text-ink/85">npm test</span> in <span className="mono text-ink/85">frontend/</span>) checks that the
              interface only turns a verification badge green when the backend explicitly reports success.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-4">
              <SectionTitle icon={ShieldCheck} hint="the rule the UI follows">
                Verification honesty rule
              </SectionTitle>
              <ul className="space-y-2 text-[11.5px] leading-relaxed text-muted">
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>A badge turns green only when the response contains <span className="mono text-ink/85">verified: true</span> from the backend.</span>
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>Failed checks stay terracotta; unknown or missing verification stays neutral — never green.</span>
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>Failed verification never prints a solution as usable: unconverged iterative runs return no solution.</span>
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>Invalid structures are reported as invalid with explicit issue codes, not as zero forces.</span>
                </li>
              </ul>
            </div>

            <div className="card p-4">
              <SectionTitle icon={Layers} hint="one uniform envelope">
                Verification methods used
              </SectionTitle>
              <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
                {[
                  'Residual substitution ‖Ax − b‖∞ against a relative bound max(10⁻¹², tol·(‖A‖∞‖x‖∞ + ‖b‖∞))',
                  'Independent NumPy reference solutions (np.linalg.solve / lstsq / svd / eig)',
                  'Closed-form hand calculations for 2×2 maps, triangle truss and reciprocal quadratics',
                  'Global static equilibrium ΣFx = ΣFy = ΣM = 0 and per-joint equilibrium',
                  'Eigenpair residuals ‖Av − λv‖₂ and diagonalization P·D·P⁻¹',
                  'Moore–Penrose identities for the SVD pseudo-inverse',
                  'Polynomial root residuals, Vieta sums and r·r′ = 1 pairing',
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card p-4">
              <SectionTitle icon={Database} hint="reproducible evidence">
                Sample data & docs
              </SectionTitle>
              <p className="text-[11.5px] leading-relaxed text-muted">
                JSON payloads in <span className="mono text-ink/85">sample_data/</span> exercise every classification: a determinate triangle, the Warren and
                Pratt bridges, an indeterminate braced square, a four-bar mechanism, an inconsistent loading and an invalid model. They can be posted directly to the
                API with curl or loaded into the Structure Designer.
              </p>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                Written documentation lives in <span className="mono text-ink/85">documentation/</span>: proposal, mathematical model, architecture, this syllabus
                mapping and the testing report. The repository <span className="mono text-ink/85">README.md</span> explains how to run both servers and the test
                suites.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* ================================================================== */}
      {/* SOLUTION STRUCTURE                                                 */}
      {/* ================================================================== */}
      {activeView === 'solution' ? (
        <div className="space-y-4">
          <div className="card p-4">
            <SectionTitle icon={FolderTree} hint="monorepo layout · frontend, backend, tests, sample_data, documentation">
              Project structure
            </SectionTitle>
            <div className="space-y-2.5">
              {PROJECT_TREE.map((row) => (
                <div key={row.path} className="rounded-xl border border-line/35 bg-bg/25 px-3.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono text-[12px] font-medium text-accent">{row.path}</span>
                    <span className="text-[10.5px] text-muted">{row.role}</span>
                  </div>
                  <p className="mono mt-1.5 text-[10.5px] leading-relaxed break-words text-muted">{row.files}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-4">
              <SectionTitle icon={Boxes} hint="one API, one error convention">
                Request lifecycle
              </SectionTitle>
              <ol className="space-y-2">
                {[
                  ['React page', 'Collects input in a validated editor (structure canvas, matrix editor, coefficient chips) and calls a thin wrapper in services/api.js.'],
                  ['FastAPI route', 'Pydantic models validate shapes and numbers. MathError becomes HTTP 422 with {detail: {code, message, details}}; a global handler normalises every failure.'],
                  ['Mathematics engine', 'A pure Python/NumPy module performs the algorithm, records intermediate steps and assembles a verification block from independent checks.'],
                  ['Response', 'The full result object returns to the page: numbers, matrices, steps, teaching notes and verification. Nothing is recomputed in the browser.'],
                  ['UI rendering', 'Reusable primitives render matrices, tables, charts and the verification panel. A green badge appears only when verified === true.'],
                ].map(([title, text], index) => (
                  <li key={title} className="flex gap-3 rounded-lg border border-line/30 bg-bg/30 px-3 py-2.5">
                    <span className="mono mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/[0.08] text-[10px] text-accent">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-medium text-ink/90">{title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-4">
              <div className="card p-4">
                <SectionTitle icon={AlertTriangle} hint="stated openly so the results are never over-read">
                  Scope, assumptions & limitations
                </SectionTitle>
                <p className="text-[11.5px] leading-relaxed text-ink/85">
                  <span className="text-muted">Model: </span>
                  {scope?.model || '2D pin-jointed trusses, method of joints, linear static equilibrium'}
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/85">
                  <span className="text-muted">Sign convention: </span>
                  {scope?.sign_convention || 'Tension positive; reactions are forces of the support on the structure in +x / +y.'}
                </p>
                <ul className="mt-2.5 space-y-1.5">
                  {(scope?.limitations?.length ? scope.limitations : LIMITATIONS).map((item, index) => (
                    <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warning/80" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Disclosure title="Full list of API endpoints" subtitle="grouped by service area" defaultOpen={false} icon={Layers}>
                <div className="grid gap-x-5 gap-y-1.5 text-[11px] sm:grid-cols-2">
                  {[
                    ['Meta', ['GET /api/health', 'GET /api/overview', 'GET /api/templates', 'GET /api/templates/{id}']],
                    ['Structures', ['GET /api/structures', 'POST /api/structures', 'GET /api/structures/{id}', 'PUT /api/structures/{id}', 'DELETE /api/structures/{id}', 'POST /api/structures/{id}/analyze']],
                    ['Trusses & verification', ['POST /api/analyze', 'POST /api/validate', 'POST /api/verify']],
                    ['Vectors & forces', ['POST /api/forces']],
                    ['Linear systems', ['POST /api/solve/gaussian', 'POST /api/solve/gauss-jordan', 'POST /api/solve/lu', 'POST /api/solve/iterative', 'POST /api/solve/compare']],
                    ['Matrix & transforms', ['POST /api/matrix/analyze', 'GET /api/transform/presets', 'POST /api/transform']],
                    ['Eigen & SVD', ['POST /api/eigen', 'POST /api/svd']],
                    ['Polynomials & reciprocal', ['POST /api/polynomial/analyze', 'POST /api/polynomial/form', 'POST /api/polynomial/transform', 'POST /api/reciprocal/recognize', 'POST /api/reciprocal/solve', 'POST /api/reciprocal/closure']],
                  ].map(([group, endpoints]) => (
                    <div key={group}>
                      <p className="label mb-1 text-[9.5px]">{group}</p>
                      {endpoints.map((endpoint) => (
                        <p key={endpoint} className="mono text-[10.5px] leading-relaxed text-muted">
                          {endpoint}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              </Disclosure>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
