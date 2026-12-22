"""Module 3 & 4 support — matrices, determinants, inverses and subspaces.

The routines here deliberately implement the *manual* algorithms that the
syllabus expects students to understand:

* reduced row echelon form (RREF) by Gauss-Jordan elimination,
* determinant by row operations with partial pivoting,
* inverse by the row-reduction method ``[A | I] -> [I | A^-1]``,
* null space, column space, row space and left null space from the RREF.

NumPy is used only to *verify* the manual results (and for the singular values
that define the numerically robust 2-norm condition number).
"""

from __future__ import annotations

from typing import Any, Sequence

import numpy as np

from .exceptions import MathError

__all__ = [
    "DEFAULT_TOL",
    "as_matrix",
    "as_vector",
    "check_square",
    "rref",
    "rref_steps",
    "matrix_rank",
    "determinant",
    "determinant_by_cofactors",
    "adjugate",
    "inverse",
    "null_space",
    "column_space_basis",
    "row_space_basis",
    "left_null_space",
    "matrix_properties",
    "spaces_summary",
    "numpy_reference_solve",
]

DEFAULT_TOL = 1e-9


# --------------------------------------------------------------------------------------
# Validation / conversion
# --------------------------------------------------------------------------------------
def as_matrix(A: Any, name: str = "A", *, allow_complex: bool = False) -> np.ndarray:
    """Validate ``A`` as a non-empty, rectangular, finite 2-D matrix."""
    try:
        arr = np.array(A, dtype=complex if allow_complex else float)
    except (TypeError, ValueError):
        raise MathError(f"{name} must be a rectangular matrix of real numbers.", f"INVALID_{name}") from None
    if arr.ndim != 2 or arr.shape[0] == 0 or arr.shape[1] == 0:
        raise MathError(
            f"{name} must be a non-empty 2-D matrix (received an array with shape {arr.shape}).",
            f"INVALID_{name}",
        )
    if not allow_complex and not np.all(np.isfinite(arr)):
        raise MathError(f"{name} contains NaN or infinite entries.", f"NON_FINITE_{name}")
    if allow_complex and not np.all(np.isfinite(arr)):
        raise MathError(f"{name} contains NaN or infinite entries.", f"NON_FINITE_{name}")
    return arr


def as_vector(b: Any, name: str = "b") -> np.ndarray:
    """Validate ``b`` as a non-empty, finite 1-D vector (a column (m, 1) is accepted)."""
    try:
        arr = np.array(b, dtype=float)
    except (TypeError, ValueError):
        raise MathError(f"{name} must be a vector of real numbers.", f"INVALID_{name}") from None
    if arr.ndim == 2 and arr.shape[1] == 1:
        arr = arr[:, 0]
    if arr.ndim != 1 or arr.size == 0:
        raise MathError(f"{name} must be a non-empty 1-D vector (received shape {arr.shape}).", f"INVALID_{name}")
    if not np.all(np.isfinite(arr)):
        raise MathError(f"{name} contains NaN or infinite entries.", f"NON_FINITE_{name}")
    return arr


def check_square(A: Any, name: str = "A") -> np.ndarray:
    """Return ``A`` as a float matrix and require it to be square."""
    arr = as_matrix(A, name)
    if arr.shape[0] != arr.shape[1]:
        rows, cols = arr.shape
        raise MathError(
            f"{name} must be square for this operation (received a {rows}×{cols} matrix).",
            f"NON_SQUARE_{name}",
            {"rows": rows, "cols": cols},
        )
    return arr


def _tolerance(tol: float) -> float:
    try:
        value = float(tol)
    except (TypeError, ValueError):
        raise MathError("Tolerance must be a positive real number.", "INVALID_TOLERANCE") from None
    if not np.isfinite(value) or value <= 0:
        raise MathError("Tolerance must be a positive real number.", "INVALID_TOLERANCE")
    return value


