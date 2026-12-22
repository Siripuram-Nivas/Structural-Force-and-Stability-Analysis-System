"""Orchestration for the interactive laboratories (matrix, forces, eigen, SVD, verify).

The heavy mathematical work lives in ``app.mathematics``.  The functions here
only combine engine calls into API-shaped payloads and add the explanatory
"connection" blocks that link the syllabus modules together (for example the
SVD link ``λ(AᵀA) = σ²(A)`` or the reciprocal closure of a 2×2 characteristic
polynomial).
"""

from __future__ import annotations

from typing import Any, Mapping, Sequence

import numpy as np

from ..mathematics.eigenvalues import characteristic_polynomial, eigen_analysis, to_complex
from ..mathematics.exceptions import MathError
from ..mathematics.matrices import (
    adjugate,
    as_matrix,
    check_square,
    determinant_by_cofactors,
    inverse,
    matrix_properties,
    rref_steps,
    spaces_summary,
)
from ..mathematics.polynomial import analyze_polynomial
from ..mathematics.reciprocal_equations import recognize_reciprocal, reciprocal_closure, solve_reciprocal
from ..mathematics.structural_solver import analyze_structure, assemble_stiffness
from ..mathematics.svd import analyze_svd
from ..mathematics.transformations import analyze_transformation, build_transformation
from ..mathematics.verification import verify_eigenpairs, verify_linear_solution
from ..mathematics.vectors import (
    components_to_polar,
    decompose_load,
    direction_space,
    force_components,
    loads_resultant,
    vector_add,
)
from .normalize import normalize_structure

__all__ = [
    "force_lab",
    "matrix_lab",
    "transform_lab",
    "eigen_lab",
    "verify_lab",
    "polynomial_lab",
    "reciprocal_closure_lab",
]


def _clean(value: Any, digits: int = 10) -> float:
    number = float(value)
    if abs(number) < 5e-13:
        return 0.0
    return 0.0 if round(number, digits) == 0 else round(number, digits)


def _list(matrix: np.ndarray, digits: int = 10) -> list[list[float]]:
    return [[_clean(v, digits) for v in row] for row in matrix]


def _vec(vector: np.ndarray, digits: int = 10) -> list[float]:
    return [_clean(v, digits) for v in vector]


def _require(payload: Mapping[str, Any], key: str, kind: str) -> Any:
    value = payload.get(key)
    if value is None:
        raise MathError(f"The '{kind}' verification requires '{key}'.", "MISSING_FIELD", {"field": key, "kind": kind})
    return value


