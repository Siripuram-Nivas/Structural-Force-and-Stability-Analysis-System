"""Module 5 — Jacobi and Gauss-Seidel iterative methods.

Both methods split ``A = D + L + U`` (diagonal, strictly lower, strictly upper)
and repeatedly apply a fixed-point map:

* **Jacobi** — every component uses the *previous* iterate::

      x_i^(k+1) = ( b_i − Σ_{j≠i} a_ij x_j^(k) ) / a_ii

* **Gauss-Seidel** — components use the newest values as soon as they are
  available (in-place update)::

      x_i^(k+1) = ( b_i − Σ_{j<i} a_ij x_j^(k+1) − Σ_{j>i} a_ij x_j^(k) ) / a_ii

Convergence theory used by STRUCTURA (reported alongside every run):

* The iteration ``x^(k+1) = T x^(k) + c`` converges for **every** starting
  vector if and only if the spectral radius ``ρ(T) < 1``, where
  ``T_J = −D⁻¹(L+U)`` and ``T_GS = −(D+L)⁻¹U``.
* A strictly diagonally dominant coefficient matrix guarantees convergence of
  both Jacobi and Gauss-Seidel.
* For a symmetric positive definite matrix, Gauss-Seidel converges for every
  starting vector (Ostrowski-Reich theorem); Jacobi need not.

Iterative methods are only *suitable* for systems that satisfy these
conditions.  STRUCTURA therefore always reports the spectral radius and the
structural criteria, and it states very clearly when an iteration diverges or
does not converge within the iteration budget.  A non-converged run never
returns a "solution".
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from .exceptions import MathError
from .gaussian import _clean
from .matrices import as_matrix, as_vector, check_square, matrix_rank
from .verification import DEFAULT_VERIFY_TOL, residual_report, verify_linear_solution

__all__ = [
    "jacobi",
    "gauss_seidel",
    "iteration_matrix",
    "spectral_radius",
    "convergence_criteria",
    "solve_iterative",
]

METHOD_NAMES = {"jacobi": "Jacobi iteration", "gauss-seidel": "Gauss-Seidel iteration"}


def _split(A: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    D = np.diag(np.diag(A))
    L = np.tril(A, -1)
    U = np.triu(A, 1)
    return D, L, U


def iteration_matrix(A: Any, method: str) -> np.ndarray:
    """Return the iteration matrix ``T`` with ``e^(k+1) = T e^(k)``."""
    method = method.lower()
    if method not in METHOD_NAMES:
        raise MathError(f"Unknown iterative method '{method}'. Use 'jacobi' or 'gauss-seidel'.", "INVALID_METHOD")
    M = check_square(A).astype(float)
    D, L, U = _split(M)
    diagonal = np.diag(D)
    if np.any(np.abs(diagonal) <= 1e-14):
        bad = int(np.flatnonzero(np.abs(diagonal) <= 1e-14)[0]) + 1
        raise MathError(
            f"A has a zero diagonal entry at row {bad} (a_{bad}{bad} = 0). Both Jacobi and Gauss-Seidel require "
            "a_ii ≠ 0 for every row — reorder the equations or use a direct method.",
            "ZERO_DIAGONAL",
            {"row": bad},
        )
    if method == "jacobi":
        return np.eye(M.shape[0]) - np.linalg.solve(D, M)
    return -np.linalg.solve(D + L, U)


def spectral_radius(A: Any, method: str) -> float:
    """Spectral radius ``ρ(T)`` of the iteration matrix (convergence iff ``ρ < 1``)."""
    T = iteration_matrix(A, method)
    eigenvalues = np.linalg.eigvals(T)
    return float(np.max(np.abs(eigenvalues))) if eigenvalues.size else 0.0


def convergence_criteria(A: Any, method: str) -> dict[str, Any]:
    """Structural convergence criteria for Jacobi / Gauss-Seidel on ``A``."""
    method = method.lower()
    if method not in METHOD_NAMES:
        raise MathError(f"Unknown iterative method '{method}'. Use 'jacobi' or 'gauss-seidel'.", "INVALID_METHOD")
    M = check_square(A).astype(float)
    n = M.shape[0]
    T = iteration_matrix(M, method)
    rho = float(np.max(np.abs(np.linalg.eigvals(T)))) if n else 0.0

    diagonal = np.abs(np.diag(M))
    off_diagonal = np.sum(np.abs(M), axis=1) - diagonal
    strict_rows = diagonal > off_diagonal + 1e-12
    weak_rows = diagonal >= off_diagonal - 1e-12
    strictly_dominant = bool(np.all(strict_rows))
    irreducibly_dominant = bool(np.all(weak_rows) and np.any(strict_rows))
    symmetric = bool(np.allclose(M, M.T, atol=1e-10, rtol=0))
    positive_definite = bool(symmetric and np.all(np.linalg.eigvalsh(M) > 0)) if symmetric else False

    notes: list[str] = []
    if rho < 1:
        notes.append(f"The spectral radius ρ(T) = {rho:.6g} < 1, so the iteration converges for every starting vector.")
    else:
        notes.append(
            f"The spectral radius ρ(T) = {rho:.6g} ≥ 1: the iteration does not converge for arbitrary right-hand "
            "sides (it diverges for almost every starting vector)."
        )
    if strictly_dominant:
        notes.append("A is strictly diagonally dominant (row-wise): convergence is guaranteed for this method.")
    elif irreducibly_dominant:
        notes.append("A is irreducibly diagonally dominant: convergence is guaranteed.")
    if method == "gauss-seidel" and positive_definite:
        notes.append("A is symmetric positive definite: Gauss-Seidel converges for every starting vector (Ostrowski-Reich).")
    if method == "jacobi" and positive_definite:
        notes.append("A is symmetric positive definite: Jacobi is not guaranteed to converge (2D < A > 2n·D is required).")

    return {
        "method": method,
        "method_name": METHOD_NAMES[method],
        "spectral_radius": rho,
        "spectral_radius_lt_one": bool(rho < 1.0),
        "strictly_diagonally_dominant": strictly_dominant,
        "weakly_diagonally_dominant": bool(np.all(weak_rows)),
        "diagonally_dominant_rows": int(np.sum(strict_rows)),
        "num_rows": n,
        "symmetric": symmetric,
        "positive_definite": positive_definite,
        "convergence_guaranteed": bool(rho < 1.0),
        "sufficient_condition_holds": bool(strictly_dominant or (method == "gauss-seidel" and positive_definite)),
        "notes": notes,
    }


def _validate_options(tol: float, max_iter: int, x0: Any, n: int) -> tuple[float, int, np.ndarray]:
    try:
        tolerance = float(tol)
    except (TypeError, ValueError):
        raise MathError("Tolerance must be a positive number.", "INVALID_TOLERANCE") from None
    if not math.isfinite(tolerance) or tolerance <= 0:
        raise MathError("Tolerance must be a positive number.", "INVALID_TOLERANCE")
    if isinstance(max_iter, bool) or not isinstance(max_iter, (int, np.integer)):
        raise MathError("max_iter must be an integer.", "INVALID_MAX_ITER")
    max_iter = int(max_iter)
    if max_iter < 1 or max_iter > 200_000:
        raise MathError("max_iter must lie between 1 and 200000.", "INVALID_MAX_ITER")
    if x0 is None:
        start = np.zeros(n)
    else:
        start = as_vector(x0, "x0").astype(float)
        if start.size != n:
            raise MathError(f"Initial guess x0 must have {n} entries (received {start.size}).", "DIMENSION_MISMATCH")
    return tolerance, max_iter, start


def _trim_history(history: list[dict[str, float]]) -> list[dict[str, float]]:
    """Keep the payload small while preserving the convergence profile."""
    if len(history) <= 160:
        return history
    head = history[:20]
    tail = history[-120:]
    return head + [{"iteration": -1, "step_norm": -1.0, "residual_inf": -1.0, "residual_2": -1.0, "omitted": True}] + tail


def _iterate(A: Any, b: Any, method: str, tol: float, max_iter: int, x0: Any, verify_tol: float) -> dict[str, Any]:
    M = check_square(A, "A").astype(float)
    rhs = as_vector(b, "b")
    n = M.shape[0]
    if rhs.size != n:
        raise MathError(
            f"Dimension mismatch: A is {n}×{n} but b has {rhs.size} entries (expected {n}).",
            "DIMENSION_MISMATCH",
        )
    method = method.lower()
    if method not in METHOD_NAMES:
        raise MathError(f"Unknown iterative method '{method}'. Use 'jacobi' or 'gauss-seidel'.", "INVALID_METHOD")
    tolerance, max_iter, x = _validate_options(tol, max_iter, x0, n)
    criteria = convergence_criteria(M, method)

    b_scale = max(1.0, float(np.max(np.abs(rhs))))
    tolerance_used = tolerance * b_scale
    history: list[dict[str, float]] = []
    converged = False
    diverged = False
    blowup = 1e12 * max(1.0, float(np.linalg.norm(x, np.inf)))
    iterations = 0

    initial_residual = M @ x - rhs
    history.append(
        {
            "iteration": 0,
            "step_norm": 0.0,
            "residual_inf": float(np.max(np.abs(initial_residual))),
            "residual_2": float(np.linalg.norm(initial_residual)),
        }
    )

    for k in range(1, max_iter + 1):
        iterations = k
        if method == "jacobi":
            residual_free = rhs - M @ x + np.diag(M) * x  # b − (L+U)x
            x_new = residual_free / np.diag(M)
        else:
            x_new = x.copy()
            for i in range(n):
                left = float(np.dot(M[i, :i], x_new[:i])) if i > 0 else 0.0
                right = float(np.dot(M[i, i + 1 :], x[i + 1 :])) if i + 1 < n else 0.0
                x_new[i] = (float(rhs[i]) - left - right) / float(M[i, i])
        if not np.all(np.isfinite(x_new)):
            diverged = True
            x = x_new
            break
        diff = x_new - x
        step_norm = float(np.max(np.abs(diff)))
        residual = M @ x_new - rhs
        residual_inf = float(np.max(np.abs(residual)))
        residual_2 = float(np.linalg.norm(residual))
        history.append(
            {
                "iteration": k,
                "step_norm": step_norm,
                "residual_inf": residual_inf,
                "residual_2": residual_2,
            }
        )
        x = x_new
        if step_norm > blowup or not math.isfinite(step_norm):
            diverged = True
            break
        if residual_inf <= tolerance_used:
            converged = True
            break

    final_residual = M @ x - rhs
    residual_inf = float(np.max(np.abs(final_residual))) if np.all(np.isfinite(final_residual)) else float("inf")
    residual_2 = float(np.linalg.norm(final_residual)) if np.all(np.isfinite(final_residual)) else float("inf")

    if diverged:
        status = "diverged"
        message = (
            f"{METHOD_NAMES[method]} diverged after {iterations} iteration(s): the iterates grow without bound. "
            f"The spectral radius of the iteration matrix is ρ = {criteria['spectral_radius']:.6g} "
            f"({'≥ 1, so convergence is not expected' if criteria['spectral_radius'] >= 1 else 'unexpected divergence'}). "
            "No solution is reported. Use a direct method (Gaussian elimination, LU) or reorder/scale the system."
        )
    elif converged:
        status = "converged"
        message = (
            f"{METHOD_NAMES[method]} converged in {iterations} iteration(s): ‖Ax − b‖∞ = {residual_inf:.3e} ≤ "
            f"{tolerance_used:.3e}. Spectral radius ρ(T) = {criteria['spectral_radius']:.6g}."
        )
    else:
        status = "not_converged"
        message = (
            f"{METHOD_NAMES[method]} did NOT converge within {max_iter} iteration(s): the residual is still "
            f"{residual_inf:.3e} (target {tolerance_used:.3e}). Spectral radius ρ(T) = {criteria['spectral_radius']:.6g}. "
            "No solution is reported."
        )

    verification = None
    if converged:
        unique = matrix_rank(M) == n
        verification = verify_linear_solution(M, rhs, x, METHOD_NAMES[method], verify_tol, unique=unique)

    warnings: list[str] = []
    if not criteria["spectral_radius_lt_one"]:
        warnings.append(
            "The spectral radius of the iteration matrix is ≥ 1: the method is not guaranteed to converge for this system."
        )
    if status != "converged":
        warnings.append("The iteration did not produce a verified solution.")
    if verification is not None and not verification["verified"]:
        warnings.append("Verification FAILED — do not use this result.")

    solution = [_clean(v, 10) for v in x] if converged and np.all(np.isfinite(x)) else None
    return {
        "method": method,
        "method_name": METHOD_NAMES[method],
        "status": status,
        "converged": bool(converged),
        "diverged": bool(diverged),
        "iterations": iterations,
        "max_iterations": max_iter,
        "tolerance": tolerance,
        "tolerance_used": tolerance_used,
        "initial_guess": [_clean(v, 10) for v in (np.asarray(x0, dtype=float) if x0 is not None else np.zeros(n))],
        "solution": solution,
        "residual_inf": residual_inf,
        "residual_2": residual_2,
        "relative_residual": residual_inf / max(1e-300, float(np.linalg.norm(M, np.inf) * (np.linalg.norm(x, np.inf) if np.all(np.isfinite(x)) else 0.0) + np.linalg.norm(rhs, np.inf))),
        "history": _trim_history(history),
        "criteria": criteria,
        "spectral_radius": criteria["spectral_radius"],
        "verification": verification,
        "verified": bool(verification["verified"]) if verification is not None else False,
        "warnings": warnings,
        "message": message,
    }


def jacobi(
    A: Any,
    b: Any,
    tol: float = 1e-10,
    max_iter: int = 500,
    x0: Any = None,
    verify_tol: float = DEFAULT_VERIFY_TOL,
) -> dict[str, Any]:
    """Solve ``A x = b`` with the Jacobi iterative method."""
    return _iterate(A, b, "jacobi", tol, max_iter, x0, verify_tol)


def gauss_seidel(
    A: Any,
    b: Any,
    tol: float = 1e-10,
    max_iter: int = 500,
    x0: Any = None,
    verify_tol: float = DEFAULT_VERIFY_TOL,
) -> dict[str, Any]:
    """Solve ``A x = b`` with the Gauss-Seidel iterative method."""
    return _iterate(A, b, "gauss-seidel", tol, max_iter, x0, verify_tol)


def solve_iterative(
    A: Any,
    b: Any,
    method: str = "jacobi",
    tol: float = 1e-10,
    max_iter: int = 500,
    x0: Any = None,
) -> dict[str, Any]:
    """Dispatch to :func:`jacobi` or :func:`gauss_seidel`."""
    key = str(method).lower().replace("_", "-")
    if key in ("gaussseidel", "gs"):
        key = "gauss-seidel"
    if key == "jacobi":
        return jacobi(A, b, tol=tol, max_iter=max_iter, x0=x0)
    if key == "gauss-seidel":
        return gauss_seidel(A, b, tol=tol, max_iter=max_iter, x0=x0)
    raise MathError(f"Unknown iterative method '{method}'. Use 'jacobi' or 'gauss-seidel'.", "INVALID_METHOD")
