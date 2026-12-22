"""Module 6 & 7 — eigenvalues, eigenvectors, eigenspaces and diagonalization.

Contents
--------
* :func:`faddeev_leverrier` — characteristic polynomial ``det(λI − A)`` from
  the Faddeev-LeVerrier recurrence (manual, used for n ≤ 6).
* :func:`characteristic_polynomial` — coefficients of ``det(λI − A)``.
* :func:`eigen_analysis` — eigenvalues, eigenvectors, eigenspaces with
  algebraic and geometric multiplicities, defect (diagonalizability test),
  diagonalization ``A = P D P⁻¹`` and verification of every eigenpair.
* :func:`power_iteration` — manual power iteration for the dominant eigenpair
  of a real symmetric matrix (independent numerical cross-check).

Eigenvalues are computed with LAPACK (``numpy.linalg.eig`` / ``eigvalsh``).
Eigenspaces are computed from the SVD null space of ``A − λI`` which stays
reliable for repeated and defective eigenvalues, unlike the raw eigenvector
columns returned for clustered eigenvalues.
"""

from __future__ import annotations

import cmath
import math
from typing import Any, Sequence

import numpy as np

from .exceptions import MathError
from .matrices import as_matrix, check_square, matrix_rank
from .verification import DEFAULT_VERIFY_TOL, verify_eigenpairs

__all__ = [
    "faddeev_leverrier",
    "characteristic_polynomial",
    "eigen_analysis",
    "power_iteration",
    "to_complex",
    "cnum",
]

_REAL_IMAG_TOL = 1e-9


# --------------------------------------------------------------------------------------
# Complex number helpers (JSON safe)
# --------------------------------------------------------------------------------------
def cnum(value: Any, digits: int = 10) -> dict[str, float]:
    """Convert a number to ``{"re": …, "im": …}`` with tiny imaginary parts removed."""
    z = complex(value)
    scale = max(1.0, abs(z))
    if abs(z.imag) <= _REAL_IMAG_TOL * scale:
        z = complex(z.real, 0.0)
    if abs(z.real) <= 1e-13 * max(1.0, abs(z.imag)):
        z = complex(0.0, z.imag)
    re = 0.0 if abs(round(z.real, digits)) < 5e-13 else round(z.real, digits)
    im = 0.0 if abs(round(z.imag, digits)) < 5e-13 else round(z.imag, digits)
    return {"re": float(re), "im": float(im)}


def _cvec(vector: np.ndarray, digits: int = 10) -> list[dict[str, float]]:
    return [cnum(v, digits) for v in vector]


def to_complex(value: Any) -> complex:
    """Accept ``complex``, real number or ``{"re":…, "im":…}`` and return ``complex``."""
    if isinstance(value, dict):
        try:
            re = float(value.get("re", 0.0))
            im = float(value.get("im", 0.0))
        except (TypeError, ValueError):
            raise MathError("Complex number must be {'re': number, 'im': number}.", "INVALID_NUMBER") from None
        if not (math.isfinite(re) and math.isfinite(im)):
            raise MathError("Complex number components must be finite.", "NON_FINITE_NUMBER")
        return complex(re, im)
    try:
        z = complex(value)
    except (TypeError, ValueError):
        raise MathError(f"Cannot interpret {value!r} as a number.", "INVALID_NUMBER") from None
    if not (math.isfinite(z.real) and math.isfinite(z.imag)):
        raise MathError("Number must be finite.", "NON_FINITE_NUMBER")
    return z


def _clean_complex_vector(vector: np.ndarray, real_tol: float = 1e-8) -> tuple[list[Any], bool]:
    """Return a JSON-friendly vector and whether it is (numerically) real."""
    is_real = bool(np.max(np.abs(np.imag(vector))) <= real_tol * max(1.0, float(np.max(np.abs(vector)))))
    if is_real:
        return [cnum(v) for v in np.real(vector)], True
    return _cvec(vector), False


