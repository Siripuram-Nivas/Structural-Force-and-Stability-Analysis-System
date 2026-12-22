# STRUCTURA sample data

Ready-to-POST payloads that exercise every part of the engine. Structure files are plain
structure definitions (the same JSON shape the frontend saves and the backend stores); the
other files are request bodies for one or more endpoints.

Every sample is executed against the real FastAPI application by
[`validate_samples.py`](validate_samples.py). It uses `fastapi.testclient.TestClient`, so **no
running server is needed**:

```powershell
# from the project root, with backend dependencies installed
python -W ignore sample_data/validate_samples.py
# -> 37/37 sample validations passed.
```

## Structure samples (`POST /api/analyze`, `POST /api/validate`)

| File | What it is | Expected result |
| --- | --- | --- |
| `01_triangle_determinate.json` | 3 nodes, 3 members, pin + roller, 10 kN at the apex | Determinate & stable; `T1 = +10/3`, `T2 = T3 = −5√13/3` kN, `Ry = 5` kN each; all equilibrium checks pass; `POST /api/verify` agrees |
| `02_warren_bridge_multiple_loads.json` | Warren girder, 7 nodes / 11 members, two 20 kN loads | Determinate & stable, verified |
| `03_pratt_truss_wind_load.json` | Pratt truss, 8 nodes / 13 members, three vertical + one horizontal load | Determinate & stable, verified; horizontal thrust goes to the pin only |
| `04_braced_square_indeterminate.json` | Square panel with both diagonals (9 unknowns, 8 equations) | Stable, **indeterminate degree 1**, `unique: false`; minimum-norm representative `X = A⁺B` is verified as a solution, never claimed unique |
| `05_four_bar_mechanism.json` | Square panel without a diagonal, vertical load | **Unstable**, 1 mechanism (`rank(A) = 7 < 2n = 8`); the particular solution happens to satisfy equilibrium and is verified as such, but the structure is not stable |
| `06_mechanism_sway_load_inconsistent.json` | Same mechanism with a horizontal sway load at C | **Inconsistent**: `rank([A|b]) > rank(A)`, no solution, `verification: null` |
| `07_invalid_structure_member_reference.json` | Member 2 points to node 9 | Validation error `MEMBER_INVALID_NODE`; `/api/analyze` → `status: "invalid"`, no solution |
| `08_invalid_structure_disconnected.json` | Two separate triangles | Validation error `DISCONNECTED_STRUCTURE`; `/api/analyze` → `status: "invalid"`, no solution |

> Status precedence is `invalid > inconsistent > unstable > indeterminate > determinate`.

## Payload samples