# --------------------------------------------------------------------------------------
# RREF — the workhorse behind rank and subspace computations
# --------------------------------------------------------------------------------------
def rref(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Reduced row echelon form by Gauss-Jordan elimination with partial pivoting.

    Returns a dictionary with the reduced matrix ``R``, the pivot columns and
    the rank (number of pivots).  A column is considered a pivot column when
    its best available pivot exceeds ``tol`` in absolute value.
    """
    tol = _tolerance(tol)
    M = as_matrix(A).astype(float).copy()
    rows, cols = M.shape
    pivot_columns: list[int] = []
    pivot_rows: list[int] = []
    row = 0
    for col in range(cols):
        if row >= rows:
            break
        candidates = np.abs(M[row:, col])
        best = int(np.argmax(candidates))
        if candidates[best] <= tol:
            continue
        pivot_row = row + best
        if pivot_row != row:
            M[[row, pivot_row], :] = M[[pivot_row, row], :]
        pivot = M[row, col]
        M[row, :] = M[row, :] / pivot
        M[row, np.abs(M[row, :]) <= 1e-15] = 0.0
        factors = M[:, col].copy()
        factors[row] = 0.0
        nonzero = np.abs(factors) > 0.0
        if np.any(nonzero):
            M[nonzero, :] = M[nonzero, :] - np.outer(factors[nonzero], M[row, :])
        M[:, col] = 0.0
        M[row, col] = 1.0
        pivot_columns.append(col)
        pivot_rows.append(row)
        row += 1
    # Remove noise in non-pivot entries without touching genuine values.
    R = np.where(np.abs(M) <= 1e-13, 0.0, M)
    R[np.abs(R) < 1e-14] = 0.0
    return {
        "R": R,
        "pivot_columns": pivot_columns,
        "pivot_rows": pivot_rows,
        "rank": len(pivot_columns),
        "shape": (rows, cols),
    }


def matrix_rank(A: Any, tol: float = DEFAULT_TOL) -> int:
    """Rank of ``A`` = number of non-zero rows in its RREF (with threshold ``tol``)."""
    return int(rref(A, tol=tol)["rank"])


# --------------------------------------------------------------------------------------
# Determinant (row operations) and inverse (row-reduction method)
# --------------------------------------------------------------------------------------
def determinant(A: Any, tol: float = DEFAULT_TOL) -> float:
    """Determinant of a square matrix by Gaussian elimination with partial pivoting.

    The determinant is the product of the pivots multiplied by the sign of the
    row swaps.  A pivot with magnitude ``<= tol`` proves the matrix is singular
    (within the working precision) and the determinant is returned as ``0.0``.
    """
    tol = _tolerance(tol)
    M = check_square(A).astype(float).copy()
    n = M.shape[0]
    det = 1.0
    for k in range(n):
        candidates = np.abs(M[k:, k])
        best = int(np.argmax(candidates))
        if candidates[best] <= tol:
            return 0.0
        p = k + best
        if p != k:
            M[[k, p], :] = M[[p, k], :]
            det = -det
        pivot = M[k, k]
        det *= pivot
        if k + 1 < n:
            factors = M[k + 1 :, k] / pivot
            M[k + 1 :, k + 1 :] -= np.outer(factors, M[k, k + 1 :])
            M[k + 1 :, k] = 0.0
    return float(det)


def inverse(A: Any, tol: float = DEFAULT_TOL) -> np.ndarray:
    """Inverse by the row-reduction (Gauss-Jordan) method on ``[A | I]``.

    Raises
    ------
    MathError
        ``SINGULAR_MATRIX`` when a pivot is smaller than ``tol``: the inverse
        does not exist.
    """
    tol = _tolerance(tol)
    M = check_square(A).astype(float).copy()
    n = M.shape[0]
    aug = np.hstack([M, np.eye(n)])
    for col in range(n):
        candidates = np.abs(aug[col:, col])
        best = int(np.argmax(candidates))
        if candidates[best] <= tol:
            raise MathError(
                f"Matrix is singular: no usable pivot in column {col + 1}, so the inverse does not exist.",
                "SINGULAR_MATRIX",
                {"column": col + 1},
            )
        p = col + best
        if p != col:
            aug[[col, p], :] = aug[[p, col], :]
        aug[col, :] = aug[col, :] / aug[col, col]
        factors = aug[:, col].copy()
        factors[col] = 0.0
        nonzero = np.abs(factors) > 0.0
        if np.any(nonzero):
            aug[nonzero, :] -= np.outer(factors[nonzero], aug[col, :])
        aug[:, col] = 0.0
        aug[col, col] = 1.0
    return aug[:, n:]


# --------------------------------------------------------------------------------------
# Fundamental subspaces (Module 2 / 4)
# --------------------------------------------------------------------------------------
def null_space(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Basis of the null space ``N(A) = {x : Ax = 0}`` from the RREF of ``A``."""
    tol = _tolerance(tol)
    M = as_matrix(A).astype(float)
    rows, cols = M.shape
    red = rref(M, tol=tol)
    R = red["R"]
    pivot_columns = red["pivot_columns"]
    pivot_set = set(pivot_columns)
    free_columns = [c for c in range(cols) if c not in pivot_set]
    basis: list[list[float]] = []
    for free in free_columns:
        vec = np.zeros(cols)
        vec[free] = 1.0
        for row, pivot_col in enumerate(pivot_columns):
            vec[pivot_col] = -R[row, free]
        vec[np.abs(vec) < 1e-14] = 0.0
        basis.append([float(v) for v in vec])
    return {
        "basis": basis,
        "dimension": len(basis),
        "free_variables": free_columns,
        "pivot_columns": pivot_columns,
        "rank": len(pivot_columns),
        "nullity": len(free_columns),
        "note": (
            "N(A) = {0}: the columns of A are linearly independent."
            if not basis
            else f"N(A) has dimension {len(basis)}; every solution of Ax = 0 is a linear combination of this basis."
        ),
    }


def column_space_basis(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Basis of the column space (range) of ``A``: the pivot columns of ``A``."""
    M = as_matrix(A).astype(float)
    red = rref(M, tol=tol)
    basis = [M[:, c].tolist() for c in red["pivot_columns"]]
    return {
        "basis": basis,
        "dimension": len(basis),
        "pivot_columns": red["pivot_columns"],
        "note": "The pivot columns of A form a basis of the column space Col(A) = range(A).",
    }


def row_space_basis(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Basis of the row space of ``A``: the non-zero rows of its RREF."""
    M = as_matrix(A).astype(float)
    red = rref(M, tol=tol)
    basis = [red["R"][row, :].tolist() for row in red["pivot_rows"]]
    return {"basis": basis, "dimension": len(basis), "note": "Non-zero rows of RREF(A) form a basis of Row(A)."}


def left_null_space(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Basis of the left null space ``N(A^T)`` (load patterns in equilibrium)."""
    M = as_matrix(A).astype(float)
    result = null_space(M.T, tol=tol)
    result["note"] = "N(Aᵀ) is the orthogonal complement of the column space: vectors y with yᵀA = 0."
    return result


def spaces_summary(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Rank-Nullity summary of ``A`` (Module 4)."""
    M = as_matrix(A).astype(float)
    rows, cols = M.shape
    ns = null_space(M, tol=tol)
    cs = column_space_basis(M, tol=tol)
    rs = row_space_basis(M, tol=tol)
    lns = left_null_space(M, tol=tol)
    rank = ns["rank"]
    return {
        "rank": rank,
        "nullity": ns["nullity"],
        "num_columns": cols,
        "num_rows": rows,
        "rank_plus_nullity": rank + ns["nullity"],
        "rank_nullity_holds": rank + ns["nullity"] == cols,
        "theorem_statement": "For A ∈ ℝ^(m×n): rank(A) + nullity(A) = n.",
        "null_space": ns,
        "column_space": cs,
        "row_space": rs,
        "left_null_space": lns,
        "row_rank_equals_column_rank": rs["dimension"] == cs["dimension"],
        "row_space_plus_left_nullity": rs["dimension"] + lns["dimension"],
        "row_space_decomposition_holds": rs["dimension"] + lns["dimension"] == rows,
    }


# --------------------------------------------------------------------------------------
# Matrix properties and NumPy reference solver
# --------------------------------------------------------------------------------------
def matrix_properties(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Determinant, rank, invertibility, norms and conditioning of ``A``."""
    tol = _tolerance(tol)
    M = as_matrix(A).astype(float)
    rows, cols = M.shape
    rank = matrix_rank(M, tol=tol)
    square = rows == cols
    det = float(determinant(M, tol=tol)) if square else None
    trace = float(np.trace(M)) if square else None
    singular_values = np.linalg.svd(M, compute_uv=False)
    sigma_max = float(singular_values[0]) if singular_values.size else 0.0
    sigma_min = float(singular_values[-1]) if singular_values.size else 0.0
    if sigma_max <= 0.0 or sigma_min <= tol * max(1.0, sigma_max):
        condition_number = None
    else:
        condition_number = float(sigma_max / sigma_min)
    symmetric = square and bool(np.allclose(M, M.T, atol=1e-10, rtol=0))
    invertible = square and rank == rows
    return {
        "rows": rows,
        "cols": cols,
        "shape": [rows, cols],
        "size": rows * cols,
        "is_square": square,
        "rank": rank,
        "nullity": cols - rank,
        "rank_deficiency": min(rows, cols) - rank,
        "trace": trace,
        "determinant": det,
        "invertible": invertible,
        "singular": (square and not invertible),
        "symmetric": symmetric,
        "condition_number": condition_number,
        "singular_values": [float(s) for s in singular_values],
        "sigma_max": sigma_max,
        "sigma_min": sigma_min,
        "frobenius_norm": float(np.linalg.norm(M, "fro")),
        "one_norm": float(np.linalg.norm(M, 1)),
        "inf_norm": float(np.linalg.norm(M, np.inf)),
        "spectral_norm": sigma_max,
        "max_abs": float(np.max(np.abs(M))),
        "tolerance": tol,
    }


def numpy_reference_solve(A: Any, b: Any) -> dict[str, Any]:
    """Independent reference solution using LAPACK (``solve`` or ``lstsq``).

    * Square and non-singular  → ``numpy.linalg.solve`` (LU factorisation).
    * Anything else             → ``numpy.linalg.lstsq`` (minimum-norm least squares).

    This routine is **only** used to verify the manually implemented solvers.
    """
    M = as_matrix(A).astype(float)
    rhs = as_vector(b)
    rows, cols = M.shape
    if rows != rhs.size:
        raise MathError(
            f"Dimension mismatch: A is {rows}×{cols} but b has {rhs.size} entries (expected {rows}).",
            "DIMENSION_MISMATCH",
        )
    method = "numpy.linalg.solve"
    try:
        if rows == cols and np.linalg.matrix_rank(M) == cols:
            solution = np.linalg.solve(M, rhs)
        else:
            raise np.linalg.LinAlgError("not square non-singular")
    except np.linalg.LinAlgError:
        method = "numpy.linalg.lstsq"
        solution = np.linalg.lstsq(M, rhs, rcond=None)[0]
    residual = M @ solution - rhs
    return {
        "method": method,
        "solution": [float(v) for v in solution],
        "residual_inf": float(np.max(np.abs(residual))) if residual.size else 0.0,
    }

# --------------------------------------------------------------------------------------
# Step-by-step RREF (teaching trace)
# --------------------------------------------------------------------------------------
def _snap_matrix(matrix: np.ndarray, digits: int = 10) -> list[list[float]]:
    rows: list[list[float]] = []
    for row in matrix:
        cleaned: list[float] = []
        for value in row:
            number = float(value)
            if abs(number) < 1e-13:
                cleaned.append(0.0)
            else:
                rounded = round(number, digits)
                cleaned.append(0.0 if rounded == 0 else float(rounded))
        rows.append(cleaned)
    return rows


def rref_steps(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Gauss-Jordan reduction to RREF with a snapshot after every row operation.

    Returns ``{"steps", "rref", "pivot_columns", "rank", "pivot_rows"}`` where
    each step has ``type`` ∈ {"start", "no_pivot", "swap", "normalize",
    "eliminate", "done"}, a human readable ``title``/``detail``, the
    ``row_operation`` and the matrix snapshot after the operation.
    """
    tol = _tolerance(tol)
    M = as_matrix(A).astype(float).copy()
    rows, cols = M.shape
    steps: list[dict[str, Any]] = [
        {
            "type": "start",
            "title": "Starting matrix",
            "detail": f"Applying Gauss-Jordan elimination to a {rows}×{cols} matrix with tolerance {tol:.0e}.",
            "row_operation": None,
            "matrix": _snap_matrix(M),
        }
    ]
    pivot_columns: list[int] = []
    pivot_rows: list[int] = []
    row = 0
    for col in range(cols):
        if row >= rows:
            break
        candidates = np.abs(M[row:, col])
        best = int(np.argmax(candidates))
        if candidates[best] <= tol:
            steps.append(
                {
                    "type": "no_pivot",
                    "column": col,
                    "title": f"Column {col + 1}: no pivot",
                    "detail": (
                        f"Every entry from row {row + 1} down in column {col + 1} is ≤ {tol:.0e} in absolute value. "
                        "Column is skipped; the next column is examined."
                    ),
                    "row_operation": None,
                    "matrix": _snap_matrix(M),
                }
            )
            continue
        pivot_row = row + best
        if pivot_row != row:
            M[[row, pivot_row], :] = M[[pivot_row, row], :]
            steps.append(
                {
                    "type": "swap",
                    "column": col,
                    "row": row,
                    "other_row": pivot_row,
                    "title": f"Swap R{row + 1} ↔ R{pivot_row + 1}",
                    "detail": (
                        f"Largest available entry in column {col + 1} is {float(M[row, col]):.6g} "
                        f"(|{candidates[best]:.6g}|); bring it to the pivot position."
                    ),
                    "row_operation": f"R{row + 1} ↔ R{pivot_row + 1}",
                    "matrix": _snap_matrix(M),
                }
            )
        pivot = float(M[row, col])
        if abs(pivot - 1.0) > 1e-15:
            M[row, :] = M[row, :] / pivot
            M[row, np.abs(M[row, :]) <= 1e-15] = 0.0
            steps.append(
                {
                    "type": "normalize",
                    "column": col,
                    "row": row,
                    "pivot": pivot,
                    "title": f"Normalise R{row + 1} (pivot {pivot:.6g} → 1)",
                    "detail": f"Divide row {row + 1} by its pivot {pivot:.6g} so that the pivot entry becomes 1.",
                    "row_operation": f"R{row + 1} ← R{row + 1} / ({pivot:.6g})",
                    "matrix": _snap_matrix(M),
                }
            )
        for target in range(rows):
            if target == row:
                continue
            factor = float(M[target, col])
            if abs(factor) <= 1e-15:
                continue
            M[target, :] = M[target, :] - factor * M[row, :]
            M[target, col] = 0.0
            M[target, np.abs(M[target, :]) <= 1e-15] = 0.0
            steps.append(
                {
                    "type": "eliminate",
                    "column": col,
                    "row": target,
                    "pivot_row": row,
                    "multiplier": factor,
                    "title": f"Eliminate a[{target + 1},{col + 1}] using R{row + 1}",
                    "detail": (
                        f"Entry a[{target + 1},{col + 1}] = {factor:.6g}. Subtract {factor:.6g} × R{row + 1} "
                        f"from R{target + 1} to create a zero in the pivot column."
                    ),
                    "row_operation": f"R{target + 1} ← R{target + 1} − ({factor:.6g})·R{row + 1}",
                    "matrix": _snap_matrix(M),
                }
            )
        pivot_columns.append(col)
        pivot_rows.append(row)
        row += 1
    R = np.where(np.abs(M) <= 1e-13, 0.0, M)
    steps.append(
        {
            "type": "done",
            "title": "Reduced row echelon form reached",
            "detail": (
                f"rank = {len(pivot_columns)}; pivot columns = "
                + (", ".join(str(c + 1) for c in pivot_columns) if pivot_columns else "none")
                + "."
            ),
            "row_operation": None,
            "matrix": _snap_matrix(R),
        }
    )
    return {
        "steps": steps,
        "rref": [[float(v) for v in r] for r in R],
        "pivot_columns": pivot_columns,
        "pivot_rows": pivot_rows,
        "rank": len(pivot_columns),
        "shape": {"rows": rows, "cols": cols},
        "tolerance": tol,
    }


# --------------------------------------------------------------------------------------
# Cofactor expansion and adjoint method (Module 3)
# --------------------------------------------------------------------------------------
def _cofactor_determinant(matrix: np.ndarray) -> float:
    n = matrix.shape[0]
    if n == 1:
        return float(matrix[0, 0])
    if n == 2:
        return float(matrix[0, 0] * matrix[1, 1] - matrix[0, 1] * matrix[1, 0])
    total = 0.0
    for j in range(n):
        entry = float(matrix[0, j])
        if entry == 0.0:
            continue
        minor = np.delete(np.delete(matrix, 0, axis=0), j, axis=1)
        total += ((-1.0) ** j) * entry * _cofactor_determinant(minor)
    return float(total)


def determinant_by_cofactors(A: Any) -> dict[str, Any]:
    """Determinant by Laplace (cofactor) expansion along the first row.

    Intended for small matrices (n ≤ 6) as the manual counterpart of the
    row-reduction determinant.  The result is checked against NumPy.
    """
    M = check_square(A).astype(float)
    n = M.shape[0]
    if n > 6:
        raise MathError(
            "Cofactor expansion is only practical for matrices up to 6×6; use the row-reduction determinant instead.",
            "MATRIX_TOO_LARGE",
            {"size": n, "max_size": 6},
        )
    value = _cofactor_determinant(M)
    numpy_value = float(np.linalg.det(M))
    tolerance = 1e-8 * max(1.0, abs(numpy_value), abs(value))
    return {
        "value": value,
        "size": n,
        "method": "Laplace (cofactor) expansion along the first row",
        "numpy_value": numpy_value,
        "abs_difference": float(abs(value - numpy_value)),
        "matches_numpy": bool(abs(value - numpy_value) <= tolerance),
    }


def adjugate(A: Any, tol: float = DEFAULT_TOL) -> dict[str, Any]:
    """Adjoint (adjugate) matrix and inverse by the adjoint method ``A⁻¹ = adj(A)/det(A)``.

    The cofactor matrix ``C`` has entries ``C[i,j] = (−1)^(i+j)·M_ij`` and
    ``adj(A) = Cᵀ``.  When ``det(A) = 0`` within tolerance the matrix is
    singular and no inverse is returned.
    """
    tol = _tolerance(tol)
    M = check_square(A).astype(float)
    n = M.shape[0]
    if n > 6:
        raise MathError(
            "The adjoint method is only practical for matrices up to 6×6; use row reduction for larger matrices.",
            "MATRIX_TOO_LARGE",
            {"size": n, "max_size": 6},
        )
    if n == 1:
        cofactors = np.ones((1, 1))
        det = float(M[0, 0])
    else:
        cofactors = np.zeros((n, n))
        for i in range(n):
            for j in range(n):
                minor = np.delete(np.delete(M, i, axis=0), j, axis=1)
                cofactors[i, j] = ((-1.0) ** (i + j)) * _cofactor_determinant(minor)
        det = float(sum(M[0, j] * cofactors[0, j] for j in range(n)))
    adj = cofactors.T
    singular = abs(det) <= tol * max(1.0, float(np.max(np.abs(M))) ** n)
    inverse_matrix = None
    residual = None
    if not singular and abs(det) > 0:
        inverse_matrix = adj / det
        residual = float(np.max(np.abs(M @ inverse_matrix - np.eye(n))))
    verified = bool(inverse_matrix is not None and residual is not None and residual <= max(1e-9, 1e-8 * max(1.0, float(np.max(np.abs(M))) ** n * float(np.max(np.abs(inverse_matrix))))))
    return {
        "cofactor_matrix": _snap_matrix(cofactors),
        "adjugate": _snap_matrix(adj),
        "determinant": det,
        "singular": bool(singular),
        "inverse": _snap_matrix(inverse_matrix) if inverse_matrix is not None else None,
        "identity_residual": residual,
        "verified": verified,
        "method": "A⁻¹ = adj(A) / det(A) with adj(A) = Cᵀ and cofactors C[i,j] = (−1)^(i+j)·M_ij",
        "note": (
            "det(A) = 0: the cofactor matrix still exists but the matrix has no inverse."
            if singular
            else "A·A⁻¹ was multiplied out and compared with the identity matrix."
        ),
    }