# --------------------------------------------------------------------------------------
# Characteristic polynomial (Module 7)
# --------------------------------------------------------------------------------------
def faddeev_leverrier(A: Any) -> list[float]:
    """Characteristic polynomial coefficients via the Faddeev-LeVerrier algorithm.

    For ``p(λ) = λⁿ + c₁λⁿ⁻¹ + … + c_n``::

        B₀ = I
        c_k = −(1/k) · tr(A · B_{k−1})
        B_k = A · B_{k−1} + c_k · I          (k = 1 … n)

    The last coefficient satisfies ``c_n = (−1)ⁿ det(A)`` and ``B_n = 0``
    (Cayley-Hamilton theorem).
    """
    M = check_square(A).astype(float)
    n = M.shape[0]
    B = np.eye(n)
    coefficients = [1.0]
    for k in range(1, n + 1):
        AB = M @ B
        c_k = -float(np.trace(AB)) / k
        coefficients.append(c_k)
        B = AB + c_k * np.eye(n)
    return coefficients


def characteristic_polynomial(A: Any, tol: float = 1e-9) -> dict[str, Any]:
    """Coefficients ``[1, c₁, …, c_n]`` of ``det(λI − A)``.

    Faddeev-LeVerrier is used for ``n ≤ 6``.  For larger matrices the
    recurrence loses accuracy quickly, so the coefficients are expanded from
    the eigenvalues computed by QR (``numpy.poly``); the method is reported
    with the result so the UI can state which algorithm produced it.
    """
    M = check_square(A).astype(float)
    n = M.shape[0]
    if n <= 6:
        raw = faddeev_leverrier(M)
        method = "Faddeev–LeVerrier recurrence"
        method_id = "faddeev-leverrier"
    else:
        raw = [float(v) for v in np.poly(M).real]
        method = "numpy.poly (coefficient expansion from QR eigenvalues; Faddeev–LeVerrier is numerically unstable for n > 6)"
        method_id = "numpy-poly"
    scale = max(1.0, max(abs(v) for v in raw))
    coeffs = [0.0 if abs(v) <= 1e-12 * scale else float(v) for v in raw]
    coeffs[0] = 1.0
    del tol  # reserved for future tolerance control
    return {
        "coeffs": coeffs,
        "degree": n,
        "method": method,
        "method_id": method_id,
        "variable": "λ",
        "equation": "det(λI − A) = 0",
    }


# --------------------------------------------------------------------------------------
# Power iteration (manual, independent cross-check for symmetric matrices)
# --------------------------------------------------------------------------------------
def power_iteration(A: Any, tol: float = 1e-10, max_iter: int = 2000) -> dict[str, Any]:
    """Dominant eigenpair of a real symmetric matrix by the power method.

    Starting from a deterministic vector, ``x_{k+1} = A x_k / ‖A x_k‖₂``
    converges to an eigenvector of the eigenvalue with the largest absolute
    value.  The eigenvalue is estimated with the Rayleigh quotient
    ``λ = xᵀ A x / xᵀ x``.
    """
    M = check_square(A).astype(float)
    n = M.shape[0]
    if not np.allclose(M, M.T, atol=1e-10, rtol=0):
        raise MathError("Power iteration in STRUCTURA is only applied to real symmetric matrices.", "NOT_SYMMETRIC")
    scale = float(np.linalg.norm(M, 2))
    if scale == 0.0:
        return {
            "method": "Power iteration (Rayleigh quotient)",
            "converged": True,
            "iterations": 0,
            "eigenvalue": 0.0,
            "eigenvector": [cnum(v) for v in np.eye(n)[0]],
            "residual": 0.0,
            "verified": True,
            "message": "A is the zero matrix: every vector is an eigenvector with eigenvalue 0.",
        }
    # Deterministic, non-symmetric start vector to avoid unlucky orthogonality.
    x = np.array([1.0 + 0.37 * (i + 1) for i in range(n)], dtype=float)
    x /= np.linalg.norm(x)
    eigenvalue = float(x @ (M @ x))
    residual = float("inf")
    converged = False
    iterations = 0
    for k in range(1, max_iter + 1):
        iterations = k
        y = M @ x
        norm_y = float(np.linalg.norm(y))
        if norm_y == 0.0:
            eigenvalue = 0.0
            residual = 0.0
            converged = True
            break
        x_new = y / norm_y
        # Keep a consistent sign to avoid oscillation between x and −x.
        if float(x_new @ x) < 0:
            x_new = -x_new
        eigenvalue = float(x_new @ (M @ x_new))
        residual = float(np.linalg.norm(M @ x_new - eigenvalue * x_new))
        x = x_new
        if residual <= tol * max(1.0, abs(eigenvalue), scale):
            converged = True
            break
    bound = max(1e-12, tol * max(1.0, abs(eigenvalue), scale))
    return {
        "method": "Power iteration with Rayleigh quotient",
        "converged": converged,
        "iterations": iterations,
        "eigenvalue": eigenvalue,
        "eigenvector": [cnum(v) for v in x],
        "residual": residual,
        "bound": bound,
        "verified": bool(residual <= bound),
        "tolerance": tol,
        "message": (
            f"Power iteration {'converged' if converged else 'did not converge'} in {iterations} iteration(s) to "
            f"λ ≈ {eigenvalue:.10g} (dominant eigenvalue, |λ| = {abs(eigenvalue):.6g})."
        ),
    }


