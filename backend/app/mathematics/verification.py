"""Independent verification helpers for every numerical result in STRUCTURA.

No solver is allowed to declare success on its own.  Each solver calls the
functions below, which

1. compute the residual ``r = A x − b`` directly from the *original* data,
2. compare the manual solution with an independent LAPACK reference
   (``numpy.linalg.solve`` / ``lstsq``),
3. check global equilibrium (ΣFx, ΣFy, ΣM) for structural solutions.

A check only passes when the measured error is below the documented tolerance.
"""

from __future__ import annotations

import math
from typing import Any, Sequence

import numpy as np

from .exceptions import MathError

__all__ = [
    "DEFAULT_VERIFY_TOL",
    "residual_report",
    "verify_linear_solution",
    "verify_eigenpairs",
    "global_equilibrium",
]

DEFAULT_VERIFY_TOL = 1e-8


def _tol(tol: float) -> float:
    try:
        value = float(tol)
    except (TypeError, ValueError):
        raise MathError("Verification tolerance must be a positive number.", "INVALID_TOLERANCE") from None
    if not math.isfinite(value) or value <= 0 or value > 1:
        raise MathError("Verification tolerance must lie in (0, 1].", "INVALID_TOLERANCE")
    return value


def residual_report(A: Any, x: Any, b: Any, tol: float = DEFAULT_VERIFY_TOL) -> dict[str, Any]:
    """Residual ``r = Ax − b`` with absolute, Euclidean and relative norms.

    Acceptance rule::

        ‖A x − b‖∞  ≤  tol · (‖A‖∞ ‖x‖∞ + ‖b‖∞)

    with a floor of ``1e-12`` so that an exactly zero system is trivially
    accepted.  The relative residual is scale invariant.
    """
    tol = _tol(tol)
    M = np.asarray(A, dtype=float)
    xv = np.asarray(x, dtype=float)
    bv = np.asarray(b, dtype=float)
    if xv.ndim != 1 or xv.size != M.shape[1]:
        raise MathError("Solution vector has incompatible dimensions.", "DIMENSION_MISMATCH")
    if bv.ndim != 1 or bv.size != M.shape[0]:
        raise MathError("Right-hand side has incompatible dimensions.", "DIMENSION_MISMATCH")
    r = M @ xv - bv
    abs_inf = float(np.max(np.abs(r))) if r.size else 0.0
    abs_two = float(np.linalg.norm(r))
    scale = float(np.linalg.norm(M, np.inf) * np.linalg.norm(xv, np.inf) + np.linalg.norm(bv, np.inf))
    relative = abs_inf / scale if scale > 0 else abs_inf
    bound = max(1e-12, tol * scale)
    return {
        "residual": [float(v) for v in r],
        "norm_inf": abs_inf,
        "norm_2": abs_two,
        "scale": scale,
        "relative": float(relative),
        "tolerance": tol,
        "bound": float(bound),
        "accepted": bool(abs_inf <= bound),
    }


def verify_linear_solution(
    A: Any,
    b: Any,
    x: Any,
    method: str,
    tol: float = DEFAULT_VERIFY_TOL,
    *,
    unique: bool = True,
) -> dict[str, Any]:
    """Verify a computed solution of ``A x = b`` against residual and NumPy.

    When ``unique`` is ``False`` (under-determined / least-squares solution)
    the reference comparison is limited to the residual, because infinitely
    many vectors satisfy the system with different norms.
    """
    tol = _tol(tol)
    M = np.asarray(A, dtype=float)
    bv = np.asarray(b, dtype=float)
    xv = np.asarray(x, dtype=float)
    residual = residual_report(M, xv, bv, tol)

    reference_solution: list[float]
    reference_method: str
    reference_residual_inf: float
    try:
        if M.shape[0] == M.shape[1] and np.linalg.matrix_rank(M) == M.shape[1]:
            reference_solution = np.linalg.solve(M, bv)
            reference_method = "numpy.linalg.solve"
        else:
            raise np.linalg.LinAlgError("use least squares")
    except np.linalg.LinAlgError:
        reference_solution = np.linalg.lstsq(M, bv, rcond=None)[0]
        reference_method = "numpy.linalg.lstsq"
    reference_residual = M @ reference_solution - bv
    reference_residual_inf = float(np.max(np.abs(reference_residual))) if reference_residual.size else 0.0

    max_difference: float | None = None
    difference_accepted: bool | None = None
    if unique:
        max_difference = float(np.max(np.abs(np.asarray(reference_solution) - xv)))
        x_scale = max(1.0, float(np.max(np.abs(xv))), float(np.max(np.abs(reference_solution))))
        difference_accepted = bool(max_difference <= max(1e-7, 1e-6 * x_scale))
    reference_scale = float(np.linalg.norm(M, np.inf) * np.linalg.norm(reference_solution, np.inf) + np.linalg.norm(bv, np.inf))
    reference_accepted = bool(reference_residual_inf <= max(1e-12, tol * reference_scale))

    checks = [
        {
            "name": "Residual ‖Ax − b‖∞",
            "value": residual["norm_inf"],
            "bound": residual["bound"],
            "passed": residual["accepted"],
            "detail": f"Relative residual {residual['relative']:.3e} (tolerance {tol:.0e}).",
        },
        {
            "name": "NumPy reference residual",
            "value": reference_residual_inf,
            "bound": max(1e-12, tol * reference_scale),
            "passed": reference_accepted,
            "detail": f"Independent check with {reference_method}.",
        },
    ]
    if unique and difference_accepted is not None and max_difference is not None:
        checks.append(
            {
                "name": "Agreement with NumPy solution",
                "value": max_difference,
                "bound": max(1e-7, 1e-6 * max(1.0, float(np.max(np.abs(xv))))),
                "passed": bool(difference_accepted),
                "detail": f"max |x_manual − x_{reference_method}| = {max_difference:.3e}.",
            }
        )

    verified = all(check["passed"] for check in checks)
    return {
        "method": method,
        "tolerance": tol,
        "residual": residual,
        "numpy_reference": {
            "method": reference_method,
            "solution": [float(v) for v in reference_solution],
            "residual_inf": reference_residual_inf,
            "max_difference": max_difference,
            "accepted": reference_accepted and (difference_accepted is not False),
        },
        "checks": checks,
        "verified": bool(verified),
        "status": "verified" if verified else "failed",
        "message": (
            "Solution verified: the residual is below tolerance and agrees with the independent NumPy reference."
            if verified
            else "Verification FAILED: the computed solution does not satisfy the system within tolerance."
        ),
    }