| File | Endpoint(s) | Expected result |
| --- | --- | --- |
| `09_forces_vector_lab.json` | `POST /api/forces` | Resultant of the polar forces `(−7, −17)` kN, `|R| = 18.3848` kN; the three component vectors span ℝ² (span dimension 2); verification passes |
| `10_linear_system_3x3.json` | `POST /api/solve/{gaussian,gauss-jordan,lu,iterative,compare}` | `A = [[4,−1,0],[−1,4,−1],[0,−1,4]]`, `b = [2,6,2]` → `x = [1,2,1]`. Direct solvers verified; Jacobi converges in 23 iterations, Gauss–Seidel in 12; `compare` reports all five verified |
| `11_linear_system_divergent_iteration.json` | `POST /api/solve/iterative`, `POST /api/solve/compare` | `A = [[1,2],[3,1]]`, `b = [5,10]` → exact solution `[3,1]` from direct methods, but both Jacobi and Gauss–Seidel **diverge** (`status: "diverged"`, `solution: null`, `verified: false`); `compare` overall `verified: false` |
| `12_linear_system_inconsistent.json` | `POST /api/solve/{gaussian,gauss-jordan,lu}` | `x₁ + x₂ = 2`, `x₁ + x₂ = 3` → Gaussian / Gauss–Jordan report `inconsistent` with no solution; LU → 422 `SINGULAR_MATRIX` |
| `13_linear_system_singular.json` | `POST /api/solve/{gaussian,gauss-jordan,lu}` | Singular but consistent → `underdetermined`, `unique: false`, particular solution `[3, 0]`; LU → 422 `SINGULAR_MATRIX` |
| `14_matrix_invertible_2x2.json` | `POST /api/matrix/analyze` | rank 2, det 10, inverse `[[0.3,−0.1],[−0.2,0.4]]` verified against `I` |
| `15_matrix_singular_2x2.json` | `POST /api/matrix/analyze` | rank 1, det 0, invertible `false`, no inverse produced |
| `16_matrix_rank_deficient_3x3.json` | `POST /api/matrix/analyze` | rank 2, det 0, nullity 1 |
| `17_transform_rotation.json` | `POST /api/transform` | 30° rotation of `(10, 0)` → `(8.6603, 5.0000)`; linearity and `F′ = T·F` verified |
| `18_transform_custom_shear.json` | `POST /api/transform` | Shear `[[1, 0.5], [0, 1]]` of `(10, 4)` → `(12, 4)`; verified |
| `19_eigen_symmetric_3x3.json` | `POST /api/eigen` | `λ = 2 − √2, 2, 2 + √2`; symmetric → diagonalizable; eigenpair residuals verified |
| `20_svd_tall_3x2.json` | `POST /api/svd` | rank 2, 7/7 checks pass (reconstruction, orthogonality, singular values, Jacobi cross-check, …) |
| `21_svd_rank1.json` | `POST /api/svd` | rank 1 of 2, nullity 1, `κ = ∞`, all checks still verified |
| `22_polynomial_cubic.json` | `POST /api/polynomial/analyze` | `x³ − 9x² + 23x − 15` → roots 1, 3, 5; factored `(x − 1)(x − 3)(x − 5)`; Vieta verified; **not** reciprocal |
| `23_polynomial_form_from_roots.json` | `POST /api/polynomial/form` | roots `1, 2 ± 3i` → `x³ − 5x² + 17x − 13`, every root re-substituted |
| `24_polynomial_transform.json` | `POST /api/polynomial/transform` | shift `h = 2`: `x³ − 9x² + 23x − 15` → `y³ − 15y² + 71y − 105` (roots 3, 5, 7), verified |
| `25_polynomial_non_reciprocal.json` | `POST /api/reciprocal/{recognize,solve}` | `x³ − 3x + 1`: `is_reciprocal: false`, `kind: null`; solve returns no roots and `verification: null` — no false claim |
| `26_reciprocal_quartic.json` | `POST /api/reciprocal/{recognize,solve}` | `3x⁴ − 16x³ + 26x² − 16x + 3`: palindromic; roots 3, 1/3, 1 (double); residuals and `r·r′ = 1` pairing verified |
| `27_reciprocal_closure_matrix.json` | `POST /api/reciprocal/closure` | `T = [[2,1],[1,2]]` → `p(λ) = λ² − 4λ + 3` → `q(x) = p(x)·x²·p(1/x) = 3x⁴ − 16x³ + 26x² − 16x + 3`, palindromic, root set check passes |

## Trying a sample against a running backend

```powershell
# PowerShell 7
$body = Get-Content sample_data/01_triangle_determinate.json -Raw
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/analyze `
  -ContentType 'application/json' -Body (@{ structure = ($body | ConvertFrom-Json) } | ConvertTo-Json -Depth 10)

# curl
curl -s -X POST http://127.0.0.1:8000/api/analyze -H "Content-Type: application/json" `
  --data-binary "@sample_data/01_triangle_determinate.json"
```

`/api/analyze` expects `{ "structure": <structure> }`; the structure files in this folder **are**
the `<structure>` object, so wrap them as shown above. To store one as a saved project use
`POST /api/structures` with the same structure object as the body.