# --------------------------------------------------------------------------------------
# Eigenspaces via SVD null space
# --------------------------------------------------------------------------------------
def _eigenspace(M: np.ndarray, lam: complex, tol: float) -> list[np.ndarray]:
    """Orthonormal basis of ``N(M − λI)`` computed from the SVD of ``M − λI``."""
    n = M.shape[0]
    shifted = M.astype(complex) - lam * np.eye(n)
    _, s, vh = np.linalg.svd(shifted)
    threshold = max(tol, max(shifted.shape) * np.finfo(float).eps * (float(s[0]) if s.size else 0.0))
    rank = int(np.sum(s > threshold))
    basis: list[np.ndarray] = []
    for i in range(rank, n):
        vec = vh[i, :].conj().copy()
        norm = np.linalg.norm(vec)
        if norm == 0:
            continue
        vec /= norm
        # Fix the arbitrary phase: make the largest component real and positive.
        pivot = int(np.argmax(np.abs(vec)))
        phase = vec[pivot] / abs(vec[pivot])
        vec = vec / phase
        vec.real[np.abs(vec.real) < 1e-14] = 0.0
        vec.imag[np.abs(vec.imag) < 1e-14] = 0.0
        basis.append(vec)
    return basis


def _cluster_eigenvalues(values: np.ndarray, cluster_tol: float) -> list[dict[str, Any]]:
    clusters: list[dict[str, Any]] = []
    for index, value in enumerate(values):
        z = complex(value)
        placed = False
        for cluster in clusters:
            if abs(z - cluster["members"][0]) <= cluster_tol:
                cluster["members"].append(z)
                placed = True
                break
        if not placed:
            clusters.append({"members": [z], "first_index": index})
    for cluster in clusters:
        cluster["value"] = complex(np.mean(np.array(cluster["members"], dtype=complex)))
    return clusters