def verify_eigenpairs(A: Any, pairs: Sequence[dict[str, Any]], tol: float = 1e-8) -> dict[str, Any]:
    """Check ``A v = λ v`` for every eigenpair (complex arithmetic allowed).

    Each pair is ``{"value": λ, "vector": v}``.  A pair passes when
    ``‖A v − λ v‖₂ ≤ tol · max(1, ‖A‖₂) · ‖v‖₂``.
    """
    tol = _tol(tol)
    M = np.asarray(A, dtype=complex)
    norm_a = float(np.linalg.norm(M, 2)) if M.size else 0.0
    results: list[dict[str, Any]] = []
    for pair in pairs:
        lam = complex(pair["value"])
        vec = np.asarray(pair["vector"], dtype=complex).ravel()
        norm_v = float(np.linalg.norm(vec))
        residual_vector = M @ vec - lam * vec
        residual = float(np.linalg.norm(residual_vector))
        bound = max(1e-12, tol * max(1.0, norm_a) * max(norm_v, 1e-300))
        results.append(
            {
                "residual": residual,
                "bound": bound,
                "passed": bool(residual <= bound),
                "norm_v": norm_v,
            }
        )
    return {
        "pairs": results,
        "max_residual": max((r["residual"] for r in results), default=0.0),
        "verified": all(r["passed"] for r in results),
        "tolerance": tol,
    }


def global_equilibrium(
    loads: Sequence[dict[str, Any]],
    reactions: Sequence[dict[str, Any]],
    node_coordinates: dict[int, tuple[float, float]],
    tol: float = 1e-8,
) -> dict[str, Any]:
    """Global rigid-body equilibrium of all external forces.

    ``loads`` are decomposed applied loads (``node``, ``fx``, ``fy``) and
    ``reactions`` are support forces acting *on* the structure
    (``node``, ``component`` ∈ {"x","y"}, ``value`` in kN).

    Computes ΣFx, ΣFy and ΣMz about the origin and compares each with a
    scale-aware tolerance.
    """
    tol = _tol(tol)
    fx_total = 0.0
    fy_total = 0.0
    moment = 0.0
    force_scale = 0.0
    moment_scale = 0.0

    def accumulate(node: int, fx: float, fy: float) -> None:
        nonlocal fx_total, fy_total, moment, force_scale, moment_scale
        x, y = node_coordinates[node]
        fx_total += fx
        fy_total += fy
        moment += x * fy - y * fx
        force_scale += abs(fx) + abs(fy)
        moment_scale += abs(x * fy) + abs(y * fx)

    for load in loads:
        accumulate(int(load["node"]), float(load["fx"]), float(load["fy"]))
    for reaction in reactions:
        value = float(reaction["value"])
        if reaction["component"] == "x":
            accumulate(int(reaction["node"]), value, 0.0)
        else:
            accumulate(int(reaction["node"]), 0.0, value)

    fx_bound = max(1e-12, tol * max(1.0, force_scale))
    fy_bound = max(1e-12, tol * max(1.0, force_scale))
    moment_bound = max(1e-12, tol * max(1.0, moment_scale))

    checks = [
        {"name": "ΣFx = 0", "value": fx_total, "bound": fx_bound, "passed": abs(fx_total) <= fx_bound},
        {"name": "ΣFy = 0", "value": fy_total, "bound": fy_bound, "passed": abs(fy_total) <= fy_bound},
        {"name": "ΣM(origin) = 0", "value": moment, "bound": moment_bound, "passed": abs(moment) <= moment_bound},
    ]
    return {
        "sum_fx": fx_total,
        "sum_fy": fy_total,
        "moment_about_origin": moment,
        "checks": checks,
        "passed": all(c["passed"] for c in checks),
        "tolerance": tol,
    }