# --------------------------------------------------------------------------------------
# Module 1 & 2 — forces, loads, direction space
# --------------------------------------------------------------------------------------
def force_lab(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Decompose loads and forces, compute resultants and analyse a direction space."""
    loads_in: Sequence[Mapping[str, Any]] = payload.get("loads") or []
    forces_in: Sequence[Mapping[str, Any]] = payload.get("forces") or []
    vectors_in: Sequence[Mapping[str, Any]] = payload.get("vectors") or []

    decomposed_loads = [decompose_load(dict(load)) for load in loads_in]
    for index, item in enumerate(decomposed_loads):
        if item["id"] is None:
            item["id"] = index + 1
    loads_sum = loads_resultant(decomposed_loads)

    decomposed_forces: list[dict[str, Any]] = []
    for index, force in enumerate(forces_in):
        magnitude = force.get("magnitude")
        angle = force.get("angle_deg")
        comp = force_components(magnitude, angle)
        polar = components_to_polar(comp["fx"], comp["fy"])
        fx = 0.0 if abs(comp["fx"]) < 1e-12 * max(float(magnitude), 1.0) else comp["fx"]
        fy = 0.0 if abs(comp["fy"]) < 1e-12 * max(float(magnitude), 1.0) else comp["fy"]
        decomposed_forces.append(
            {
                "id": index + 1,
                "label": force.get("label"),
                "magnitude": float(magnitude),
                "angle_deg": float(angle),
                "fx": _clean(fx, 12),
                "fy": _clean(fy, 12),
                "direction": polar["label"],
                "quadrant": polar["quadrant"],
                "arrow": polar["arrow"],
            }
        )
    forces_sum = loads_resultant(decomposed_forces) if decomposed_forces else None

    vector_rows: list[dict[str, Any]] = []
    raw_vectors: list[list[float]] = []
    total = np.zeros(2)
    for index, vector in enumerate(vectors_in):
        fx, fy = float(vector.get("fx", 0.0)), float(vector.get("fy", 0.0))
        polar = components_to_polar(fx, fy)
        total = total + np.array([fx, fy])
        raw_vectors.append([fx, fy])
        vector_rows.append(
            {
                "id": index + 1,
                "fx": _clean(fx, 12),
                "fy": _clean(fy, 12),
                "magnitude": _clean(polar["magnitude"], 12),
                "angle_deg": _clean(polar["angle_deg"], 10),
                "direction": polar["label"],
                "quadrant": polar["quadrant"],
                "arrow": polar["arrow"],
            }
        )
    space = direction_space(raw_vectors) if raw_vectors else None
    if space is not None:
        # Round the unit direction vectors for display.
        space = {
            **space,
            "vectors": [[_clean(v[0], 10), _clean(v[1], 10)] for v in space["vectors"]],
            "basis": [[_clean(v[0], 10), _clean(v[1], 10)] for v in space["basis"]],
        }

    checks: list[dict[str, Any]] = []
    # Independent check: the resultant magnitude must equal |Σ F| computed from components.
    if decomposed_loads:
        fx_sum = sum(item["fx"] for item in decomposed_loads)
        fy_sum = sum(item["fy"] for item in decomposed_loads)
        recombined = float(np.hypot(fx_sum, fy_sum))
        error = abs(recombined - loads_sum["magnitude"])
        checks.append(
            {
                "name": "Resultant magnitude = |Σ F| from components",
                "value": float(error),
                "bound": 1e-9 * max(1.0, loads_sum["magnitude"]),
                "passed": bool(error <= 1e-9 * max(1.0, loads_sum["magnitude"])),
                "detail": "The polar resultant (magnitude, angle) was recomputed from ΣFx and ΣFy; atan2 is used to recover the angle.",
            }
        )
        # Check each load's components against its polar data.
        worst = 0.0
        for item in decomposed_loads:
            recomputed = force_components(item["magnitude"], item["angle_deg"])
            worst = max(worst, abs(recomputed["fx"] - item["fx"]), abs(recomputed["fy"] - item["fy"]))
        checks.append(
            {
                "name": "Polar → rectangular round trip Fx = F cos θ, Fy = F sin θ",
                "value": float(worst),
                "bound": 1e-12 * max(1.0, max((item["magnitude"] for item in decomposed_loads), default=1.0)),
                "passed": bool(worst <= 1e-12 * max(1.0, max((item["magnitude"] for item in decomposed_loads), default=1.0))),
                "detail": "Each decomposed load was re-evaluated from (magnitude, angle).",
            }
        )
    if decomposed_forces:
        fx_sum = sum(item["fx"] for item in decomposed_forces)
        fy_sum = sum(item["fy"] for item in decomposed_forces)
        recombined = float(np.hypot(fx_sum, fy_sum))
        error = abs(recombined - forces_sum["magnitude"])
        checks.append(
            {
                "name": "Force resultant magnitude = |Σ F| from components",
                "value": float(error),
                "bound": 1e-9 * max(1.0, forces_sum["magnitude"]),
                "passed": bool(error <= 1e-9 * max(1.0, forces_sum["magnitude"])),
                "detail": "The polar resultant of the force list was recomputed from ΣFx and ΣFy.",
            }
        )
        worst = 0.0
        for item in decomposed_forces:
            recomputed = force_components(item["magnitude"], item["angle_deg"])
            worst = max(worst, abs(recomputed["fx"] - item["fx"]), abs(recomputed["fy"] - item["fy"]))
        scale = max(1.0, max((item["magnitude"] for item in decomposed_forces), default=1.0))
        checks.append(
            {
                "name": "Polar → rectangular round trip for forces (Fx = F cos θ, Fy = F sin θ)",
                "value": float(worst),
                "bound": 1e-12 * scale,
                "passed": bool(worst <= 1e-12 * scale),
                "detail": "Each polar force was re-evaluated from (magnitude, angle).",
            }
        )
    return {
        "loads": [
            {
                **item,
                "fx": _clean(item["fx"], 12),
                "fy": _clean(item["fy"], 12),
            }
            for item in decomposed_loads
        ],
        "loads_resultant": {**loads_sum, "fx": _clean(loads_sum["fx"], 12), "fy": _clean(loads_sum["fy"], 12)},
        "forces": decomposed_forces,
        "forces_resultant": forces_sum,
        "vectors": vector_rows,
        "vector_sum": components_to_polar(float(total[0]), float(total[1])),
        "direction_space": space,
        "verification": {
            "verified": all(check["passed"] for check in checks) if checks else True,
            "applicable": bool(checks),
            "checks": checks,
            "note": (
                "No loads or forces were supplied; nothing to verify."
                if not checks
                else "Resultant and component decomposition were independently recomputed."
            ),
        },
        "definitions": {
            "components": "Fx = F·cos θ,  Fy = F·sin θ  (θ counter-clockwise from +x, degrees)",
            "resultant": "R = Σ Fᵢ = (Σ Fx, Σ Fy);  |R| = √(Rx² + Ry²),  θ_R = atan2(Ry, Rx)",
            "direction_space": "Span of the load directions. In ℝ² the span is {0} (no load), a line (all directions parallel) or all of ℝ² (two non-parallel directions).",
        },
    }


# --------------------------------------------------------------------------------------
# Module 3 & 4 — matrix laboratory
# --------------------------------------------------------------------------------------
def matrix_lab(A: Any, tol: float = 1e-9) -> dict[str, Any]:
    """Determinant (row reduction + cofactors), RREF trace, inverse, and the four subspaces."""
    M = as_matrix(A, "A").astype(float)
    rows, cols = M.shape
    props = matrix_properties(M, tol=tol)
    steps = rref_steps(M, tol=tol)
    spaces = spaces_summary(M, tol=tol)

    cofactor = None
    adj = None
    elimination_inverse: dict[str, Any] | None = None
    if rows == cols:
        if rows <= 6:
            cofactor = determinant_by_cofactors(M)
            adj = adjugate(M, tol=tol)
        try:
            inv = inverse(M, tol=tol)
            residual = float(np.max(np.abs(M @ inv - np.eye(rows)))) if rows else 0.0
            elimination_inverse = {
                "matrix": _list(inv),
                "identity_residual": residual,
                "verified": bool(residual <= max(1e-9, 1e-8 * max(1.0, float(np.max(np.abs(M)))) ** max(rows, 1) * max(1.0, float(np.max(np.abs(inv)))))),
                "method": "Row reduction on [A | I] → [I | A⁻¹]",
            }
        except MathError as exc:
            elimination_inverse = {"matrix": None, "verified": False, "reason": exc.message, "code": exc.code}

    numpy_det = float(np.linalg.det(M)) if rows == cols else None
    checks: list[dict[str, Any]] = []
    if rows == cols:
        det = float(props["determinant"]) if props["determinant"] is not None else 0.0
        det_error = abs(det - numpy_det) if numpy_det is not None else 0.0
        det_bound = 1e-8 * max(1.0, abs(numpy_det or 0.0))
        checks.append(
            {
                "name": "det(A): row reduction vs numpy.linalg.det",
                "value": float(det_error),
                "bound": det_bound,
                "passed": bool(det_error <= det_bound),
                "detail": f"Row-reduction determinant {det:.10g}, NumPy reference {numpy_det:.10g}.",
            }
        )
        if cofactor is not None:
            checks.append(
                {
                    "name": "det(A): cofactor expansion vs row reduction",
                    "value": float(abs(cofactor["value"] - det)),
                    "bound": 1e-8 * max(1.0, abs(det)),
                    "passed": bool(abs(cofactor["value"] - det) <= 1e-8 * max(1.0, abs(det))),
                    "detail": f"Cofactor expansion gives {cofactor['value']:.10g}; row reduction gives {det:.10g}.",
                }
            )
        if adj is not None:
            if adj["inverse"] is not None and elimination_inverse and elimination_inverse.get("matrix") is not None:
                difference = float(np.max(np.abs(np.array(adj["inverse"]) - np.array(elimination_inverse["matrix"]))))
                scale = max(1.0, float(np.max(np.abs(np.array(adj["inverse"])))))
                checks.append(
                    {
                        "name": "A⁻¹: adjoint method vs row reduction",
                        "value": difference,
                        "bound": 1e-7 * scale,
                        "passed": bool(difference <= 1e-7 * scale),
                        "detail": "The inverse from A⁻¹ = adj(A)/det(A) was compared entrywise with the row-reduction inverse.",
                    }
                )
            else:
                checks.append(
                    {
                        "name": "A is singular (no inverse)",
                        "value": float(abs(det)),
                        "bound": tol,
                        "passed": bool(abs(det) <= tol * max(1.0, float(np.max(np.abs(M))) ** rows)),
                        "detail": "det(A) = 0 within tolerance; both determinant methods agree that the inverse does not exist.",
                    }
                )
        if elimination_inverse is not None and elimination_inverse.get("matrix") is not None:
            checks.append(
                {
                    "name": "A·A⁻¹ = I",
                    "value": float(elimination_inverse["identity_residual"]),
                    "bound": 1e-8 * max(1.0, float(np.max(np.abs(M))) ** rows * max(1.0, float(np.max(np.abs(np.array(elimination_inverse["matrix"])))))),
                    "passed": bool(elimination_inverse["verified"]),
                    "detail": "The product of A with the computed inverse was compared with the identity matrix.",
                }
            )
    # Rank from RREF equals rank from SVD (robust, tolerance max(m,n)·ε·σmax).
    singular_values = np.linalg.svd(M, compute_uv=False)
    sigma_max = float(singular_values[0]) if singular_values.size else 0.0
    svd_rank = int(np.sum(singular_values > max(rows, cols) * np.finfo(float).eps * sigma_max)) if sigma_max > 0 else 0
    checks.append(
        {
            "name": "rank(A): RREF pivots vs SVD singular values",
            "value": float(abs(props["rank"] - svd_rank)),
            "bound": 0.0,
            "passed": bool(props["rank"] == svd_rank),
            "detail": f"RREF rank = {props['rank']}; SVD numerical rank = {svd_rank} (threshold max(m,n)·ε·σmax).",
        }
    )
    checks.append(
        {
            "name": "Rank–nullity theorem: rank + nullity = n",
            "value": float(spaces["rank_plus_nullity"] - cols),
            "bound": 0.0,
            "passed": bool(spaces["rank_nullity_holds"]),
            "detail": f"rank = {spaces['rank']}, nullity = {spaces['nullity']}, number of columns = {cols}.",
        }
    )
    checks.append(
        {
            "name": "Row rank = column rank",
            "value": float(abs(spaces["row_space"]["dimension"] - spaces["column_space"]["dimension"])),
            "bound": 0.0,
            "passed": bool(spaces["row_rank_equals_column_rank"]),
            "detail": "The dimension of the row space equals the dimension of the column space.",
        }
    )
    for space_key in ("null_space", "column_space", "row_space", "left_null_space"):
        space = spaces[space_key]
        basis_matrix = np.array(space["basis"], dtype=float).T if space["basis"] else np.zeros((rows if space_key in ("column_space", "left_null_space") else cols, 0))
        if basis_matrix.shape[1] == 0:
            continue
        if space_key in ("null_space", "left_null_space"):
            target = M if space_key == "null_space" else M.T
            error = float(np.max(np.abs(target @ basis_matrix)))
            name = "A·v = 0 for every null-space basis vector" if space_key == "null_space" else "Aᵀ·w = 0 for every left null-space basis vector"
            bound = 1e-9 * max(1.0, float(np.max(np.abs(M))))
            checks.append(
                {
                    "name": name,
                    "value": error,
                    "bound": bound,
                    "passed": bool(error <= bound),
                    "detail": f"{space['dimension']} basis vector(s) checked directly against the defining equation.",
                }
            )

    verified = all(check["passed"] for check in checks)
    return {
        "shape": {"rows": rows, "cols": cols},
        "matrix": _list(M),
        "properties": props,
        "determinant": props["determinant"],
        "numpy_determinant": numpy_det,
        "cofactor_determinant": cofactor,
        "inverse_by_adjoint": adj,
        "inverse_by_row_reduction": elimination_inverse,
        "rref": {
            "steps": steps["steps"],
            "matrix": steps["rref"],
            "pivot_columns": steps["pivot_columns"],
            "pivot_rows": steps["pivot_rows"],
            "rank": steps["rank"],
            "free_columns": [c for c in range(cols) if c not in set(steps["pivot_columns"])],
        },
        "null_space": spaces["null_space"],
        "column_space": spaces["column_space"],
        "row_space": spaces["row_space"],
        "left_null_space": spaces["left_null_space"],
        "spaces": spaces,
        "verification": {
            "verified": verified,
            "status": "verified" if verified else "failed",
            "checks": checks,
            "note": "Every numerical quantity is cross-checked (cofactor vs row reduction, adjoint vs row reduction, RREF vs SVD rank, subspace defining equations).",
        },
        "notes": [
            "Determinant: row operations with partial pivoting (product of pivots × sign of swaps) and, for n ≤ 6, Laplace cofactor expansion.",
            "Inverse: adjoint method A⁻¹ = adj(A)/det(A) and row reduction [A | I] → [I | A⁻¹].",
            "Rank: number of pivots in RREF(A), cross-checked against the SVD numerical rank.",
            "Rank–nullity: rank(A) + nullity(A) = n (number of columns).",
        ],
    }


# --------------------------------------------------------------------------------------
# Module 4 — linear transformations
# --------------------------------------------------------------------------------------
def transform_lab(
    preset: str = "rotation",
    params: Mapping[str, Any] | None = None,
    matrix: Any = None,
    force: Sequence[float] = (0.0, 0.0),
) -> dict[str, Any]:
    """Build T, apply it to the force vector, verify linearity and link to eigenvalues."""
    built = build_transformation(preset, params, matrix)
    T = np.array(built["matrix"], dtype=float)
    analysis = analyze_transformation(T, (float(force[0]), float(force[1])))
    eigen = eigen_analysis(T, include_diagonalization=True, with_power_iteration=False)
    return {
        **built,
        **analysis,
        "eigen_analysis": {
            "eigenvalues": [
                {
                    "value": row["value"],
                    "magnitude": row["magnitude"],
                    "argument_deg": row["argument_deg"],
                    "algebraic_multiplicity": row["algebraic_multiplicity"],
                    "geometric_multiplicity": row["geometric_multiplicity"],
                    "eigenspace": row["eigenspace"],
                    "residual_ok": row["eigenvector_residual_ok"],
                }
                for row in eigen["eigenvalues"]
            ],
            "diagonalizable": eigen["diagonalizable"],
            "diagonalization": {
                "verified": eigen["diagonalization"].get("verified"),
                "note": eigen["diagonalization"].get("note"),
            },
            "characteristic_polynomial": eigen["characteristic_polynomial"]["coeffs"],
            "verified": eigen["verification"]["verified"],
        },
        "note": (
            "The geometric picture on this page applies T to the selected force vector and to the unit square "
            "(basis vectors e₁, e₂). The determinant is the signed area scale factor; the sign tells whether "
            "orientation is preserved."
        ),
    }


# --------------------------------------------------------------------------------------
# Module 6 — eigenvalue laboratory
# --------------------------------------------------------------------------------------
def eigen_lab(
    matrix: Any = None,
    source: str = "auto",
    structure: Mapping[str, Any] | None = None,
    tol: float = 1e-9,
    verify_tol: float = 1e-8,
    include_diagonalization: bool = True,
    with_power_iteration: bool = True,
) -> dict[str, Any]:
    """Eigen-analysis of A, AᵀA ('gram') or the reduced truss stiffness K_ff ('stiffness')."""
    requested = str(source or "auto").lower()
    if requested not in ("auto", "a", "gram", "stiffness"):
        raise MathError("Eigen source must be 'auto', 'A', 'gram' or 'stiffness'.", "INVALID_EIGEN_SOURCE")
    structure_data: dict[str, Any] | None = normalize_structure(structure) if structure is not None else None

    if requested == "auto":
        if matrix is not None:
            M_probe = as_matrix(matrix, "matrix")
            resolved = "a" if M_probe.shape[0] == M_probe.shape[1] else "gram"
        elif structure_data is not None:
            resolved = "stiffness"
        else:
            raise MathError(
                "The eigenvalue analysis needs a 'matrix' (source 'A' or 'gram') or a 'structure' (source 'stiffness').",
                "EIGEN_INPUT_REQUIRED",
            )
    else:
        resolved = requested

    base: dict[str, Any] = {
        "source_requested": requested,
        "source": resolved,
        "role": {"a": "A", "gram": "AᵀA", "stiffness": "K_ff"}[resolved],
        "input_matrix": None,
        "analyzed_matrix": None,
        "svd_connection": None,
        "stiffness": None,
    }

    if resolved == "stiffness":
        if structure_data is None:
            raise MathError("Eigen source 'stiffness' requires a 'structure'.", "STRUCTURE_REQUIRED")
        stiffness = assemble_stiffness(structure_data)
        K_ff: np.ndarray = stiffness["K_ff"]
        if K_ff.size == 0:
            raise MathError(
                "Every degree of freedom is constrained, so the reduced stiffness matrix K_ff is empty. "
                "Free at least one degree of freedom (for example use a roller support).",
                "EMPTY_STIFFNESS",
            )
        K = K_ff
        base["input_matrix"] = _list(K_ff)
        base["analyzed_matrix"] = _list(K_ff)
        analysis = eigen_analysis(
            K,
            tol=tol,
            verify_tol=verify_tol,
            include_diagonalization=include_diagonalization,
            with_power_iteration=with_power_iteration,
        )
        # For a symmetric PSD stiffness matrix the eigenvalues are real ≥ 0.
        eig_scale = max(1.0, float(np.max(np.abs(np.linalg.eigvalsh(K)))))
        zero_tol = max(tol, 1e-9) * eig_scale
        zero_modes = 0
        for row in analysis["eigenvalues"]:
            if abs(row["value"]["im"]) <= 1e-9 * max(1.0, row["magnitude"]) and row["magnitude"] <= zero_tol:
                zero_modes += row["algebraic_multiplicity"]
        positive_count = K.shape[0] - zero_modes
        base["stiffness"] = {
            "matrix": _list(K_ff),
            "labels": stiffness["free_dof_labels"],
            "num_nodes": stiffness["num_nodes"],
            "num_free_dofs": stiffness["num_free_dofs"],
            "num_constrained_dofs": stiffness["num_constrained_dofs"],
            "units": stiffness["units"],
            "zero_eigenvalue_count": int(zero_modes),
            "positive_eigenvalue_count": int(positive_count),
            "zero_tolerance": float(zero_tol),
            "stable_indicated": bool(zero_modes == 0),
            "note": (
                "Kinematic stability indicator only: K_ff v = 0 with v ≠ 0 means a mechanism (zero stiffness mode). "
                "This is NOT a safety factor and does not use loads or member strengths. "
                "For an indeterminate truss K_ff can be positive definite while the static system is indeterminate."
            ),
            "assumptions": [
                "Pin-jointed, axial-only, linear elastic members (small displacements).",
                "Each member has axial rigidity EA (kN) and stiffness EA/L (kN/m), with L in metres.",
                "K_ff is the global stiffness matrix with constrained degrees of freedom removed.",
                "The eigenvalues are stiffness values (kN/m); no mass matrix is included, so they are not natural frequencies.",
            ],
        }
    elif resolved == "gram":
        if matrix is None:
            raise MathError("Eigen source 'gram' requires a 'matrix'.", "MATRIX_REQUIRED")
        M_in = as_matrix(matrix, "matrix").astype(float)
        K = M_in.T @ M_in
        base["input_matrix"] = _list(M_in)
        base["analyzed_matrix"] = _list(K)
        analysis = eigen_analysis(
            K,
            tol=tol,
            verify_tol=verify_tol,
            include_diagonalization=include_diagonalization,
            with_power_iteration=with_power_iteration,
        )
    else:  # "a"
        if matrix is None:
            raise MathError("Eigen source 'A' requires a square 'matrix'.", "MATRIX_REQUIRED")
        M_in = as_matrix(matrix, "matrix").astype(float)
        if M_in.shape[0] != M_in.shape[1]:
            raise MathError(
                f"Eigenvalues of A require a square matrix (received {M_in.shape[0]}×{M_in.shape[1]}). "
                "Use source 'gram' to analyse the symmetric positive semi-definite matrix AᵀA instead.",
                "MATRIX_NOT_SQUARE",
            )
        K = M_in
        base["input_matrix"] = _list(M_in)
        base["analyzed_matrix"] = _list(K)
        analysis = eigen_analysis(
            K,
            tol=tol,
            verify_tol=verify_tol,
            include_diagonalization=include_diagonalization,
            with_power_iteration=with_power_iteration,
        )

    if resolved == "gram":
        s = np.linalg.svd(np.array(base["input_matrix"], dtype=float), compute_uv=False)
        gram_eigs = np.sort(np.linalg.eigvalsh(K))[::-1]
        expected = np.zeros(K.shape[0])
        expected[: s.size] = s ** 2
        error = float(np.max(np.abs(gram_eigs - expected))) if K.shape[0] else 0.0
        bound = 1e-6 * max(1.0, float(s[0] ** 2) if s.size else 1.0)
        base["svd_connection"] = {
            "singular_values": [float(v) for v in s],
            "gram_eigenvalues": [float(v) for v in gram_eigs],
            "expected_lambda_equals_sigma_squared": [float(v) for v in expected],
            "max_difference": error,
            "bound": bound,
            "passed": bool(error <= bound),
            "note": "For K = AᵀA: λᵢ(K) = σᵢ²(A), with n − rank(A) additional zero eigenvalues. The singular values are non-negative and ordered decreasingly.",
        }
        note = (
            "A is rectangular, so it has no eigenvalues in the usual square-matrix sense. STRUCTURA therefore analyses "
            "the symmetric positive semi-definite Gram matrix K = AᵀA, whose eigenvalues are the squared singular values σᵢ²(A)."
        )
    elif resolved == "a":
        note = (
            "Eigenvalues and eigenvectors of the square matrix A. Complex conjugate eigenvalues are reported as {re, im} pairs. "
            "The characteristic polynomial is also available for the polynomial and reciprocal-equation modules."
        )
    else:
        note = (
            "Eigen-analysis of the reduced stiffness matrix K_ff of the truss. Zero eigenvalues are mechanisms "
            "(kinematic instability); this is a stability indicator, not a safety factor."
        )

    base.update(
        eigen=analysis,
        verification=analysis["verification"],
        verified=bool(analysis["verification"]["verified"]),
        note=note,
    )
    return base


# --------------------------------------------------------------------------------------
# Independent re-verification
# --------------------------------------------------------------------------------------
def verify_lab(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Dispatch independent verification for solutions, eigenpairs, structures and SVDs."""
    kind = str(payload.get("kind") or "solution").lower()
    tol = float(payload.get("tol") or 1e-8)

    if kind == "solution":
        A = _require(payload, "A", kind)
        b = _require(payload, "b", kind)
        x = _require(payload, "x", kind)
        unique = bool(payload.get("unique", True))
        report = verify_linear_solution(A, b, x, "Independent re-verification of the supplied solution", tol, unique=unique)
        # Extra explicit residual for the UI.
        residual_vector = np.array(A, dtype=float) @ np.array(x, dtype=float) - np.array(b, dtype=float)
        return {
            "kind": kind,
            "verified": bool(report["verified"]),
            "status": report["status"],
            "checks": report["checks"],
            "residual_norm_inf": float(np.max(np.abs(residual_vector))) if residual_vector.size else 0.0,
            "unique": unique,
            "report": report,
            "message": report["message"],
        }

    if kind == "eigenpair":
        A = _require(payload, "matrix", kind)
        raw_lambda = _require(payload, "eigenvalue", kind)
        raw_vector = _require(payload, "vector", kind)
        M = check_square(A, "matrix").astype(float)
        n = M.shape[0]
        lam = to_complex(raw_lambda)
        if not isinstance(raw_vector, (list, tuple)) or len(raw_vector) != n:
            raise MathError(f"The eigenvector must have {n} entries to match the {n}×{n} matrix.", "DIMENSION_MISMATCH")
        vector = np.array([to_complex(entry) for entry in raw_vector], dtype=complex)
        norm_v = float(np.linalg.norm(vector))
        if norm_v <= 1e-12:
            return {
                "kind": kind,
                "verified": False,
                "status": "failed",
                "checks": [
                    {
                        "name": "Eigenvector is non-zero",
                        "value": norm_v,
                        "bound": 1e-12,
                        "passed": False,
                        "detail": "The zero vector satisfies Av = λv trivially for every λ and is never an eigenvector.",
                    }
                ],
                "message": "Verification FAILED: the zero vector is not an eigenvector.",
            }
        raw = verify_eigenpairs(M, [{"value": lam, "vector": vector}], tol)
        residual = float(raw["max_residual"])
        bound = float(raw["pairs"][0]["bound"])
        checks = [
            {
                "name": "Av = λv",
                "value": residual,
                "bound": bound,
                "passed": bool(raw["verified"]),
                "detail": f"‖Av − λv‖₂ = {residual:.3e} with ‖v‖₂ = {norm_v:.6g}; tolerance {tol:.0e} (scaled by max(1, ‖A‖₂)‖v‖₂).",
            }
        ]
        return {
            "kind": kind,
            "verified": bool(raw["verified"]),
            "status": "verified" if raw["verified"] else "failed",
            "checks": checks,
            "residual_norm_2": residual,
            "message": (
                "Eigenpair verified: Av − λv vanishes within tolerance."
                if raw["verified"]
                else "Verification FAILED: Av ≠ λv within tolerance — the vector is not an eigenvector for λ."
            ),
        }

    if kind == "eigen":
        A = _require(payload, "matrix", kind)
        analysis = eigen_analysis(A, verify_tol=tol, include_diagonalization=True)
        verification = analysis["verification"]
        return {
            "kind": kind,
            "verified": bool(verification["verified"]),
            "status": verification["status"],
            "checks": verification["checks"],
            "message": (
                "Eigen-analysis verified: eigenpair residuals, trace/determinant invariants and similarity checks all passed."
                if verification["verified"]
                else "Verification FAILED: at least one eigen-analysis check did not pass."
            ),
            "report": {
                "verification": verification,
                "eigenvalues": [
                    {
                        "value": row["value"],
                        "algebraic_multiplicity": row["algebraic_multiplicity"],
                        "geometric_multiplicity": row["geometric_multiplicity"],
                    }
                    for row in analysis["eigenvalues"]
                ],
                "diagonalizable": analysis["diagonalizable"],
            },
        }

    if kind == "structure":
        structure = _require(payload, "structure", kind)
        analysis = analyze_structure(normalize_structure(structure), verify_tol=tol)
        status = analysis.get("status")
        if status == "invalid":
            return {
                "kind": kind,
                "verified": False,
                "status": "invalid",
                "checks": [],
                "message": "Verification not possible: the structure definition is invalid — " + analysis.get("message", ""),
                "warnings": analysis.get("warnings", []),
                "structural_status": status,
            }
        if analysis.get("verification") is None:
            return {
                "kind": kind,
                "verified": False,
                "status": status,
                "checks": [],
                "message": (
                    f"No equilibrium solution exists ({status}), so there is no result that could pass verification. "
                    + analysis.get("message", "")
                ),
                "warnings": analysis.get("warnings", []),
                "structural_status": status,
                "classification": analysis.get("classification"),
            }
        verification = analysis["verification"]
        return {
            "kind": kind,
            "verified": bool(verification["verified"]),
            "status": verification["status"],
            "checks": verification["checks"],
            "message": verification["message"],
            "warnings": analysis.get("warnings", []),
            "structural_status": status,
            "classification": analysis.get("classification"),
            "solution": analysis.get("solution"),
            "unique": analysis.get("unique"),
            "residual_inf": verification["residual_inf"],
            "joint_residual_max": verification["joint_residual_max"],
        }

    if kind == "svd":
        A = _require(payload, "matrix", kind)
        analysis = analyze_svd(A, verify_tol=tol, run_jacobi=True)
        verification = analysis["verification"]
        return {
            "kind": kind,
            "verified": bool(verification["verified"]),
            "status": verification["status"],
            "checks": verification["checks"],
            "message": (
                "SVD verified: reconstruction, orthogonality, rank–nullity, Gram eigenvalue link and the manual Jacobi SVD all passed."
                if verification["verified"]
                else "Verification FAILED: at least one SVD check did not pass."
            ),
            "rank": analysis["rank"],
            "singular_values": analysis["singular_values"],
        }

    raise MathError("Verification kind must be 'solution', 'eigen', 'eigenpair', 'structure' or 'svd'.", "INVALID_VERIFY_KIND")


# --------------------------------------------------------------------------------------
# Module 7–9 — polynomial + reciprocal closure
# --------------------------------------------------------------------------------------
def polynomial_lab(coeffs: Any, variable: str = "x", tol: float = 1e-9) -> dict[str, Any]:
    """Polynomial analysis enriched with an honest reciprocal-recognition flag."""
    analysis = analyze_polynomial(coeffs, tol=tol, variable=variable)
    recognition = recognize_reciprocal(analysis["coeffs"], tol=tol)
    return {
        **analysis,
        "reciprocal_recognition": {
            "is_reciprocal": recognition["is_reciprocal"],
            "kind": recognition["kind"],
            "notes": recognition["notes"],
            "note": (
                "Recognised as a reciprocal equation — open the Reciprocal Equations page to solve it by substitution."
                if recognition["is_reciprocal"]
                else "This polynomial is NOT a reciprocal equation (a_k ≠ ±a_(n−k)); no reciprocal structure is claimed."
            ),
        },
    }


def reciprocal_closure_lab(coeffs: Any = None, matrix: Any = None) -> dict[str, Any]:
    """Reciprocal closure of a polynomial or of the characteristic polynomial of a 2×2 matrix."""
    if matrix is not None:
        M = as_matrix(matrix, "matrix").astype(float)
        if M.shape != (2, 2):
            raise MathError(
                f"The reciprocal-closure matrix link expects a 2×2 matrix (received {M.shape[0]}×{M.shape[1]}).",
                "MATRIX_NOT_2X2",
            )
        char_poly = characteristic_polynomial(M)
        p = char_poly["coeffs"]
        source = "matrix"
        matrix_list = _list(M)
        matrix_extra = {
            "matrix": matrix_list,
            "trace": float(np.trace(M)),
            "determinant": float(np.linalg.det(M)),
            "characteristic_polynomial": {
                "coeffs": p,
                "equation": "det(λI − T) = 0",
                "method": char_poly["method"],
                "polynomial_lambda": _format_char_poly(p),
            },
        }
    elif coeffs is not None:
        source = "coeffs"
        p = list(coeffs)
        matrix_extra = None
    else:
        raise MathError("Provide 'coeffs' or a 2×2 'matrix' to build a reciprocal closure.", "MISSING_FIELD")

    closure = reciprocal_closure(p)
    solution = solve_reciprocal(closure["q"])
    # Cross-check: the roots of q are the roots of p and their reciprocals.
    from ..mathematics.polynomial import roots_of_polynomial

    p_roots = [complex(r) for r in roots_of_polynomial(p)]
    expected = sorted(p_roots + [1.0 / r for r in p_roots], key=lambda z: (round(z.real, 6), round(z.imag, 6)))
    actual = sorted([complex(r["re"], r["im"]) for r in solution["roots"]], key=lambda z: (round(z.real, 6), round(z.imag, 6)))
    max_difference = 0.0
    if len(expected) == len(actual) and expected:
        remaining = list(actual)
        for root in expected:
            distances = [abs(root - candidate) for candidate in remaining]
            best = int(np.argmin(distances))
            max_difference = max(max_difference, distances[best])
            remaining.pop(best)
    else:
        max_difference = float("inf")
    root_check = {
        "name": "Roots of q are {roots of p} ∪ {reciprocals of roots of p}",
        "value": float(max_difference),
        "bound": 1e-5,
        "passed": bool(max_difference <= 1e-5),
        "detail": "Both root sets were computed independently (companion-matrix eigenvalues vs. the substitution solution).",
    }
    known_roots = [cnum_plain(r) for r in p_roots]
    result: dict[str, Any] = {
        "source": source,
        "p_coeffs": [float(c) for c in p],
        "p_polynomial": closure["p_polynomial"],
        "closure": closure,
        "solution": solution,
        "root_set_check": root_check,
        "roots_of_p": known_roots,
        "verification": {
            "verified": bool(solution["verification"]["verified"] and root_check["passed"]),
            "closure_palindromic": bool(closure["recognition"]["is_reciprocal"]),
            "solution_verified": bool(solution["verification"]["verified"]),
            "root_set_matches": bool(root_check["passed"]),
            "checks": [root_check] + list(solution["verification"]["checks"]) if isinstance(solution["verification"], dict) and isinstance(solution["verification"].get("checks"), list) else [root_check],
            "note": "q is palindromic by construction; its solution is verified against q itself and against the known roots of p.",
        },
        "note": (
            "Reciprocal closure: q(x) = p(x)·xⁿ·p(1/x). The reversed coefficients of p are those of xⁿp(1/x); "
            "their product is palindromic. The construction is valid for every polynomial with p(0) ≠ 0 and is "
            "not a claim that p itself is reciprocal."
        ),
    }
    if matrix_extra:
        result.update(matrix_extra)
    return result


def cnum_plain(z: complex, digits: int = 10) -> dict[str, float]:
    from ..mathematics.eigenvalues import cnum

    return cnum(z, digits)


def _format_char_poly(coeffs: Sequence[float]) -> str:
    from ..mathematics.polynomial import format_polynomial

    return format_polynomial(coeffs, "λ")
