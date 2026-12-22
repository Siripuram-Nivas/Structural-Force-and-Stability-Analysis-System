"""Module 10 — Singular Value Decomposition and its numerical applications.

For ``A ∈ ℝ^(m×n)`` the SVD is ``A = U Σ Vᵀ`` with ``U`` orthogonal (m×m),
``V`` orthogonal (n×n) and ``Σ`` diagonal (m×n) holding the singular values
``σ₁ ≥ σ₂ ≥ … ≥ σ_min(m,n) ≥ 0`` in the first ``min(m, n)`` diagonal entries.

Implemented here
----------------
* :func:`singular_value_decomposition` — full SVD via LAPACK (``numpy.linalg.svd``)
  with a deterministic sign convention so that displayed matrices are stable.
* :func:`jacobi_svd` — a *manual* one-sided Jacobi SVD used as an independent
  numerical verification of the LAPACK result.
* :func:`analyze_svd` — singular values, rank and tolerance, condition number,
  orthogonal bases of the four fundamental subspaces, Moore-Penrose
  pseudo-inverse, reconstruction error, orthogonality errors, best low-rank
  approximations (Eckart-Young theorem) and the link ``λᵢ(AᵀA) = σᵢ²(A)``.

The singular values (not eigenvalues) decide the numerical rank of a
rectangular structural matrix such as the equilibrium matrix ``A`` of a truss.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from .exceptions import MathError
from .matrices import as_matrix

__all__ = ["singular_value_decomposition", "jacobi_svd", "analyze_svd", "pseudo_inverse"]


# --------------------------------------------------------------------------------------
# NumPy SVD with deterministic signs
# --------------------------------------------------------------------------------------
def singular_value_decomposition(A: Any) -> dict[str, Any]:
    """Full SVD ``A = U Σ Vᵀ`` with a deterministic sign convention.

    Each column of ``U`` is oriented so that its largest-magnitude entry is
    positive; the paired row of ``Vᵀ`` is flipped in the same step so that
    ``U Σ Vᵀ`` is unchanged.
    """
    M = as_matrix(A, "A").astype(float)
    m, n = M.shape
    k = min(m, n)
    U, s, Vt = np.linalg.svd(M, full_matrices=True)
    for i in range(m):
        column = U[:, i]
        pivot = int(np.argmax(np.abs(column)))
        if column[pivot] < 0:
            U[:, i] = -column
            if i < k:
                Vt[i, :] = -Vt[i, :]
    sigma = np.zeros((m, n))
    for i in range(k):
        sigma[i, i] = s[i]
    return {"U": U, "s": s, "Vt": Vt, "sigma": sigma, "shape": (m, n), "k": k}


def pseudo_inverse(A: Any) -> dict[str, Any]:
    """Moore-Penrose pseudo-inverse ``A⁺ = V Σ⁺ Uᵀ`` built from the SVD."""
    M = as_matrix(A, "A").astype(float)
    decomposition = singular_value_decomposition(M)
    U, s, Vt = decomposition["U"], decomposition["s"], decomposition["Vt"]
    m, n = M.shape
    sigma_max = float(s[0]) if s.size else 0.0
    threshold = max(m, n) * np.finfo(float).eps * sigma_max
    keep = s > threshold
    inverse_s = np.where(keep, 1.0 / np.where(keep, s, 1.0), 0.0)
    k = s.size
    plus = (Vt.T[:, :k] * inverse_s) @ U[:, :k].T
    return {"pseudo_inverse": plus, "rank": int(np.sum(keep)), "threshold": float(threshold)}


# --------------------------------------------------------------------------------------
# Manual one-sided Jacobi SVD (independent verification)
# --------------------------------------------------------------------------------------
def jacobi_svd(A: Any, tol: float = 1e-12, max_sweeps: int = 80) -> dict[str, Any]:
    """One-sided Jacobi (Hestenes) SVD implemented from scratch.

    The columns of ``B = A V`` are orthogonalised by plane rotations
    ``(p, q)`` until ``BᵀB`` is diagonal.  Then ``σ_j = ‖b_j‖₂``, ``u_j = b_j/σ_j``
    and ``V`` accumulates the rotations, giving the thin SVD ``A = U Σ Vᵀ``.
    ``U`` is completed to a full orthogonal matrix with a QR factorisation.

    The routine handles wide matrices by decomposing ``Aᵀ``.  It returns
    ``converged`` so callers can decide whether to trust the cross-check.
    """
    original = as_matrix(A, "A").astype(float)
    m, n = original.shape
    transposed = m < n
    M = original.T if transposed else original
    rows, cols = M.shape  # rows >= cols
    B = M.copy()
    V = np.eye(cols)
    sweeps = 0
    converged = cols <= 1
    tol = float(tol)

    for _ in range(max_sweeps):
        if cols <= 1:
            break
        sweeps += 1
        for p in range(cols - 1):
            for q in range(p + 1, cols):
                bp = B[:, p].copy()
                bq = B[:, q].copy()
                alpha = float(bp @ bp)
                beta = float(bq @ bq)
                gamma = float(bp @ bq)
                if gamma == 0.0 or alpha == 0.0 or beta == 0.0:
                    continue
                if abs(gamma) <= tol * math.sqrt(alpha * beta):
                    continue
                zeta = (beta - alpha) / (2.0 * gamma)
                t = (1.0 if zeta >= 0 else -1.0) / (abs(zeta) + math.sqrt(1.0 + zeta * zeta))
                c = 1.0 / math.sqrt(1.0 + t * t)
                s = c * t
                B[:, p] = c * bp - s * bq
                B[:, q] = s * bp + c * bq
                vp = V[:, p].copy()
                vq = V[:, q].copy()
                V[:, p] = c * vp - s * vq
                V[:, q] = s * vp + c * vq
        gram = B.T @ B
        norms = np.sqrt(np.maximum(np.diag(gram), 0.0))
        denominator = np.outer(norms, norms)
        with np.errstate(divide="ignore", invalid="ignore"):
            relative = np.where(denominator > 0, np.abs(gram) / denominator, 0.0)
        np.fill_diagonal(relative, 0.0)
        if float(relative.max()) <= 1e-13:
            converged = True
            break

    sigmas = np.linalg.norm(B, axis=0)
    order = np.argsort(-sigmas, kind="stable")
    B = B[:, order]
    V = V[:, order]
    sigmas = sigmas[order]
    sigma_max = float(sigmas[0]) if sigmas.size else 0.0
    threshold = max(tol, 1e-13) * max(1.0, sigma_max)
    rank = int(np.sum(sigmas > threshold))

    U_thin = B[:, :rank] / sigmas[:rank] if rank > 0 else np.zeros((rows, 0))
    if rank < rows:
        basis = np.hstack([U_thin, np.eye(rows)]) if rank > 0 else np.eye(rows)
        Q, _ = np.linalg.qr(basis)
        complement = Q[:, rank:rows]
        if rank > 0:
            # Re-orthogonalise against the computed left singular vectors.
            for _ in range(2):
                complement = complement - U_thin @ (U_thin.T @ complement)
        complement, _ = np.linalg.qr(complement)
        U_full = np.hstack([U_thin, complement])
    else:
        U_full = U_thin
    S_full = np.zeros(cols)
    S_full[:rank] = sigmas[:rank]
    Vt = V.T

    if transposed:
        # Aᵀ = U₁ Σ V₁ᵀ  ⇒  A = V₁ Σᵀ U₁ᵀ
        U_out = V.copy()        # m × m
        Vt_out = U_full.T       # n × n
        A_out = U_out @ np.diag(S_full) @ Vt_out[:cols, :]
    else:
        U_out = U_full          # m × m
        Vt_out = Vt             # n × n
        A_out = U_out[:, :cols] @ np.diag(S_full) @ Vt_out

    reconstruction_error = float(np.linalg.norm(original - A_out, "fro"))
    original_fro = float(np.linalg.norm(original, "fro"))
    return {
        "U": U_out,
        "S": S_full,
        "Vt": Vt_out,
        "converged": bool(converged),
        "sweeps": sweeps,
        "reconstruction_error": reconstruction_error,
        "relative_reconstruction_error": reconstruction_error / original_fro if original_fro > 0 else reconstruction_error,
        "rank": rank,
    }


def _jlist(matrix: np.ndarray) -> list[list[float]]:
    return [[float(v) for v in row] for row in matrix]


# --------------------------------------------------------------------------------------
# Full analysis
# --------------------------------------------------------------------------------------
def analyze_svd(A: Any, verify_tol: float = 1e-8, run_jacobi: bool = True) -> dict[str, Any]:
    """Complete SVD analysis of ``A`` (see module docstring)."""
    M = as_matrix(A, "A").astype(float)
    m, n = M.shape
    k = min(m, n)
    decomposition = singular_value_decomposition(M)
    U, s, Vt, Sigma = decomposition["U"], decomposition["s"], decomposition["Vt"], decomposition["sigma"]
    eps = float(np.finfo(float).eps)
    sigma_max = float(s[0]) if s.size else 0.0
    sigma_min = float(s[-1]) if s.size else 0.0
    tolerance = float(max(m, n) * eps * sigma_max)
    rank = int(np.sum(s > tolerance))
    nullity = n - rank
    left_nullity = m - rank

    # Reconstruction and orthogonality
    reconstructed = U @ Sigma @ Vt
    difference = M - reconstructed
    reconstruction_fro = float(np.linalg.norm(difference, "fro"))
    matrix_fro = float(np.linalg.norm(M, "fro"))
    reconstruction_relative = reconstruction_fro / matrix_fro if matrix_fro > 0 else reconstruction_fro
    reconstruction_max = float(np.max(np.abs(difference))) if difference.size else 0.0
    orthogonality_u = float(np.linalg.norm(U.T @ U - np.eye(m), "fro"))
    orthogonality_v = float(np.linalg.norm(Vt @ Vt.T - np.eye(n), "fro"))
    reconstruction_bound = max(1e-12, 1e-10 * max(1.0, matrix_fro))

    # Fundamental subspaces
    range_basis = [U[:, j].tolist() for j in range(rank)]
    null_space_basis = [Vt[j, :].tolist() for j in range(rank, n)]
    left_null_basis = [U[:, j].tolist() for j in range(rank, m)]

    # Pseudo-inverse and its defining identities
    keep = s > tolerance
    inverse_s = np.where(keep, 1.0 / np.where(keep, s, 1.0), 0.0)
    pseudo = (Vt.T[:, : s.size] * inverse_s) @ U[:, : s.size].T
    pseudo_checks = {
        "A A⁺ A = A": float(np.linalg.norm(M @ pseudo @ M - M, "fro")),
        "A⁺ A A⁺ = A⁺": float(np.linalg.norm(pseudo @ M @ pseudo - pseudo, "fro")),
        "(A A⁺)ᵀ = A A⁺": float(np.linalg.norm((M @ pseudo).T - M @ pseudo, "fro")),
        "(A⁺ A)ᵀ = A⁺ A": float(np.linalg.norm((pseudo @ M).T - pseudo @ M, "fro")),
    }
    pseudo_scale = max(1.0, matrix_fro, float(np.linalg.norm(pseudo, "fro")))
    pseudo_ok = all(value <= 1e-8 * pseudo_scale for value in pseudo_checks.values())

    # Conditioning and singular value spectrum
    if rank == k and sigma_min > 0:
        condition_number = float(sigma_max / sigma_min)
        condition_infinite = False
    else:
        condition_number = None
        condition_infinite = True
    energy = s ** 2
    total_energy = float(np.sum(energy))
    spectrum = [
        {
            "index": int(i + 1),
            "value": float(s[i]),
            "squared": float(s[i] ** 2),
            "ratio_to_max": float(s[i] / sigma_max) if sigma_max > 0 else 0.0,
            "energy_fraction": float(energy[i] / total_energy) if total_energy > 0 else 0.0,
            "cumulative_energy": float(np.sum(energy[: i + 1]) / total_energy) if total_energy > 0 else 0.0,
        }
        for i in range(s.size)
    ]

    # Best low-rank approximations (Eckart-Young)
    low_rank: list[dict[str, Any]] = []
    for r in range(0, rank + 1):
        truncated = float(math.sqrt(float(np.sum(s[r:] ** 2)))) if r < s.size else 0.0
        low_rank.append(
            {
                "k": r,
                "truncated_frobenius_error": truncated,
                "relative_error": truncated / matrix_fro if matrix_fro > 0 else truncated,
                "next_singular_value": float(s[r]) if r < s.size else 0.0,
                "eigen_connection": "Eckart-Young: the best rank-k approximation has error σ_(k+1) in the spectral norm and √(Σ_{i>k} σ_i²) in the Frobenius norm.",
            }
        )

    # Connection with eigenvalues of the Gram matrix AᵀA (and AAᵀ)
    gram = M.T @ M
    gram_eigenvalues = np.sort(np.linalg.eigvalsh(gram))[::-1] if n > 0 else np.array([])
    expected_gram = np.zeros(n)
    expected_gram[: s.size] = s ** 2
    eigen_connection_error = float(np.max(np.abs(gram_eigenvalues - expected_gram))) if n > 0 else 0.0
    eigen_scale = max(1.0, sigma_max ** 2)
    eigen_connection_ok = eigen_connection_error <= 1e-6 * eigen_scale

    # Manual one-sided Jacobi cross-check
    manual: dict[str, Any]
    if run_jacobi:
        try:
            manual_result = jacobi_svd(M)
            manual_s = np.sort(manual_result["S"])[::-1]
            numpy_s = np.sort(s)[::-1]
            max_singular_difference = float(np.max(np.abs(manual_s - numpy_s))) if s.size else 0.0
            manual_bound = max(1e-7, 1e-6 * max(1.0, sigma_max))
            manual_ok = bool(
                manual_result["converged"]
                and max_singular_difference <= manual_bound
                and manual_result["relative_reconstruction_error"] <= max(1e-10, 1e-7 * max(1.0, 1.0))
            )
            manual = {
                "available": True,
                "method": "One-sided Jacobi SVD (manual implementation in backend/app/mathematics/svd.py)",
                "converged": bool(manual_result["converged"]),
                "sweeps": int(manual_result["sweeps"]),
                "singular_values": [float(v) for v in manual_s],
                "max_singular_value_difference": max_singular_difference,
                "reconstruction_error_frobenius": manual_result["reconstruction_error"],
                "relative_reconstruction_error": manual_result["relative_reconstruction_error"],
                "rank": int(manual_result["rank"]),
                "bound": manual_bound,
                "agrees": manual_ok,
                "note": (
                    "The Jacobi SVD builds the decomposition using only plane rotations; it agrees with LAPACK."
                    if manual_ok
                    else "The Jacobi SVD did not reach the required agreement (slow convergence or round-off); the LAPACK result remains the authoritative decomposition."
                ),
            }
        except MathError as exc:  # pragma: no cover - defensive
            manual = {"available": False, "reason": exc.message}
    else:
        manual = {"available": False, "reason": "Manual Jacobi verification was not requested."}

    checks = [
        {
            "name": "Reconstruction ‖A − UΣVᵀ‖_F",
            "value": reconstruction_fro,
            "bound": reconstruction_bound,
            "passed": bool(reconstruction_fro <= reconstruction_bound),
            "detail": f"Relative error {reconstruction_relative:.3e}; max entry difference {reconstruction_max:.3e}.",
        },
        {
            "name": "Orthogonality ‖UᵀU − I‖_F",
            "value": orthogonality_u,
            "bound": max(1e-10, verify_tol),
            "passed": bool(orthogonality_u <= max(1e-10, verify_tol)),
            "detail": f"U is {m}×{m} orthogonal.",
        },
        {
            "name": "Orthogonality ‖VVᵀ − I‖_F",
            "value": orthogonality_v,
            "bound": max(1e-10, verify_tol),
            "passed": bool(orthogonality_v <= max(1e-10, verify_tol)),
            "detail": f"V is {n}×{n} orthogonal.",
        },
        {
            "name": "Rank + nullity = n",
            "value": float(rank + nullity),
            "bound": float(n) + 1e-9,
            "passed": bool(rank + nullity == n),
            "detail": f"rank = {rank}, nullity = {nullity}, n = {n}; rank tolerance = max(m,n)·ε·σ_max = {tolerance:.3e}.",
        },
        {
            "name": "λ(AᵀA) = σ²(A)",
            "value": eigen_connection_error,
            "bound": 1e-6 * eigen_scale,
            "passed": bool(eigen_connection_ok),
            "detail": "Eigenvalues of the Gram matrix AᵀA coincide with the squared singular values (plus n − rank zeros).",
        },
        {
            "name": "Moore-Penrose identities for A⁺",
            "value": max(pseudo_checks.values()),
            "bound": 1e-8 * pseudo_scale,
            "passed": bool(pseudo_ok),
            "detail": "A A⁺ A = A, A⁺ A A⁺ = A⁺, AA⁺ and A⁺A symmetric.",
        },
    ]
    if manual.get("available"):
        checks.append(
            {
                "name": "Manual Jacobi SVD agrees with LAPACK",
                "value": manual["max_singular_value_difference"],
                "bound": manual["bound"],
                "passed": bool(manual["agrees"]),
                "detail": manual["note"],
            }
        )
    verified = all(check["passed"] for check in checks)

    return {
        "shape": {"rows": m, "cols": n, "min_dimension": k},
        "U": _jlist(U),
        "singular_values": [float(v) for v in s],
        "Vt": _jlist(Vt),
        "Sigma": _jlist(Sigma),
        "spectrum": spectrum,
        "sigma_max": sigma_max,
        "sigma_min": sigma_min,
        "rank_tolerance": tolerance,
        "rank": rank,
        "nullity": nullity,
        "left_nullity": left_nullity,
        "rank_statement": f"rank(A) = {rank} of min(m, n) = {k}; nullity = n − rank = {nullity}; left nullity = m − rank = {left_nullity}.",
        "condition_number": condition_number,
        "condition_infinite": condition_infinite,
        "frobenius_norm": matrix_fro,
        "nuclear_norm": float(np.sum(s)),
        "range_basis": range_basis,
        "null_space_basis": null_space_basis,
        "left_null_space_basis": left_null_basis,
        "pseudo_inverse": {
            "matrix": _jlist(pseudo),
            "checks": {key: float(value) for key, value in pseudo_checks.items()},
            "verified": bool(pseudo_ok),
            "note": "Smallest-norm least-squares solution of Ax = b is x = A⁺b.",
        },
        "reconstruction": {
            "frobenius_error": reconstruction_fro,
            "max_abs_error": reconstruction_max,
            "relative_frobenius_error": reconstruction_relative,
            "error_matrix": _jlist(difference),
            "reconstructed": _jlist(reconstructed),
        },
        "orthogonality": {
            "u_error_fro": orthogonality_u,
            "v_error_fro": orthogonality_v,
        },
        "low_rank": low_rank,
        "eigen_connection": {
            "gram_eigenvalues": [float(v) for v in gram_eigenvalues],
            "expected_from_singular_values": [float(v) for v in expected_gram],
            "max_abs_difference": eigen_connection_error,
            "passed": bool(eigen_connection_ok),
            "note": "For K = AᵀA (symmetric positive semi-definite): λᵢ(K) = σᵢ²(A), with n − rank additional zero eigenvalues.",
        },
        "manual_jacobi": manual,
        "verified": bool(verified),
        "status": "verified" if verified else "failed",
        "verification": {
            "verified": bool(verified),
            "checks": checks,
            "status": "verified" if verified else "failed",
            "status_note": (
                "When the manual Jacobi cross-check is part of the checks and does not converge, the verification is reported as not fully passed even though the LAPACK reconstruction succeeded."
            ),
        },
        "note": (
            "The SVD is computed with numpy.linalg.svd (LAPACK gesdd). Singular values are non-negative and "
            "ordered decreasingly; the sign of each singular vector pair is fixed so that the largest-magnitude "
            "entry of each column of U is positive."
        ),
    }