def eigen_analysis(
    A: Any,
    tol: float = 1e-9,
    verify_tol: float = DEFAULT_VERIFY_TOL,
    include_diagonalization: bool = True,
    with_power_iteration: bool = True,
) -> dict[str, Any]:
    """Full eigen-analysis of a square real matrix.

    Returns eigenvalues (distinct values with algebraic/geometric multiplicity),
    eigenspace bases, diagonalizability with ``P``, ``D``, ``P⁻¹`` (when the
    matrix is diagonalizable), invariants, characteristic polynomial and an
    independent verification report.
    """
    M = check_square(A, "A").astype(float)
    n = M.shape[0]
    symmetric = bool(np.allclose(M, M.T, atol=1e-10, rtol=0))

    values, _ = np.linalg.eig(M)
    order = sorted(range(n), key=lambda i: (-abs(values[i]), -values[i].real, -values[i].imag))
    values = values[order]

    eig_scale = max(1.0, float(np.max(np.abs(values))))
    cluster_tol = 1e-7 * eig_scale
    clusters = _cluster_eigenvalues(values, cluster_tol)

    eigen_rows: list[dict[str, Any]] = []
    pairs: list[dict[str, Any]] = []
    all_basis: list[np.ndarray] = []
    all_lambdas: list[complex] = []
    diagonalizable = True

    norm_a = float(np.linalg.norm(M, 2))
    for cluster in clusters:
        lam = cluster["value"]
        alg = len(cluster["members"])
        basis = _eigenspace(M, lam, tol)
        geo = len(basis)
        defect = alg - geo
        if defect != 0:
            diagonalizable = False

        is_real = abs(lam.imag) <= 1e-8 * max(1.0, abs(lam))
        lambda_json = {"re": float(lam.real), "im": 0.0 if is_real else float(lam.imag)}
        real_value = abs(lam.imag) <= 1e-12 * max(1.0, abs(lam))
        lam_for_json = complex(lam.real, 0.0) if real_value else lam

        basis_json: list[list[Any]] = []
        basis_max_residual = 0.0
        for vec in basis:
            residual = float(np.linalg.norm(M @ vec - lam * vec))
            basis_max_residual = max(basis_max_residual, residual)
            vec_json, _ = _clean_complex_vector(vec)
            basis_json.append(vec_json)
            pairs.append({"value": lam, "vector": vec})
            all_basis.append(vec)
            all_lambdas.append(lam)

        bound = max(1e-12, verify_tol * max(1.0, norm_a))
        eigen_rows.append(
            {
                "index": cluster["first_index"],
                "value": lambda_json,
                "is_real": bool(is_real),
                "magnitude": float(abs(lam)),
                "argument_deg": float(math.degrees(cmath.phase(lam))) if abs(lam) > 0 else 0.0,
                "algebraic_multiplicity": alg,
                "geometric_multiplicity": geo,
                "defect": defect,
                "diagonalizable_block": defect == 0,
                "eigenspace": {
                    "basis": basis_json,
                    "dimension": geo,
                    "is_real_space": bool(is_real),
                },
                "eigenvector_residual": basis_max_residual,
                "eigenvector_residual_ok": bool(basis_max_residual <= bound),
            }
        )

    eigen_verification = verify_eigenpairs(M, pairs, verify_tol)

    # ---- Characteristic polynomial ---------------------------------------------------
    char_poly = characteristic_polynomial(M, tol=tol)

    # ---- Invariants -----------------------------------------------------------------------
    trace = float(np.trace(M))
    det_numpy = float(np.linalg.det(M))
    sum_lambda = complex(np.sum(values))
    product_lambda = complex(np.prod(values))
    trace_ok = abs(sum_lambda - trace) <= max(1e-9, 1e-8 * max(1.0, abs(trace)))
    det_ok = abs(product_lambda - det_numpy) <= max(1e-9, 1e-8 * max(1.0, abs(det_numpy), abs(product_lambda)))

    # ---- Diagonalization ------------------------------------------------------------------
    diagonalization: dict[str, Any] = {
        "diagonalizable": bool(diagonalizable),
        "over": "ℂ",
        "real_diagonalizable": bool(diagonalizable and all(row["is_real"] for row in eigen_rows)),
        "symmetric": symmetric,
        "orthogonally_diagonalizable": bool(symmetric),
        "P": None,
        "D": None,
        "P_inverse": None,
        "residual_ap_pd": None,
        "residual_p_inv_ap_minus_d": None,
        "verified": None,
        "checks": [],
    }
    if diagonalizable and include_diagonalization:
        P = np.column_stack(all_basis)
        D = np.diag(np.array(all_lambdas, dtype=complex))
        residual_ap_pd = float(np.linalg.norm(M @ P - P @ D) / max(1.0, norm_a))
        checks = [
            {
                "name": "AP = PD",
                "value": residual_ap_pd,
                "bound": 1e-8,
                "passed": bool(residual_ap_pd <= 1e-8),
                "detail": "Columns of P are eigenvectors and D holds the matching eigenvalues.",
            }
        ]
        diagonalization.update(
            P=[_cvec(row) for row in P],
            D=[_cvec(row) for row in D],
            residual_ap_pd=residual_ap_pd,
        )
        if symmetric and np.allclose(P.conj().T @ P, np.eye(n), atol=1e-6):
            diagonalization["P_is_orthonormal"] = True
        try:
            P_inv = np.linalg.inv(P)
            residual_similarity = float(
                np.linalg.norm(P_inv @ M @ P - D, np.inf) / max(1.0, float(np.linalg.norm(D, np.inf)))
            )
            diagonalization.update(
                P_inverse=[_cvec(row) for row in P_inv],
                residual_p_inv_ap_minus_d=residual_similarity,
            )
            checks.append(
                {
                    "name": "P⁻¹AP = D",
                    "value": residual_similarity,
                    "bound": 1e-7,
                    "passed": bool(residual_similarity <= 1e-7),
                    "detail": "Direct similarity transformation reproduces the diagonal eigenvalue matrix.",
                }
            )
        except np.linalg.LinAlgError:
            checks.append(
                {
                    "name": "P⁻¹AP = D",
                    "value": float("inf"),
                    "bound": 1e-7,
                    "passed": False,
                    "detail": "P is numerically singular; the eigenvector matrix could not be inverted.",
                }
            )
        diagonalization["checks"] = checks
        diagonalization["verified"] = all(c["passed"] for c in checks)
        diagonalization["note"] = (
            "A = P D P⁻¹ with P built from n linearly independent eigenvectors."
            + (" P is orthogonal because A is symmetric." if diagonalization.get("P_is_orthonormal") else "")
        )
    elif diagonalizable and not include_diagonalization:
        diagonalization["note"] = "Diagonalization matrices were not requested."
    else:
        defective = [
            {
                "eigenvalue": row["value"],
                "algebraic": row["algebraic_multiplicity"],
                "geometric": row["geometric_multiplicity"],
            }
            for row in eigen_rows
            if row["defect"] != 0
        ]
        diagonalization["defective_eigenvalues"] = defective
        diagonalization["note"] = (
            "Not diagonalizable: at least one eigenvalue has geometric multiplicity smaller than its algebraic "
            "multiplicity, so there are fewer than n independent eigenvectors and P cannot be invertible."
        )
        diagonalization["verified"] = False

    # ---- Verification report -----------------------------------------------------------
    checks: list[dict[str, Any]] = []
    max_eigen_residual = eigen_verification["max_residual"]
    checks.append(
        {
            "name": "Eigenpair residuals ‖Av − λv‖₂",
            "value": max_eigen_residual,
            "bound": max(1e-12, verify_tol * max(1.0, norm_a)),
            "passed": bool(eigen_verification["verified"]),
            "detail": f"Worst residual over all {len(pairs)} basis eigenvector(s); tolerance {verify_tol:.0e}.",
        }
    )
    checks.append(
        {
            "name": "Σλᵢ = tr(A)",
            "value": float(abs(sum_lambda - trace)),
            "bound": max(1e-9, 1e-8 * max(1.0, abs(trace))),
            "passed": bool(trace_ok),
            "detail": f"Σλ = {sum_lambda.real:.10g}, tr(A) = {trace:.10g}.",
        }
    )
    checks.append(
        {
            "name": "Πλᵢ = det(A)",
            "value": float(abs(product_lambda - det_numpy)),
            "bound": max(1e-9, 1e-8 * max(1.0, abs(det_numpy), abs(product_lambda))),
            "passed": bool(det_ok),
            "detail": f"Πλ = {product_lambda.real:.10g}, det(A) = {det_numpy:.10g}.",
        }
    )
    if diagonalization.get("checks"):
        for check in diagonalization["checks"]:
            checks.append(check)

    # Characteristic polynomial residual (reported separately: ill-conditioned for large n)
    poly_at_eigenvalues = [abs(np.polyval(char_poly["coeffs"], lam)) for lam in values]
    poly_scale = sum(
        abs(coef) * (eig_scale ** (n - i)) for i, coef in enumerate(char_poly["coeffs"])
    )
    char_poly_residual = max(poly_at_eigenvalues) / max(1.0, poly_scale)
    char_poly_check = {
        "name": "p(λᵢ) = 0 (characteristic polynomial)",
        "value": char_poly_residual,
        "bound": max(1e-6, 1e-10 * (10 ** min(n, 8))) if n > 6 else 1e-8,
        "passed": bool(char_poly_residual <= (max(1e-6, 1e-10 * (10 ** min(n, 8))) if n > 6 else 1e-8)),
        "detail": (
            f"max |p(λᵢ)| / Σ|cₖ||λ|ᵏ = {char_poly_residual:.3e}. "
            + (
                "Polynomial coefficient evaluation is inherently ill-conditioned for larger matrices; the eigenpair residuals above are the authoritative check."
                if n > 6
                else "Coefficients were obtained with the Faddeev–LeVerrier recurrence."
            )
        ),
    }

    power = None
    if with_power_iteration and symmetric:
        try:
            power = power_iteration(M)
            real_values = [float(v.real) for v in values if abs(v.imag) <= 1e-9 * eig_scale]
            if power["verified"] and real_values:
                # The power method converges to an eigenvalue of largest absolute value;
                # with repeated |λ| either sign / multiplicity is a valid limit.
                largest_abs = max(abs(v) for v in real_values)
                dominant_candidates = [v for v in real_values if abs(abs(v) - largest_abs) <= 1e-6 * eig_scale]
                difference = min(abs(power["eigenvalue"] - candidate) for candidate in dominant_candidates)
                bound = max(1e-6 * eig_scale, power.get("bound", 1e-8))
                checks.append(
                    {
                        "name": "Power iteration (Rayleigh quotient)",
                        "value": difference,
                        "bound": bound,
                        "passed": bool(difference <= bound),
                        "detail": (
                            f"Independent power iteration converged to λ = {power['eigenvalue']:.10g} "
                            f"(residual {power['residual']:.2e}); target |λ|max = {largest_abs:.10g}."
                        ),
                    }
                )
        except MathError:
            power = None

    verified = all(check["passed"] for check in checks)
    return {
        "shape": {"rows": n, "cols": n},
        "symmetric": symmetric,
        "eigenvalues": eigen_rows,
        "num_distinct_eigenvalues": len(eigen_rows),
        "diagonalizable": bool(diagonalizable),
        "diagonalization": diagonalization,
        "characteristic_polynomial": {**char_poly, "residual_check": char_poly_check},
        "invariants": {
            "trace": trace,
            "sum_eigenvalues": {"re": float(sum_lambda.real), "im": 0.0 if abs(sum_lambda.imag) < 1e-9 else float(sum_lambda.imag)},
            "determinant": det_numpy,
            "product_eigenvalues": {"re": float(product_lambda.real), "im": 0.0 if abs(product_lambda.imag) < 1e-9 else float(product_lambda.imag)},
            "rank": matrix_rank(M, tol=tol),
            "nullity": int(np.sum(np.abs(values) <= tol * max(1.0, eig_scale))),
            "trace_matches": bool(trace_ok),
            "determinant_matches": bool(det_ok),
        },
        "power_iteration": power,
        "verification": {
            "verified": bool(verified),
            "checks": checks,
            "eigenpair_max_residual": max_eigen_residual,
            "tolerance": verify_tol,
            "characteristic_polynomial_check": char_poly_check,
            "status": "verified" if verified else "failed",
        },
        "algorithm": "Eigenvalues and eigenvectors: numpy.linalg.eig (LAPACK QR algorithm). Eigenspaces: SVD null space of A − λI. Characteristic polynomial: "
        + char_poly["method"]
        + ".",
    }
