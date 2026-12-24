"""STRUCTURA API routes (all mounted under ``/api``)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np
from fastapi import APIRouter, Request, Response, status

from .. import __version__
from ..mathematics.eigenvalues import eigen_analysis
from ..mathematics.exceptions import MathError
from ..mathematics.gaussian import gaussian_elimination
from ..mathematics.gauss_jordan import gauss_jordan
from ..mathematics.iterative_methods import gauss_seidel, jacobi
from ..mathematics.lu_decomposition import lu_solve
from ..mathematics.polynomial import form_polynomial, transform_polynomial
from ..mathematics.reciprocal_equations import recognize_reciprocal, solve_reciprocal
from ..mathematics.structural_solver import analyze_structure, validate_structure
from ..mathematics.svd import analyze_svd
from ..mathematics.transformations import TRANSFORM_PRESETS
from ..models import schemas
from ..services import lab
from ..services.normalize import normalize_structure
from ..services.store import StructureExists, StructureNotFound, StructureStore, StructureStoreError, summarize
from ..services.templates import TEMPLATES, get_template, get_templates
from ..utils.errors import error_response

router = APIRouter()

MODULES = [
    {
        "id": 1,
        "title": "Scalars, Vectors & NumPy",
        "summary": "Resolve forces into components, add vectors, compute resultants and unit directions.",
        "pages": ["Loads & Forces", "Structure Designer"],
        "endpoints": ["POST /api/forces", "POST /api/analyze"],
    },
    {
        "id": 2,
        "title": "Vector Spaces, Basis & Dimension",
        "summary": "Span, linear independence and dimension of load directions; null, row and column spaces of A.",
        "pages": ["Loads & Forces", "Matrix Laboratory"],
        "endpoints": ["POST /api/forces", "POST /api/matrix/analyze"],
    },
    {
        "id": 3,
        "title": "Matrices, Determinants & Inverses",
        "summary": "RREF, determinant by row operations and cofactor expansion, inverse by adjoint and row reduction.",
        "pages": ["Matrix Laboratory"],
        "endpoints": ["POST /api/matrix/analyze"],
    },
    {
        "id": 4,
        "title": "Linear Transformations & Rank–Nullity",
        "summary": "Apply 2×2 transformations to force vectors and verify linearity, rank and nullity.",
        "pages": ["Linear Transformations", "Matrix Laboratory"],
        "endpoints": ["POST /api/transform", "POST /api/matrix/analyze"],
    },
    {
        "id": 5,
        "title": "Systems of Linear Equations",
        "summary": "Gaussian elimination, Gauss–Jordan, LU decomposition and Jacobi / Gauss–Seidel with verification.",
        "pages": ["Equation Solver", "Results & Reports"],
        "endpoints": ["POST /api/solve/gaussian", "POST /api/solve/gauss-jordan", "POST /api/solve/lu", "POST /api/solve/iterative", "POST /api/solve/compare"],
    },
    {
        "id": 6,
        "title": "Eigenvalues & Eigenvectors",
        "summary": "Characteristic equation, eigenspaces, multiplicities, diagonalization and stiffness-spectrum interpretation.",
        "pages": ["Eigenvalue Analysis"],
        "endpoints": ["POST /api/eigen"],
    },
    {
        "id": 7,
        "title": "Theory of Equations: Roots & Vieta",
        "summary": "Roots, rational root test, surds, Vieta's formulas and roots in AP / GP / HP.",
        "pages": ["Polynomial Analysis"],
        "endpoints": ["POST /api/polynomial/analyze"],
    },
    {
        "id": 8,
        "title": "Formation & Transformation of Equations",
        "summary": "Build an equation from its roots and shift, scale, negate or reciprocate the roots.",
        "pages": ["Polynomial Analysis"],
        "endpoints": ["POST /api/polynomial/form", "POST /api/polynomial/transform"],
    },
    {
        "id": 9,
        "title": "Reciprocal Equations",
        "summary": "Recognise palindromic / anti-palindromic equations, factor them and solve by u = x + 1/x substitution.",
        "pages": ["Reciprocal Equations"],
        "endpoints": ["POST /api/reciprocal/recognize", "POST /api/reciprocal/solve", "POST /api/reciprocal/closure"],
    },
    {
        "id": 10,
        "title": "Singular Value Decomposition",
        "summary": "Compute A = UΣVᵀ, rank, pseudo-inverse, four subspaces, low-rank approximation and a manual Jacobi cross-check.",
        "pages": ["SVD Studio"],
        "endpoints": ["POST /api/svd"],
    },
]

SOLVER_DESCRIPTIONS = {
    "gaussian": "Gaussian elimination with partial pivoting (forward elimination + back substitution).",
    "gauss-jordan": "Gauss–Jordan elimination to reduced row echelon form (RREF).",
    "lu": "Doolittle LU decomposition with partial pivoting: PA = LU, Ly = Pb, Ux = y.",
    "jacobi": "Jacobi iteration (simultaneous updates).",
    "gauss-seidel": "Gauss–Seidel iteration (immediate use of updated components).",
}


# --------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------
def _store(request: Request) -> StructureStore:
    return request.app.state.store


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _not_found(structure_id: str) -> Any:
    return error_response(
        404,
        "STRUCTURE_NOT_FOUND",
        f"Structure '{structure_id}' was not found in the saved projects.",
        {"id": structure_id},
    )


def _check_query_tol(value: float, name: str) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise MathError(f"{name} must be a real number.", "INVALID_TOLERANCE") from None
    if not np.isfinite(number) or number <= 0 or number > 1:
        raise MathError(f"{name} must lie in (0, 1].", "INVALID_TOLERANCE", {"field": name, "value": value})
    return number


def _error_dict(exc: MathError) -> dict[str, Any]:
    return {"code": exc.code, "message": exc.message, "details": exc.details}


# --------------------------------------------------------------------------------------
# Health / overview
# --------------------------------------------------------------------------------------
@router.get("/health", tags=["system"])
def health() -> dict[str, Any]:
    """Liveness probe with version and module count.

    Never fails with HTTP 500: every value here is computed locally and the
    response is wrapped so a transient problem can never break the probe.
    """
    try:
        return {
            "status": "ok",
            "service": "STRUCTURA API",
            "version": __version__,
            "time": _now(),
            "modules_loaded": len(MODULES),
            "docs": "/docs",
        }
    except Exception as exc:  # pragma: no cover - defensive; health must stay up
        return {
            "status": "degraded",
            "service": "STRUCTURA API",
            "version": __version__,
            "time": _now(),
            "modules_loaded": 0,
            "docs": "/docs",
            "error": str(exc),
        }


@router.get("/overview", tags=["system"])
def overview(request: Request) -> dict[str, Any]:
    """Dashboard data: counts, saved-projects summary, templates and syllabus modules."""
    store = _store(request)
    saved = store.list()
    return {
        "service": "STRUCTURA — Structural Force and Stability Analysis System",
        "version": __version__,
        "summary": {
            "saved_structures": len(saved),
            "templates": len(TEMPLATES),
            "modules": len(MODULES),
            "recent_structures": saved[:5],
        },
        "templates": [summarize({**template, "createdAt": None, "updatedAt": None}) for template in TEMPLATES],
        "modules": MODULES,
        "scope": {
            "model": "2D pin-jointed trusses, method of joints, linear static equilibrium",
            "sign_convention": "Tension positive; reactions are forces of the support on the structure in +x / +y.",
            "limitations": [
                "Small displacements, no bending moments or shear in members, no buckling or yielding.",
                "Loads act at joints only (no member loads); supports are ideal pins or rollers.",
                "The stiffness matrix assumes axial-only linear elastic members and is used only for the eigenvalue laboratory.",
            ],
        },
    }


# --------------------------------------------------------------------------------------
# Templates
# --------------------------------------------------------------------------------------
@router.get("/templates", tags=["structures"])
def list_templates() -> dict[str, Any]:
    """Built-in teaching templates with notes on what each one demonstrates."""
    templates = get_templates()
    return {"templates": templates, "count": len(templates)}


@router.get("/templates/{template_id}", tags=["structures"])
def read_template(template_id: str) -> Any:
    template = get_template(template_id)
    if template is None:
        return error_response(
            404,
            "TEMPLATE_NOT_FOUND",
            f"Template '{template_id}' does not exist. Available: " + ", ".join(t["id"] for t in TEMPLATES) + ".",
            {"id": template_id},
        )
    return template


# --------------------------------------------------------------------------------------
# Saved structures (projects)
# --------------------------------------------------------------------------------------
@router.get("/structures", tags=["structures"])
def list_structures(request: Request) -> dict[str, Any]:
    """Saved structures (summaries, most recently updated first)."""
    items = _store(request).list()
    return {"structures": items, "count": len(items)}


@router.post("/structures", status_code=status.HTTP_201_CREATED, tags=["structures"])
def create_structure(payload: schemas.StructureInput, request: Request) -> Any:
    """Save a new structure project.  A free ``id`` may be supplied; otherwise one is generated."""
    try:
        record = _store(request).create(payload)
    except StructureExists as exc:
        return error_response(409, "STRUCTURE_EXISTS", str(exc), {"id": exc.structure_id})
    except StructureStoreError as exc:
        return error_response(422, "INVALID_STRUCTURE_ID", str(exc))
    return record


@router.get("/structures/{structure_id}", tags=["structures"])
def read_structure(structure_id: str, request: Request) -> Any:
    try:
        return _store(request).get(structure_id)
    except StructureNotFound:
        return _not_found(structure_id)


@router.put("/structures/{structure_id}", tags=["structures"])
def update_structure(structure_id: str, payload: schemas.StructureUpdate, request: Request) -> Any:
    try:
        return _store(request).update(structure_id, payload)
    except StructureNotFound:
        return _not_found(structure_id)
    except StructureStoreError as exc:
        return error_response(422, "INVALID_STRUCTURE", str(exc))


@router.delete("/structures/{structure_id}", tags=["structures"])
def delete_structure(structure_id: str, request: Request) -> Any:
    try:
        _store(request).delete(structure_id)
    except StructureNotFound:
        return _not_found(structure_id)
    return {"deleted": True, "id": structure_id}


@router.post("/structures/{structure_id}/analyze", tags=["structures"])
def analyze_saved_structure(
    structure_id: str,
    request: Request,
    tol: float = 1e-9,
    verify_tol: float = 1e-8,
) -> Any:
    """Analyse a saved project directly from the store."""
    tol = _check_query_tol(tol, "tol")
    verify_tol = _check_query_tol(verify_tol, "verify_tol")
    try:
        structure = _store(request).get(structure_id)
    except StructureNotFound:
        return _not_found(structure_id)
    return analyze_structure(normalize_structure(structure), tol=tol, verify_tol=verify_tol)


# --------------------------------------------------------------------------------------
# Forces & structure analysis
# --------------------------------------------------------------------------------------
@router.post("/forces", tags=["structures"])
def forces(payload: schemas.ForceRequest) -> dict[str, Any]:
    """Decompose loads / forces, compute the resultant and analyse load-direction span."""
    return lab.force_lab(payload.model_dump())


@router.post("/validate", tags=["structures"])
def validate(payload: schemas.ValidateRequest) -> dict[str, Any]:
    """Validate a structure definition without solving it."""
    structure = normalize_structure(payload.structure)
    return validate_structure(structure)


@router.post("/analyze", tags=["structures"])
def analyze(payload: schemas.AnalyzeRequest) -> dict[str, Any]:
    """Complete static analysis: A X = B, classification, unique/min-norm solution, verification."""
    structure = normalize_structure(payload.structure)
    return analyze_structure(structure, tol=payload.tol, verify_tol=payload.verify_tol)


# --------------------------------------------------------------------------------------
# Linear system solvers
# --------------------------------------------------------------------------------------
@router.post("/solve/gaussian", tags=["linear systems"])
def solve_gaussian(payload: schemas.GaussianRequest) -> dict[str, Any]:
    """Gaussian elimination with partial pivoting and full step trace."""
    return gaussian_elimination(payload.A, payload.b, tol=payload.tol, verify_tol=payload.verify_tol)


@router.post("/solve/gauss-jordan", tags=["linear systems"])
def solve_gauss_jordan(payload: schemas.GaussJordanRequest) -> dict[str, Any]:
    """Gauss–Jordan elimination to RREF with full step trace."""
    return gauss_jordan(payload.A, payload.b, tol=payload.tol, verify_tol=payload.verify_tol)


@router.post("/solve/lu", tags=["linear systems"])
def solve_lu(payload: schemas.LURequest) -> dict[str, Any]:
    """LU decomposition (Doolittle, partial pivoting) and forward/back substitution."""
    return lu_solve(payload.A, payload.b, tol=payload.tol, verify_tol=payload.verify_tol)


@router.post("/solve/iterative", tags=["linear systems"])
def solve_iterative(payload: schemas.IterativeRequest) -> dict[str, Any]:
    """Jacobi and/or Gauss–Seidel iteration with convergence diagnostics.

    For a non-square system (for example the equilibrium matrix of an
    indeterminate truss) set ``normal_equations = true`` to solve the square
    normal-equations system ``AᵀA x = Aᵀb`` instead.
    """
    A = np.array(payload.A, dtype=float)
    b = np.array(payload.b, dtype=float)
    if A.ndim != 2 or A.shape[0] != b.size:
        raise MathError(
            f"Dimension mismatch: A has shape {A.shape} but b has {b.size} entries (expected {A.shape[0]} if A has {A.shape[0]} rows).",
            "DIMENSION_MISMATCH",
        )
    used_normal_equations = bool(payload.normal_equations)
    effective_A, effective_b = A, b
    if used_normal_equations:
        effective_A = A.T @ A
        effective_b = A.T @ b

    results: dict[str, Any] = {}
    x0 = payload.x0
    if payload.method in ("jacobi", "both"):
        results["jacobi"] = jacobi(
            effective_A,
            effective_b,
            tol=payload.tol,
            max_iter=payload.max_iter,
            x0=x0,
            verify_tol=payload.verify_tol,
        )
    if payload.method in ("gauss-seidel", "both"):
        results["gauss_seidel"] = gauss_seidel(
            effective_A,
            effective_b,
            tol=payload.tol,
            max_iter=payload.max_iter,
            x0=x0,
            verify_tol=payload.verify_tol,
        )

    comparison: list[dict[str, Any]] = []
    for key, result in results.items():
        comparison.append(
            {
                "method": key,
                "method_name": result["method_name"],
                "kind": "iterative",
                "status": result["status"],
                "converged": result["converged"],
                "iterations": result["iterations"],
                "solution": result["solution"],
                "residual_inf": result["residual_inf"],
                "spectral_radius": result["spectral_radius"],
                "verified": result["verified"],
            }
        )
    verified = all(result["verification"] is not None and bool(result["verification"]["verified"]) for result in results.values())
    return {
        "method": payload.method,
        "results": results,
        "comparison": comparison,
        "effective_system": {
            "A": [[float(v) for v in row] for row in effective_A],
            "b": [float(v) for v in effective_b],
            "normal_equations": used_normal_equations,
            "original_shape": {"rows": int(A.shape[0]), "cols": int(A.shape[1])},
        },
        "tolerance": payload.tol,
        "max_iter": payload.max_iter,
        "verification": {
            "verified": bool(verified and len(results) > 0),
            "status": "verified" if (verified and results) else "failed",
            "note": (
                "Every requested method converged and passed residual + NumPy verification."
                if verified and results
                else "At least one requested method did not converge or failed verification; no solution should be trusted."
            ),
        },
        "descriptions": {key: SOLVER_DESCRIPTIONS[key] for key in ("jacobi", "gauss-seidel")},
    }


def _compact_gaussian(result: dict[str, Any], kind: str) -> dict[str, Any]:
    verification = result.get("verification")
    return {
        "method": kind,
        "method_name": result["algorithm"]["name"],
        "kind": "direct",
        "status": result["status"],
        "unique": result.get("unique", False),
        "solution": result.get("solution"),
        "residual_inf": (result.get("residual") or {}).get("norm_inf"),
        "iterations": None,
        "verified": bool(verification["verified"]) if verification else False,
        "verification_status": verification["status"] if verification else "not_applicable",
        "rank": result.get("rank"),
        "message": result.get("message", ""),
    }


@router.post("/solve/compare", tags=["linear systems"])
def solve_compare(payload: schemas.CompareRequest) -> dict[str, Any]:
    """Run every solver on the same system and tabulate status, iterations, residuals and verification."""
    entries: list[dict[str, Any]] = []
    errors: dict[str, Any] = {}

    gaussian_result: dict[str, Any] | None = None
    for key, runner in (("gaussian", gaussian_elimination), ("gauss-jordan", gauss_jordan)):
        try:
            result = runner(payload.A, payload.b, tol=payload.tol, verify_tol=payload.verify_tol)
            if key == "gaussian":
                gaussian_result = result
            entries.append(_compact_gaussian(result, key))
        except MathError as exc:
            errors[key] = _error_dict(exc)
            entries.append({"method": key, "method_name": SOLVER_DESCRIPTIONS[key], "kind": "direct", "status": "error", "solution": None, "verified": False, "error": errors[key], "message": exc.message})
    try:
        lu_result = lu_solve(payload.A, payload.b, tol=payload.tol, verify_tol=payload.verify_tol)
        residual = lu_result.get("residual") or {}
        entries.append(
            {
                "method": "lu",
                "method_name": lu_result["algorithm"]["name"],
                "kind": "direct",
                "status": lu_result["status"],
                "unique": True,
                "solution": lu_result.get("solution"),
                "residual_inf": residual.get("norm_inf"),
                "iterations": None,
                "verified": bool(lu_result.get("verified")),
                "verification_status": lu_result["verification"]["status"] if lu_result.get("verification") else "failed",
                "rank": None,
                "message": lu_result.get("message", ""),
            }
        )
    except MathError as exc:
        errors["lu"] = _error_dict(exc)
        entries.append({"method": "lu", "method_name": SOLVER_DESCRIPTIONS["lu"], "kind": "direct", "status": "error", "solution": None, "verified": False, "error": errors["lu"], "message": exc.message})

    A = np.array(payload.A, dtype=float)
    b = np.array(payload.b, dtype=float)
    for key, runner in (("jacobi", jacobi), ("gauss_seidel", gauss_seidel)):
        try:
            result = runner(A, b, tol=payload.iterative_tol, max_iter=payload.max_iter, verify_tol=payload.verify_tol)
            entries.append(
                {
                    "method": key,
                    "method_name": result["method_name"],
                    "kind": "iterative",
                    "status": result["status"],
                    "converged": result["converged"],
                    "unique": bool(result["converged"]),
                    "solution": result["solution"],
                    "residual_inf": result["residual_inf"],
                    "iterations": result["iterations"],
                    "spectral_radius": result["spectral_radius"],
                    "diagonally_dominant": result["criteria"]["strictly_diagonally_dominant"],
                    "verified": result["verified"],
                    "verification_status": result["verification"]["status"] if result["verification"] else "not_converged",
                    "message": result["message"],
                    "history": result["history"],
                }
            )
        except MathError as exc:
            errors[key] = _error_dict(exc)
            description = SOLVER_DESCRIPTIONS.get(key.replace("_", "-"), key)
            entries.append({"method": key, "method_name": description, "kind": "iterative", "status": "error", "solution": None, "verified": False, "error": errors[key], "message": exc.message})

    # Agreement between every verified solver and the Gaussian reference (when unique).
    reference_solution = gaussian_result.get("solution") if gaussian_result else None
    gaussian_unique = bool(gaussian_result and gaussian_result.get("unique"))
    if reference_solution is not None and gaussian_unique:
        reference = np.array(reference_solution, dtype=float)
        for entry in entries:
            if entry.get("solution") is not None and entry["method"] != "gaussian":
                difference = float(np.max(np.abs(np.array(entry["solution"], dtype=float) - reference)))
                entry["difference_vs_gaussian"] = difference
                entry["agrees_with_gaussian"] = bool(difference <= 1e-6 * max(1.0, float(np.max(np.abs(reference)))))
            elif entry.get("solution") is not None:
                entry["difference_vs_gaussian"] = 0.0
                entry["agrees_with_gaussian"] = True
            else:
                entry["agrees_with_gaussian"] = False

    all_verified = all(bool(entry.get("verified")) for entry in entries) and len(entries) == 5
    return {
        "shape": {"rows": int(A.shape[0]), "cols": int(A.shape[1])},
        "tolerance": {"direct": payload.tol, "iterative": payload.iterative_tol, "verification": payload.verify_tol},
        "max_iter": payload.max_iter,
        "entries": entries,
        "errors": errors,
        "verification": {
            "verified": bool(all_verified),
            "status": "verified" if all_verified else "failed",
            "note": (
                "All five methods produced solutions that passed residual and NumPy verification and agree with each other."
                if all_verified
                else "Not every method produced a verified solution (singular matrix, non-convergence, inconsistent system or rank deficiency). Inspect each row before trusting a result."
            ),
        },
        "descriptions": SOLVER_DESCRIPTIONS,
    }


# --------------------------------------------------------------------------------------
# Matrix laboratory
# --------------------------------------------------------------------------------------
@router.post("/matrix/analyze", tags=["matrices"])
def matrix_analyze(payload: schemas.MatrixRequest) -> dict[str, Any]:
    """RREF trace, determinant, inverse, rank–nullity and the four fundamental subspaces."""
    return lab.matrix_lab(payload.A, tol=payload.tol)


# --------------------------------------------------------------------------------------
# Linear transformations (Module 4)
# --------------------------------------------------------------------------------------
@router.get("/transform/presets", tags=["transformations"])
def transform_presets() -> dict[str, Any]:
    return {"presets": TRANSFORM_PRESETS, "count": len(TRANSFORM_PRESETS)}


@router.post("/transform", tags=["transformations"])
def transform(payload: schemas.TransformRequest) -> dict[str, Any]:
    """Build the 2×2 transformation T, apply it to a force and verify linearity."""
    return lab.transform_lab(
        preset=payload.preset,
        params=payload.params,
        matrix=payload.matrix,
        force=(payload.force.fx, payload.force.fy),
    )


# --------------------------------------------------------------------------------------
# Eigenvalues (Module 6)
# --------------------------------------------------------------------------------------
@router.post("/eigen", tags=["eigen"])
def eigen(payload: schemas.EigenRequest) -> dict[str, Any]:
    """Eigen-analysis of A, AᵀA (source='gram') or the reduced truss stiffness K_ff (source='stiffness')."""
    structure = payload.structure.model_dump() if payload.structure is not None else None
    return lab.eigen_lab(
        matrix=payload.matrix,
        source=payload.source,
        structure=structure,
        tol=payload.tol,
        verify_tol=payload.verify_tol,
        include_diagonalization=payload.include_diagonalization,
        with_power_iteration=payload.with_power_iteration,
    )


# --------------------------------------------------------------------------------------
# SVD (Module 10)
# --------------------------------------------------------------------------------------
@router.post("/svd", tags=["svd"])
def svd(payload: schemas.SvdRequest) -> dict[str, Any]:
    """Singular value decomposition with reconstruction, pseudo-inverse, low-rank and Jacobi checks."""
    return analyze_svd(payload.matrix, verify_tol=payload.verify_tol, run_jacobi=payload.run_jacobi)


# --------------------------------------------------------------------------------------
# Independent verification
# --------------------------------------------------------------------------------------
@router.post("/verify", tags=["verification"])
def verify(payload: schemas.VerifyRequest) -> dict[str, Any]:
    """Re-verify a solution, eigenpair, structure analysis or SVD independently."""
    return lab.verify_lab(payload.model_dump())


# --------------------------------------------------------------------------------------
# Polynomials (Modules 7 & 8)
# --------------------------------------------------------------------------------------
@router.post("/polynomial/analyze", tags=["polynomials"])
def polynomial_analyze(payload: schemas.PolynomialRequest) -> dict[str, Any]:
    """Roots, rational root test, surd forms, Vieta, AP/GP/HP patterns and reciprocal recognition."""
    return lab.polynomial_lab(payload.coeffs, variable=payload.variable, tol=payload.tol)


@router.post("/polynomial/form", tags=["polynomials"])
def polynomial_form(payload: schemas.FormPolynomialRequest) -> dict[str, Any]:
    """Form Π(x − rᵢ) from roots; non-real roots must be closed under conjugation."""
    return form_polynomial([root.model_dump() if hasattr(root, "model_dump") else root for root in payload.roots])


@router.post("/polynomial/transform", tags=["polynomials"])
def polynomial_transform(payload: schemas.TransformPolynomialRequest) -> dict[str, Any]:
    """Shift, scale, negate or reciprocate the roots and verify the transformed equation."""
    return transform_polynomial(payload.coeffs, payload.operation, payload.value)


# --------------------------------------------------------------------------------------
# Reciprocal equations (Module 9)
# --------------------------------------------------------------------------------------
@router.post("/reciprocal/recognize", tags=["polynomials"])
def reciprocal_recognize(payload: schemas.ReciprocalRequest) -> dict[str, Any]:
    """Recognise palindromic / anti-palindromic structure (never claims a non-reciprocal polynomial is reciprocal)."""
    return recognize_reciprocal(payload.coeffs)


@router.post("/reciprocal/solve", tags=["polynomials"])
def reciprocal_solve(payload: schemas.ReciprocalRequest) -> dict[str, Any]:
    """Solve a reciprocal equation by factoring ±1 roots and substituting u = x + 1/x."""
    return solve_reciprocal(payload.coeffs)


@router.post("/reciprocal/closure", tags=["polynomials"])
def reciprocal_closure(payload: schemas.ReciprocalClosureRequest) -> dict[str, Any]:
    """Build the reciprocal closure q(x) = p(x)·xⁿ·p(1/x) and solve it.

    Supply ``coeffs`` for an explicit p, or a 2×2 ``matrix`` T whose
    characteristic polynomial p(λ) = det(λI − T) is used as p.
    """
    if payload.coeffs is None and payload.matrix is None:
        raise MathError("Provide 'coeffs' or a 2×2 'matrix' to build a reciprocal closure.", "MISSING_FIELD")
    return lab.reciprocal_closure_lab(coeffs=payload.coeffs, matrix=payload.matrix)
