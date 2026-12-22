"""Module 5 — Gauss-Jordan elimination (reduced row echelon form).

The augmented matrix ``[A | b]`` is reduced to ``[R | d]`` in *reduced row
echelon form* by repeatedly:

1. selecting the largest available pivot in the current column,
2. swapping it into the pivot row,
3. scaling the pivot row so the pivot becomes ``1``,
4. eliminating the pivot column from **every** other row (above and below).

From the RREF the solution is read off directly:

* a row ``[0 … 0 | c]`` with ``c ≠ 0`` → inconsistent (no solution),
* pivot in every column → unique solution ``x_pivot = d_row``,
* otherwise the non-pivot columns correspond to free variables; the null
  space basis is read from ``R`` and the nullity equals the number of free
  variables (Rank-Nullity Theorem).
"""

from __future__ import annotations

from typing import Any

import numpy as np

from .exceptions import MathError
from .gaussian import _check_tol, _clean, _snap, _validate_system
from .matrices import null_space
from .verification import DEFAULT_VERIFY_TOL, residual_report, verify_linear_solution

__all__ = ["gauss_jordan", "gauss_jordan_solve"]

ALGORITHM_DESCRIPTION = (
    "Gauss-Jordan elimination applies row operations to [A | b] until the coefficient part is in reduced row "
    "echelon form: every pivot is 1 and every other entry of a pivot column is 0. The solution is then read "
    "directly from the reduced right-hand side."
)
COMPLEXITY = "O(2 n³) floating point operations for an n×n system (roughly twice Gaussian elimination)."


