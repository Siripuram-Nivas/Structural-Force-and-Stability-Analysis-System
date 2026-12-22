"""Module 5 — Gaussian elimination with partial pivoting.

Algorithm (textbook forward elimination + back substitution)
-----------------------------------------------------------
1. Form the augmented matrix ``[A | b]``.
2. For each column ``k`` choose the pivot ``p`` with the largest absolute value
   among the rows not yet used (partial pivoting, for numerical stability).
   If the best pivot is ``<= tol`` the column contains no pivot: it is a free
   variable and the column is skipped.
3. Swap the pivot row into position and eliminate every entry below it with
   ``R_i ← R_i − (a_ik / a_kk) · R_k``.
4. After the upper triangular (echelon) form is reached, rows with zero
   coefficients and a non-zero right-hand side prove the system is
   *inconsistent*.  Otherwise:

   * ``rank = n`` → unique solution by back substitution,
   * ``rank < n`` → infinitely many solutions; one particular solution is
     computed with the free variables set to zero, together with a basis of
     the null space.

Every step is recorded so the UI can show the augmented matrix, pivot choice,
row swaps, multipliers, upper triangular matrix and back substitution.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from .exceptions import MathError
from .matrices import as_matrix, as_vector, null_space
from .verification import DEFAULT_VERIFY_TOL, residual_report, verify_linear_solution

__all__ = ["gaussian_elimination", "gaussian_solve"]

ALGORITHM_DESCRIPTION = (
    "Forward elimination with partial pivoting transforms [A | b] into upper triangular form Ux = c; "
    "back substitution then recovers x from the last equation upwards."
)
COMPLEXITY = "O(n³ / 3) floating point operations for an n×n system."


def _clean(value: float, digits: int = 10) -> float:
    """Round for display snapshots and remove negative zero / tiny noise."""
    number = float(value)
    if abs(number) < 5e-13:
        return 0.0
    rounded = round(number, digits)
    return 0.0 if rounded == 0 else rounded


def _snap(aug: np.ndarray) -> list[list[float]]:
    return [[_clean(v) for v in row] for row in aug]


def _check_tol(tol: float) -> float:
    try:
        value = float(tol)
    except (TypeError, ValueError):
        raise MathError("Pivot tolerance must be a positive number.", "INVALID_TOLERANCE") from None
    if not np.isfinite(value) or value <= 0:
        raise MathError("Pivot tolerance must be a positive number.", "INVALID_TOLERANCE")
    return value


def _validate_system(A: Any, b: Any, tol: float) -> tuple[np.ndarray, np.ndarray, float]:
    M = as_matrix(A, "A").astype(float)
    rhs = as_vector(b, "b")
    m, n = M.shape
    if rhs.size != m:
        raise MathError(
            f"Dimension mismatch: A is {m}×{n} but b has {rhs.size} entries (expected {m}).",
            "DIMENSION_MISMATCH",
            {"rows": m, "cols": n, "b_length": int(rhs.size)},
        )
    return M, rhs, _check_tol(tol)


def gaussian_elimination(
    A: Any,
    b: Any,
    tol: float = 1e-9,
    verify_tol: float = DEFAULT_VERIFY_TOL,
) -> dict[str, Any]:
    """Solve ``A x = b`` by Gaussian elimination with partial pivoting.

    Works for square and rectangular systems.  The result always states the
    system's status explicitly: ``unique``, ``underdetermined`` or
    ``inconsistent``.  ``solution`` is ``None`` when the system is
    inconsistent.
    """
    M, rhs, tol = _validate_system(A, b, tol)
    m, n = M.shape
    aug = np.hstack([M, rhs.reshape(-1, 1)]).astype(float)
    steps: list[dict[str, Any]] = []
    pivot_columns: list[int] = []
    pivot_rows: list[int] = []
    row = 0
    tol_b = tol * max(1.0, float(np.max(np.abs(rhs))))

    for col in range(n):
        if row >= m:
            break
        column_values = np.abs(aug[row:, col])
        best = int(np.argmax(column_values))
        p = row + best
        candidates = [
            {"row": row + i + 1, "value": _clean(aug[row + i, col], 8), "abs": _clean(float(column_values[i]), 8)}
            for i in range(column_values.size)
        ]
        pivot_value = float(aug[p, col])
        steps.append(
            {
                "type": "pivot",
                "column": col,
                "pivot_row": p,
                "pivot_value": _clean(pivot_value),
                "candidates": candidates,
                "title": f"Pivot selection — column {col + 1}",
                "detail": (
                    f"Search rows {row + 1}–{m} of column {col + 1} for the largest absolute entry: "
                    f"|a[{p + 1},{col + 1}]| = {abs(pivot_value):.6g} (row {p + 1})."
                    if abs(pivot_value) > tol
                    else f"Largest available entry in column {col + 1} is {abs(pivot_value):.3e} ≤ tol = {tol:.1e}: no usable pivot."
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
                    "detail": (
                        f"Every entry below row {row + 1} in column {col + 1} is numerically zero, so column "
                        f"{col + 1} has no pivot. x{col + 1} is a free variable and elimination continues with the next column."
                    ),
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
                    "pivot_row": row,
                    "swapped_with": p,
                    "rows": [row, p],
                    "row_operation": f"R{row + 1} ↔ R{p + 1}",
                    "title": f"Swap rows {row + 1} and {p + 1}",
                    "detail": f"Move the pivot {aug[row, col]:.6g} into the diagonal position (row {row + 1}).",
                    "augmented": _snap(aug),
                }
            )

        pivot = float(aug[row, col])
        for i in range(row + 1, m):
            entry = float(aug[i, col])
            factor = entry / pivot
            if entry != 0.0:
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
                        "title": f"Eliminate a[{i + 1},{col + 1}] using row {row + 1}",
                        "detail": (
                            f"Multiplier m = a[{i + 1},{col + 1}] / a[{row + 1},{col + 1}] = "
                            f"{entry:.6g} / {pivot:.6g} = {factor:.6g}; subtract m × R{row + 1} from R{i + 1}."
                        ),
                        "augmented": _snap(aug),
                    }
                )
        pivot_columns.append(col)
        pivot_rows.append(row)
        row += 1

    U = aug[:, :n].copy()
    c = aug[:, n].copy()
    # Remove residual noise in the echelon part for unambiguous display.
    U_clean = np.where(np.abs(U) <= 1e-13, 0.0, U)
    rank = len(pivot_columns)
    free_columns = [col for col in range(n) if col not in set(pivot_columns)]

    # ---- Consistency test: 0 = non-zero ------------------------------------------------
    inconsistent_rows: list[int] = []
    for i in range(m):
        coefficient_norm = float(np.max(np.abs(U[i, :]))) if n else 0.0
        if coefficient_norm <= tol and abs(float(c[i])) > tol_b:
            inconsistent_rows.append(i)
    consistent = len(inconsistent_rows) == 0

    steps.append(
        {
            "type": "echelon",
            "title": "Upper triangular (row echelon) form reached",
            "detail": (
                f"rank(A) = {rank}, {len(free_columns)} free variable(s). "
                + (
                    "All rows are consistent."
                    if consistent
                    else f"Row(s) {', '.join(str(r + 1) for r in inconsistent_rows)} read 0 = non-zero → the system is inconsistent."
                )
            ),
            "augmented": _snap(aug),
        }
    )

    result: dict[str, Any] = {
        "algorithm": {
            "name": "Gaussian elimination with partial pivoting",
            "description": ALGORITHM_DESCRIPTION,
            "complexity": COMPLEXITY,
            "pivoting": "partial (largest absolute pivot in the column)",
        },
        "tolerance": tol,
        "shape": {"rows": m, "cols": n},
        "pivot_columns": pivot_columns,
        "pivot_rows": pivot_rows,
        "free_variables": free_columns,
        "rank": rank,
        "upper_triangular": [[_clean(v) for v in r] for r in U_clean],
        "transformed_rhs": [_clean(v) for v in c],
        "steps": steps,
        "back_substitution": [],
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
                "The system is inconsistent: after elimination a row has all-zero coefficients but a non-zero "
                "right-hand side (0 = c with c ≠ 0), so no solution exists."
            ),
            inconsistent_rows=[r + 1 for r in inconsistent_rows],
        )
        return result

    # ---- Back substitution -----------------------------------------------------------
    x = np.zeros(n)
    back_steps: list[dict[str, Any]] = []
    spans_equations = len(pivot_columns) > 0
    if spans_equations:
        result["message"] = "Solution computed by back substitution."
        for i in range(rank - 1, -1, -1):
            col = pivot_columns[i]
            pivot = float(U[i, col])
            terms = [
                {
                    "column": j,
                    "coefficient": _clean(U[i, j]),
                    "value": float(x[j]),
                    "product": _clean(U[i, j] * x[j]),
                }
                for j in range(col + 1, n)
                if abs(U[i, j]) > 0.0
            ]
            subtracted = float(sum(U[i, j] * x[j] for j in range(col + 1, n)))
            numerator = float(c[i]) - subtracted
            x[col] = numerator / pivot
            expression = " − ".join(
                [f"({_clean(U[i, j]):g})·x{j + 1}" for j in range(col + 1, n) if abs(U[i, j]) > 0.0]
            )
            equation = (
                f"x{col + 1} = (c{i + 1} − Σ U[{i + 1},j]·x_j) / U[{i + 1},{col + 1}] = "
                f"({_clean(c[i]):g}{' − ' + expression if expression else ''}) / {_clean(pivot):g} = {_clean(x[col], 8):g}"
            )
            step = {
                "type": "back_substitute",
                "row": i,
                "column": col,
                "variable": col,
                "pivot": _clean(pivot),
                "rhs_value": _clean(c[i]),
                "subtracted": _clean(subtracted),
                "terms": terms,
                "value": _clean(x[col], 10),
                "row_operation": f"x{col + 1} = ({_clean(c[i]):g} − {_clean(subtracted):g}) / {_clean(pivot):g}",
                "equation": equation,
                "title": f"Back-substitute x{col + 1}",
                "detail": equation + ("" if not free_columns else "  (free variables are set to 0 for this particular solution)"),
                "partial_solution": [_clean(v, 10) for v in x],
            }
            back_steps.append(step)
    result["back_substitution"] = back_steps

    if rank == n:
        status = "unique"
        unique = True
        message = (
            "Unique solution: rank(A) = number of unknowns = "
            f"{n}, so the columns of A are linearly independent and A is invertible."
        )
    else:
        status = "underdetermined"
        unique = False
        ns = null_space(M, tol=tol)
        result["null_space_basis"] = ns["basis"]
        message = (
            f"Under-determined system: rank(A) = {rank} < {n} unknowns, so {len(free_columns)} free variable(s) "
            f"(x{', x'.join(str(c + 1) for c in free_columns)}) exist and there are infinitely many solutions. "
            "One particular solution is shown with the free variables set to zero."
        )

    verification = verify_linear_solution(M, rhs, x, "Gaussian elimination with partial pivoting", verify_tol, unique=unique)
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


def gaussian_solve(A: Any, b: Any, tol: float = 1e-9) -> list[float]:
    """Convenience wrapper returning only the solution vector (raises if none exists)."""
    result = gaussian_elimination(A, b, tol=tol)
    if result["solution"] is None:
        raise MathError(result["message"], "INCONSISTENT_SYSTEM" if result["status"] == "inconsistent" else "NO_SOLUTION")
    return list(result["solution"])
