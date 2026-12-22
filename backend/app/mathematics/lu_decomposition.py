"""Module 5 — LU decomposition (Doolittle, partial pivoting) and LU solver.

For a square matrix ``A`` the routine computes

    P A = L U

where ``P`` is a permutation matrix (row swaps required by partial pivoting),
``L`` is unit lower triangular (multipliers below the diagonal are 1) and
``U`` is upper triangular.  The linear system ``A x = b`` is then solved in
two triangular sweeps:

    L y = P b        (forward substitution)
    U x = y          (back substitution)

A zero (or numerically zero) pivot proves that ``A`` is singular: the
factorisation does not exist and a :class:`MathError` with code
``SINGULAR_MATRIX`` is raised instead of returning nonsense.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from .exceptions import MathError
from .gaussian import _check_tol, _clean
from .matrices import as_matrix, as_vector, check_square
from .verification import DEFAULT_VERIFY_TOL, residual_report, verify_linear_solution

__all__ = ["lu_decompose", "lu_solve"]

ALGORITHM_DESCRIPTION = (
    "Doolittle LU decomposition with partial pivoting computes P·A = L·U. Row swaps are applied to U, to the "
    "already computed multipliers of L and to the permutation vector. The system is solved with forward "
    "substitution (L·y = P·b) followed by back substitution (U·x = y)."
)
COMPLEXITY = "O(2 n³ / 3) for the factorisation; each additional right-hand side costs only O(n²)."


def _row_op_snapshot_matrix(L: np.ndarray, U: np.ndarray) -> list[list[float]]:
    """Compact side-by-side snapshot of L (below diagonal) and U for one step."""
    n = L.shape[0]
    rows: list[list[float]] = []
    for i in range(n):
        left = [(_clean(L[i, j]) if j < i else (1.0 if j == i else 0.0)) for j in range(n)]
        rows.append(left + [_clean(U[i, j]) for j in range(n)])
    return rows


def lu_decompose(A: Any, tol: float = 1e-9) -> dict[str, Any]:
    """Compute ``P A = L U`` (Doolittle with partial pivoting).

    Raises
    ------
    MathError
        ``SINGULAR_MATRIX`` if a pivot is not larger than ``tol``.
    """
    tol = _check_tol(tol)
    M = check_square(A, "A").astype(float)
    n = M.shape[0]
    U = M.copy()
    L = np.eye(n)
    perm = list(range(n))
    swaps = 0
    steps: list[dict[str, Any]] = []

    for k in range(n):
        column_abs = np.abs(U[k:, k])
        best = int(np.argmax(column_abs))
        p = k + best
        pivot = float(U[p, k])
        if abs(pivot) <= tol:
            raise MathError(
                f"LU decomposition failed at column {k + 1}: the largest remaining pivot is {pivot:.3e} "
                f"(≤ tolerance {tol:.1e}). The matrix is singular (or numerically rank deficient), so an LU "
                "factorisation with non-zero pivots does not exist.",
                "SINGULAR_MATRIX",
                {"column": k + 1, "pivot": pivot, "tolerance": tol},
            )
        steps.append(
            {
                "type": "pivot",
                "column": k,
                "pivot_row": p,
                "pivot_value": _clean(pivot),
                "title": f"Pivot — column {k + 1}",
                "detail": (
                    f"Largest available pivot in column {k + 1}: |U[{p + 1},{k + 1}]| = {abs(pivot):.6g} "
                    f"(tolerance {tol:.1e})."
                ),
            }
        )
        if p != k:
            U[[k, p], :] = U[[p, k], :]
            perm[k], perm[p] = perm[p], perm[k]
            if k > 0:
                L[[k, p], :k] = L[[p, k], :k]
            swaps += 1
            steps.append(
                {
                    "type": "swap",
                    "column": k,
                    "rows": [k, p],
                    "row_operation": f"R{k + 1} ↔ R{p + 1} (rows of U, earlier multipliers of L and of P)",
                    "title": f"Swap rows {k + 1} and {p + 1}",
                    "detail": (
                        f"Move the pivot {_clean(U[k, k]):g} to the diagonal. The same swap is applied to the already "
                        "computed multipliers in L and to the permutation of b."
                    ),
                    "lu": _row_op_snapshot_matrix(L, U),
                }
            )
        pivot = float(U[k, k])
        for i in range(k + 1, n):
            entry = float(U[i, k])
            factor = entry / pivot
            L[i, k] = factor
            if entry != 0.0:
                U[i, k:] = U[i, k:] - factor * U[k, k:]
                U[i, k] = 0.0
                steps.append(
                    {
                        "type": "eliminate",
                        "column": k,
                        "pivot_row": k,
                        "target_row": i,
                        "multiplier": _clean(factor),
                        "row_operation": f"L{i + 1},{k + 1} = {_clean(factor):g};  R{i + 1} ← R{i + 1} − ({_clean(factor):g})·R{k + 1}",
                        "title": f"Eliminate column {k + 1}, row {i + 1}",
                        "detail": (
                            f"Multiplier l[{i + 1},{k + 1}] = a[{i + 1},{k + 1}] / pivot = {entry:.6g} / {pivot:.6g} "
                            f"= {factor:.6g}; it is stored in L, then subtracted from row {i + 1} of U."
                        ),
                        "lu": _row_op_snapshot_matrix(L, U),
                    }
                )

    P = np.zeros((n, n))
    for i, original_row in enumerate(perm):
        P[i, original_row] = 1.0
    U = np.where(np.abs(U) <= 1e-13, 0.0, U)
    L = np.where(np.abs(L) <= 1e-13, 0.0, L)
    return {
        "L": L,
        "U": U,
        "P": P,
        "perm": perm,
        "swaps": swaps,
        "parity": -1.0 if swaps % 2 else 1.0,
        "determinant": float(((-1.0) ** swaps) * np.prod(np.diag(U))),
        "steps": steps,
    }


def _triangular_snap(matrix: np.ndarray) -> list[list[float]]:
    return [[_clean(v) for v in row] for row in matrix]


def lu_solve(
    A: Any,
    b: Any,
    tol: float = 1e-9,
    verify_tol: float = DEFAULT_VERIFY_TOL,
) -> dict[str, Any]:
    """Solve ``A x = b`` through ``P A = L U``, ``L y = P b`` and ``U x = y``.

    Raises ``MathError`` with code ``INVALID_b``/``DIMENSION_MISMATCH`` for bad
    input and ``SINGULAR_MATRIX`` when the factorisation encounters a zero pivot.
    """
    M = check_square(A, "A").astype(float)
    rhs = as_vector(b, "b")
    n = M.shape[0]
    if rhs.size != n:
        raise MathError(
            f"Dimension mismatch: A is {n}×{n} but b has {rhs.size} entries (expected {n}).",
            "DIMENSION_MISMATCH",
            {"rows": n, "cols": n, "b_length": int(rhs.size)},
        )
    decomposition = lu_decompose(M, tol=tol)
    L, U, P, perm = decomposition["L"], decomposition["U"], decomposition["P"], decomposition["perm"]
    pb = rhs[perm].astype(float)

    # ---- Forward substitution: L y = P b -------------------------------------------
    y = np.zeros(n)
    forward_steps: list[dict[str, Any]] = []
    for i in range(n):
        subtracted = float(sum(L[i, j] * y[j] for j in range(i)))
        y[i] = (float(pb[i]) - subtracted) / L[i, i]
        expression = " − ".join(
            [f"({_clean(L[i, j]):g})·y{j + 1}" for j in range(i) if abs(L[i, j]) > 0.0]
        )
        forward_steps.append(
            {
                "type": "forward_substitute",
                "row": i,
                "equation": (
                    f"y{i + 1} = (pb{i + 1} − Σ L[{i + 1},j]·y_j) / L[{i + 1},{i + 1}] = "
                    f"({_clean(pb[i], 8):g}{' − ' + expression if expression else ''}) / {_clean(L[i, i]):g} = {_clean(y[i], 8):g}"
                ),
                "value": _clean(y[i], 10),
                "title": f"Forward substitution — y{i + 1}",
                "detail": (
                    f"L{i + 1}·y = pb{i + 1}: y{i + 1} = ({_clean(pb[i], 8):g}{' − ' + expression if expression else ''}) "
                    f"/ {_clean(L[i, i]):g} = {_clean(y[i], 8):g}"
                ),
            }
        )

    # ---- Back substitution: U x = y --------------------------------------------------
    x = np.zeros(n)
    back_steps: list[dict[str, Any]] = []
    for i in range(n - 1, -1, -1):
        subtracted = float(sum(U[i, j] * x[j] for j in range(i + 1, n)))
        x[i] = (float(y[i]) - subtracted) / U[i, i]
        expression = " − ".join(
            [f"({_clean(U[i, j]):g})·x{j + 1}" for j in range(i + 1, n) if abs(U[i, j]) > 0.0]
        )
        back_steps.append(
            {
                "type": "back_substitute",
                "row": i,
                "equation": (
                    f"x{i + 1} = (y{i + 1} − Σ U[{i + 1},j]·x_j) / U[{i + 1},{i + 1}] = "
                    f"({_clean(y[i], 8):g}{' − ' + expression if expression else ''}) / {_clean(U[i, i]):g} = {_clean(x[i], 8):g}"
                ),
                "value": _clean(x[i], 10),
                "title": f"Back substitution — x{i + 1}",
                "detail": (
                    f"U{i + 1}·x = y{i + 1}: x{i + 1} = ({_clean(y[i], 8):g}{' − ' + expression if expression else ''}) "
                    f"/ {_clean(U[i, i]):g} = {_clean(x[i], 8):g}"
                ),
            }
        )

    verification = verify_linear_solution(M, rhs, x, "LU decomposition (Doolittle, partial pivoting)", verify_tol, unique=True)
    residual = residual_report(M, x, rhs, verify_tol)
    factorisation_error = float(np.linalg.norm(P @ M - L @ U, np.inf))
    factorisation_scale = max(1.0, float(np.linalg.norm(P @ M, np.inf)), float(np.linalg.norm(L @ U, np.inf)))
    factorisation_ok = factorisation_error <= 1e-9 * factorisation_scale

    verified = bool(verification["verified"] and factorisation_ok)
    warnings: list[str] = []
    if not factorisation_ok:
        warnings.append("The factorisation residual ‖PA − LU‖ is larger than expected.")
    if not verification["verified"]:
        warnings.append("Verification FAILED — do not use this solution.")

    return {
        "algorithm": {
            "name": "LU decomposition (Doolittle) with partial pivoting",
            "description": ALGORITHM_DESCRIPTION,
            "complexity": COMPLEXITY,
            "pivoting": "partial (largest absolute pivot in the column)",
        },
        "status": "unique",
        "shape": {"rows": n, "cols": n},
        "P": _triangular_snap(P),
        "L": _triangular_snap(L),
        "U": _triangular_snap(U),
        "PA": _triangular_snap(P @ M),
        "LU": _triangular_snap(L @ U),
        "permutation": perm,
        "swaps": decomposition["swaps"],
        "determinant": decomposition["determinant"],
        "pb": [_clean(v) for v in pb],
        "rhs_permuted": [_clean(v) for v in pb],
        "y": [_clean(v, 10) for v in y],
        "solution": [_clean(v, 10) for v in x],
        "decomposition_steps": decomposition["steps"],
        "forward_steps": forward_steps,
        "back_steps": back_steps,
        "steps": decomposition["steps"] + forward_steps + back_steps,
        "factorisation": {
            "error_inf": factorisation_error,
            "scale": factorisation_scale,
            "relative": factorisation_error / factorisation_scale,
            "accepted": factorisation_ok,
            "statement": "‖P·A − L·U‖∞ = 0 (to working precision)",
        },
        "verification": verification,
        "verified": verified,
        "residual": {"norm_inf": residual["norm_inf"], "norm_2": residual["norm_2"], "relative": residual["relative"]},
        "numpy_reference": verification["numpy_reference"]["solution"],
        "warnings": warnings,
        "message": "PA = LU computed; the system was solved with forward substitution (Ly = Pb) and back substitution (Ux = y).",
    }