def gauss_jordan(
    A: Any,
    b: Any,
    tol: float = 1e-9,
    verify_tol: float = DEFAULT_VERIFY_TOL,
) -> dict[str, Any]:
    """Solve ``A x = b`` by Gauss-Jordan elimination with partial pivoting."""
    M, rhs, tol = _validate_system(A, b, tol)
    m, n = M.shape
    aug = np.hstack([M, rhs.reshape(-1, 1)]).astype(float)
    steps: list[dict[str, Any]] = []
    pivot_columns: list[int] = []
    row = 0
    tol_b = tol * max(1.0, float(np.max(np.abs(rhs))))

    for col in range(n):
        if row >= m:
            break
        column_values = np.abs(aug[row:, col])
        best = int(np.argmax(column_values))
        p = row + best
        pivot_value = float(aug[p, col])
        steps.append(
            {
                "type": "pivot",
                "column": col,
                "pivot_row": p,
                "pivot_value": _clean(pivot_value),
                "candidates": [
                    {"row": row + i + 1, "value": _clean(aug[row + i, col], 8), "abs": _clean(float(column_values[i]), 8)}
                    for i in range(column_values.size)
                ],
                "title": f"Pivot selection — column {col + 1}",
                "detail": (
                    f"Largest entry in column {col + 1} below row {row}: |a[{p + 1},{col + 1}]| = {abs(pivot_value):.6g}."
                    if abs(pivot_value) > tol
                    else f"No usable pivot in column {col + 1} (largest entry {abs(pivot_value):.3e} ≤ tol)."
                ),
                "augmented": _snap(aug),
            }
        )
        if abs(pivot_value) <= tol:
            steps.append(
                {
                    "type": "note",
                    "column": col,
                    "title": f"Column {col + 1}: free variable",
                    "detail": f"Column {col + 1} has no pivot, so x{col + 1} is a free variable.",
                    "augmented": _snap(aug),
                }
            )
            continue

        if p != row:
            aug[[row, p], :] = aug[[p, row], :]
            steps.append(
                {
                    "type": "swap",
                    "column": col,
                    "rows": [row, p],
                    "row_operation": f"R{row + 1} ↔ R{p + 1}",
                    "title": f"Swap rows {row + 1} and {p + 1}",
                    "detail": f"Bring the pivot {aug[row, col]:.6g} into row {row + 1}.",
                    "augmented": _snap(aug),
                }
            )

        pivot = float(aug[row, col])
        if abs(pivot - 1.0) > 1e-15:
            aug[row, :] = aug[row, :] / pivot
            steps.append(
                {
                    "type": "normalize",
                    "column": col,
                    "pivot_row": row,
                    "divisor": _clean(pivot),
                    "row_operation": f"R{row + 1} ← R{row + 1} / ({_clean(pivot):g})",
                    "title": f"Normalize row {row + 1}",
                    "detail": f"Divide R{row + 1} by the pivot {pivot:.6g} so that a[{row + 1},{col + 1}] = 1.",
                    "augmented": _snap(aug),
                }
            )

        for i in range(m):
            if i == row:
                continue
            factor = float(aug[i, col])
            if factor == 0.0:
                continue
            aug[i, :] = aug[i, :] - factor * aug[row, :]
            aug[i, col] = 0.0
            steps.append(
                {
                    "type": "eliminate",
                    "column": col,
                    "pivot_row": row,
                    "target_row": i,
                    "multiplier": _clean(factor),
                    "row_operation": f"R{i + 1} ← R{i + 1} − ({_clean(factor):g})·R{row + 1}",
                    "title": f"Eliminate a[{i + 1},{col + 1}] {'above' if i < row else 'below'} the pivot",
                    "detail": (
                        f"Subtract {factor:.6g} × R{row + 1} from R{i + 1} to clear column {col + 1} in row {i + 1}."
                    ),
                    "augmented": _snap(aug),
                }
            )
        pivot_columns.append(col)
        row += 1

    R = aug[:, :n].copy()
    d = aug[:, n].copy()
    R_clean = np.where(np.abs(R) <= 1e-13, 0.0, R)
    d_clean = np.where(np.abs(d) <= 1e-13, 0.0, d)
    rank = len(pivot_columns)
    free_columns = [col for col in range(n) if col not in set(pivot_columns)]

    inconsistent_rows: list[int] = []
    for i in range(m):
        coefficient_norm = float(np.max(np.abs(R[i, :]))) if n else 0.0
        if coefficient_norm <= tol and abs(float(d[i])) > tol_b:
            inconsistent_rows.append(i)
    consistent = len(inconsistent_rows) == 0

    steps.append(
        {
            "type": "rref",
            "title": "Reduced row echelon form reached",
            "detail": (
                f"rank(A) = {rank}; {len(pivot_columns)} pivot column(s), {len(free_columns)} free variable(s). "
                + ("The system is consistent." if consistent else "A zero row with non-zero right-hand side proves inconsistency.")
            ),
            "augmented": _snap(aug),
        }
    )

    x = np.zeros(n)
    for i, col in enumerate(pivot_columns):
        x[col] = d_clean[i]

    result: dict[str, Any] = {
        "algorithm": {
            "name": "Gauss-Jordan elimination (reduced row echelon form)",
            "description": ALGORITHM_DESCRIPTION,
            "complexity": COMPLEXITY,
            "pivoting": "partial (largest absolute pivot in the column)",
        },
        "tolerance": tol,
        "shape": {"rows": m, "cols": n},
        "pivot_columns": pivot_columns,
        "free_variables": free_columns,
        "rank": rank,
        "rref": [[_clean(v) for v in r] for r in R_clean],
        "reduced_rhs": [_clean(v) for v in d_clean],
        "steps": steps,
        "solution": None,
        "null_space_basis": [],
        "consistent": consistent,
        "unique": False,
        "verification": None,
        "residual": None,
        "numpy_reference": None,
        "warnings": [],
        "message": "",
    }

    if not consistent:
        result.update(
            status="inconsistent",
            message=(
                "The system is inconsistent: the reduced form contains a row [0 … 0 | c] with c ≠ 0 "
                "(0 = c), which has no solution."
            ),
            inconsistent_rows=[r + 1 for r in inconsistent_rows],
        )
        return result

    if rank == n:
        status, unique = "unique", True
        message = (
            "Unique solution read directly from the reduced row echelon form: rank(A) = number of unknowns = "
            f"{n}; every column is a pivot column."
        )
    else:
        status, unique = "underdetermined", False
        result["null_space_basis"] = null_space(M, tol=tol)["basis"]
        message = (
            f"Under-determined system: rank(A) = {rank} < {n} unknowns. x{', x'.join(str(c + 1) for c in free_columns)} "
            "are free variables; the particular solution shown sets them to zero and the null space basis spans "
            f"all {len(free_columns)} homogeneous solution directions."
        )

    verification = verify_linear_solution(M, rhs, x, "Gauss-Jordan elimination", verify_tol, unique=unique)
    residual = residual_report(M, x, rhs, verify_tol)
    result.update(
        status=status,
        unique=unique,
        solution=[_clean(v, 10) for v in x],
        verification=verification,
        residual={"norm_inf": residual["norm_inf"], "norm_2": residual["norm_2"], "relative": residual["relative"]},
        numpy_reference=verification["numpy_reference"]["solution"],
        numpy_method=verification["numpy_reference"]["method"],
        message=message,
    )
    if not unique:
        result["warnings"].append(
            "The displayed solution is one particular solution (free variables = 0); it is not unique."
        )
    if not verification["verified"]:
        result["warnings"].append("Verification FAILED — do not use this solution.")
    return result


def gauss_jordan_solve(A: Any, b: Any, tol: float = 1e-9) -> list[float]:
    """Convenience wrapper returning only the solution vector."""
    result = gauss_jordan(A, b, tol=tol)
    if result["solution"] is None:
        raise MathError(result["message"], "INCONSISTENT_SYSTEM" if result["status"] == "inconsistent" else "NO_SOLUTION")
    return list(result["solution"])
