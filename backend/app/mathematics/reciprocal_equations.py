"""Module 9 — Reciprocal equations: recognition, factorisation and substitution method.

A polynomial ``aₙxⁿ + … + a₁x + a₀`` (``aₙ ≠ 0``) is

* **palindromic (standard reciprocal)** when ``a_k = a_{n−k}`` for every ``k``,
* **anti-palindromic (negative reciprocal)** when ``a_k = −a_{n−k}`` for every ``k``.

STRUCTURA does **not** claim that a structural characteristic polynomial is
reciprocal in general.  Reciprocal equations enter the workflow in two
mathematically valid ways:

1. **Reciprocal closure of a characteristic polynomial.**  For any polynomial
   ``p`` of degree ``n`` with ``p(0) ≠ 0`` the product::

       q(x) = p(x) · xⁿ · p(1/x)

   is *identically* palindromic of degree ``2n`` and its roots are the roots
   of ``p`` together with their reciprocals.  Applying this construction to
   the characteristic polynomial of a 2×2 transformation matrix produces a
   quartic reciprocal equation with a closed-form solution.
2. **Direct recognition / solving** of any user supplied reciprocal equation.

Solution technique for an even-degree ``2m`` palindromic equation::

    divide by x^m:   a_m + Σ_{k=1}^{m} a_{m+k} (x^k + x^{−k}) = 0
    substitute u = x + 1/x,  x^k + x^{−k} = S_k(u),  S_0 = 2, S_1 = u, S_k = u·S_{k−1} − S_{k−2}

which yields a polynomial ``U(u)`` of degree ``m``.  Each root ``u`` of
``U`` is mapped back through ``x² − u·x + 1 = 0`` (so reciprocal root pairs
automatically multiply to 1).  Odd-degree equations are first reduced with
the guaranteed root ``x = −1`` (palindromic) or ``x = 1`` (anti-palindromic);
an even-degree anti-palindromic equation is divided by ``x² − 1``.
"""

from __future__ import annotations

import cmath
import math
from typing import Any, Sequence

import numpy as np

from .eigenvalues import cnum
from .exceptions import MathError
from .polynomial import (
    _strip_leading_zeros,
    format_complex,
    format_number,
    format_polynomial,
    trim_coefficients,
)

__all__ = [
    "recognize_reciprocal",
    "reciprocal_closure",
    "solve_reciprocal",
    "build_reciprocal_equation",
]

_SUPERSCRIPTS = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


# --------------------------------------------------------------------------------------
# Recognition
# --------------------------------------------------------------------------------------
def recognize_reciprocal(coeffs: Any, tol: float = 1e-9) -> dict[str, Any]:
    """Recognise whether a polynomial is palindromic, anti-palindromic or neither.

    Coefficients are normalised by the leading coefficient first.  The test is
    ``|a_k − a_{n−k}| ≤ tol`` (palindromic) or ``|a_k + a_{n−k}| ≤ tol``
    (anti-palindromic) for every pair ``(k, n−k)``.
    """
    trimmed = trim_coefficients(coeffs)
    n = len(trimmed) - 1
    leading = trimmed[0]
    normalized = [c / leading for c in trimmed]
    scale = max(1.0, max(abs(c) for c in normalized))
    pairs: list[dict[str, Any]] = []
    palindromic = True
    anti_palindromic = True
    for k in range(n + 1):
        left = normalized[k]
        right = normalized[n - k]
        same = abs(left - right) <= tol * scale
        opposite = abs(left + right) <= tol * scale
        palindromic = palindromic and same
        anti_palindromic = anti_palindromic and opposite
        pairs.append(
            {
                "k": k,
                "partner": n - k,
                "a_k": float(left),
                "a_partner": float(right),
                "palindromic_match": bool(same),
                "anti_match": bool(opposite),
            }
        )
    kind: str | None
    if palindromic:
        kind = "palindromic"
    elif anti_palindromic:
        kind = "anti_palindromic"
    else:
        kind = None
    notes: list[str] = []
    if kind == "palindromic":
        notes.append("a_k = a_(n−k) for every k: the polynomial is palindromic (standard reciprocal equation).")
        if n % 2 == 1:
            notes.append("Odd degree + palindromic ⇒ x = −1 is a root (the middle pair of terms cancels after substitution).")
        else:
            notes.append("Even degree 2m + palindromic ⇒ solvable in u = x + 1/x with a polynomial of degree m.")
    elif kind == "anti_palindromic":
        notes.append("a_k = −a_(n−k) for every k: the polynomial is anti-palindromic (negative reciprocal equation).")
        notes.append("x = 1 is always a root.")
        if n % 2 == 0:
            notes.append("Even degree + anti-palindromic ⇒ x = −1 is also a root, so (x² − 1) can be factored out.")
        else:
            notes.append("Odd degree + anti-palindromic ⇒ after dividing by (x − 1) an even palindromic polynomial remains.")
    else:
        notes.append("The coefficients are not symmetric (a_k ≠ ±a_(n−k)); the equation is NOT reciprocal.")
    return {
        "is_reciprocal": kind is not None,
        "kind": kind,
        "degree": n,
        "parity": "odd" if n % 2 else "even",
        "leading_coefficient": float(leading),
        "normalized_coeffs": [float(c) for c in normalized],
        "coeffs": [float(c) for c in trimmed],
        "pairs": pairs,
        "notes": notes,
    }


# --------------------------------------------------------------------------------------
# Construction 1: reciprocal closure q(x) = p(x) · xⁿ p(1/x)
# --------------------------------------------------------------------------------------
def reciprocal_closure(coeffs: Any) -> dict[str, Any]:
    """Build ``q(x) = p(x) · xⁿ p(1/x)`` — a palindromic polynomial of degree ``2n``.

    Requires ``p(0) ≠ 0`` (otherwise reciprocal roots would be undefined).
    The roots of ``q`` are the roots of ``p`` together with their reciprocals.
    """
    trimmed = trim_coefficients(coeffs)
    n = len(trimmed) - 1
    scale = max(1.0, max(abs(c) for c in trimmed))
    if abs(trimmed[-1]) <= 1e-12 * scale:
        raise MathError(
            "The constant term of p is zero, so x = 0 is a root and the reciprocal roots 1/r do not exist. "
            "Reciprocal closure requires p(0) ≠ 0 (for a characteristic polynomial: det(T) ≠ 0).",
            "RECIPROCAL_UNDEFINED",
        )
    reversed_coeffs = list(reversed(trimmed))
    product = np.convolve(np.array(trimmed, dtype=float), np.array(reversed_coeffs, dtype=float))
    q = _strip_leading_zeros([float(v) for v in product])
    recognition = recognize_reciprocal(q)
    return {
        "p": [float(c) for c in trimmed],
        "p_polynomial": format_polynomial(trimmed, "λ"),
        "q": q,
        "q_polynomial": format_polynomial(q, "x"),
        "degree": len(q) - 1,
        "construction": "q(x) = p(x) · xⁿ · p(1/x)  (with reversed coefficients of p)",
        "factor_two": format_polynomial(reversed_coeffs, "x"),
        "recognition": recognition,
        "note": (
            "Reversing the coefficients of p gives xⁿ·p(1/x). Their product q is palindromic by construction "
            "and its roots are the roots of p together with their reciprocals."
        ),
    }


def build_reciprocal_equation(char_poly_coeffs: Any) -> dict[str, Any]:
    """Convenience alias used by the API: closure + full reciprocal solution."""
    closure = reciprocal_closure(char_poly_coeffs)
    solution = solve_reciprocal(closure["q"])
    return {"closure": closure, "solution": solution}


# --------------------------------------------------------------------------------------
# Helpers for the substitution method
# --------------------------------------------------------------------------------------
def _synthetic_divide(coeffs: Sequence[float], root: float) -> tuple[list[float], float]:
    """Divide descending coefficients by ``(x − root)`` (synthetic division)."""
    quotient: list[float] = [float(coeffs[0])]
    for coefficient in coeffs[1:-1]:
        quotient.append(quotient[-1] * root + float(coefficient))
    remainder = quotient[-1] * root + float(coeffs[-1])
    return quotient, float(remainder)


def _asc_add(target: list[float], source: Sequence[float], factor: float = 1.0) -> list[float]:
    size = max(len(target), len(source))
    result = list(target) + [0.0] * (size - len(target))
    for i, value in enumerate(source):
        result[i] += factor * float(value)
    return result


def _u_polynomial(coeffs: Sequence[float]) -> list[float]:
    """Build the polynomial ``U(u)`` for an even-degree palindromic polynomial.

    ``coeffs`` are descending with degree ``2m``.  Returns descending
    coefficients of ``U(u)`` of degree ``m`` (the leading coefficient is the
    leading coefficient of ``p``).
    """
    n = len(coeffs) - 1
    if n % 2 != 0:
        raise MathError("The u-substitution requires an even degree.", "INTERNAL_ERROR")
    m = n // 2
    ascending = list(reversed([float(c) for c in coeffs]))  # a[j] = coefficient of x^j
    # S_0(u) = 2, S_1(u) = u, S_k(u) = u·S_{k−1}(u) − S_{k−2}(u)   (ascending coefficients)
    s_prev2 = [2.0]
    u_poly = [ascending[m]]
    if m >= 1:
        s_prev1 = [0.0, 1.0]
        u_poly = _asc_add(u_poly, s_prev1, ascending[m + 1])
        for k in range(2, m + 1):
            s_current = _asc_add([0.0] + s_prev1, s_prev2, -1.0)
            u_poly = _asc_add(u_poly, s_current, ascending[m + k])
            s_prev2, s_prev1 = s_prev1, s_current
    descending = list(reversed(u_poly))
    return [float(v) for v in _strip_leading_zeros(descending)]


def _clean_root(z: complex, tol: float = 1e-9) -> float | complex:
    if abs(z.imag) <= tol * max(1.0, abs(z)):
        return float(z.real)
    return complex(z.real, z.imag)


def _solve_reciprocal_pair(u: complex | float) -> tuple[list[float | complex], dict[str, Any]]:
    """Solve ``x² − u·x + 1 = 0`` for a root ``u`` of the substituted equation."""
    uc = complex(u)
    discriminant = uc * uc - 4.0
    square_root = cmath.sqrt(discriminant)
    x1 = (uc + square_root) / 2.0
    x2 = (uc - square_root) / 2.0
    roots = [_clean_root(x1), _clean_root(x2)]
    return roots, {
        "discriminant": {"re": float(discriminant.real), "im": float(discriminant.imag) if abs(discriminant.imag) > 1e-12 else 0.0},
        "nature": (
            "two distinct real roots" if discriminant.real > 1e-12 and abs(discriminant.imag) <= 1e-12
            else ("repeated real root ±1" if abs(discriminant) <= 1e-12 else "complex conjugate roots on the unit circle")
        ),
    }


def _multiplicity_rows(roots: Sequence[complex | float]) -> list[dict[str, Any]]:
    clusters: list[dict[str, Any]] = []
    for root in roots:
        z = complex(root)
        placed = False
        for cluster in clusters:
            reference = complex(cluster["value"]["re"], cluster["value"]["im"])
            if abs(z - reference) <= 1e-6 * max(1.0, abs(z)):
                cluster["count"] += 1
                placed = True
                break
        if not placed:
            clusters.append({"value": cnum(z), "count": 1})
    rows: list[dict[str, Any]] = []
    for cluster in clusters:
        z = complex(cluster["value"]["re"], cluster["value"]["im"])
        is_real = abs(z.imag) <= 1e-12
        rows.append(
            {
                "value": cluster["value"],
                "multiplicity": cluster["count"],
                "is_real": bool(is_real),
                "label": (format_number(z.real, 6) if is_real else format_complex(z, 6)),
            }
        )
    return rows


# --------------------------------------------------------------------------------------
# Full reciprocal solver
# --------------------------------------------------------------------------------------
def solve_reciprocal(coeffs: Any, tol: float = 1e-9, residual_tol: float = 1e-5) -> dict[str, Any]:
    """Recognise and solve a reciprocal equation.

    Returns a structured result even when the equation is *not* reciprocal
    (``is_reciprocal = False`` with the reason) so the caller can display the
    recognition outcome.  Raises ``MathError`` only for malformed input.
    """
    trimmed = trim_coefficients(coeffs)
    degree = len(trimmed) - 1
    leading = trimmed[0]
    scale = max(1.0, max(abs(c) for c in trimmed))
    polynomial_string = format_polynomial(trimmed, "x")
    recognition = recognize_reciprocal(trimmed, tol=tol)

    base: dict[str, Any] = {
        "polynomial": polynomial_string,
        "equation": polynomial_string + " = 0",
        "coeffs": [float(c) for c in trimmed],
        "degree": degree,
        "leading_coefficient": float(leading),
        "recognition": recognition,
        "is_reciprocal": False,
        "kind": None,
        "standard_form": False,
        "method": "Factorisation + substitution u = x + 1/x",
        "steps": [],
        "factors": [],
        "roots": [],
        "root_rows": [],
        "monic_polynomial": None,
        "reduced_polynomial": None,
        "reduced_degree": None,
        "degree_even": None,
        "m": None,
        "u_polynomial": None,
        "u_polynomial_string": None,
        "u_roots": [],
        "quadratics": [],
        "verification": None,
        "notes": [],
    }

    if abs(trimmed[-1]) <= 1e-12 * scale:
        base["notes"] = [
            "The constant term is zero, so x = 0 is a root and the equation is not in standard reciprocal form "
            "(a₀ ≠ 0 is required). Factor out the power of x first and re-examine the remaining polynomial."
        ]
        base["steps"] = [{"title": "Not in standard reciprocal form", "detail": base["notes"][0]}]
        return base
    if not recognition["is_reciprocal"]:
        base["notes"] = list(recognition["notes"]) + [
            "STRUCTURA only solves equations that are recognised as palindromic or anti-palindromic; "
            "use the general polynomial analyser for this polynomial."
        ]
        base["steps"] = [{"title": "Recognition: not a reciprocal equation", "detail": recognition["notes"][0]}]
        return base

    monic = [float(c) / leading for c in trimmed]
    work = list(monic)
    factors: list[dict[str, Any]] = []
    factored_roots: list[float] = []
    steps: list[dict[str, Any]] = []

    steps.append(
        {
            "title": "Recognise the reciprocal equation",
            "detail": (
                f"Degree {degree} ({'odd' if degree % 2 else 'even'}), "
                f"{'palindromic: a_k = a_(n−k)' if recognition['kind'] == 'palindromic' else 'anti-palindromic: a_k = −a_(n−k)'}. "
                + " ".join(recognition["notes"][1:])
            ),
        }
    )

    # ---- Reduction to an even-degree palindromic polynomial ---------------------------
    for _ in range(4):
        current_degree = len(work) - 1
        if current_degree <= 0:
            break
        current_kind = recognize_reciprocal(work, tol=max(tol, 1e-12))["kind"]
        if current_kind is None:
            raise MathError(
                "Internal reduction error: the reduced polynomial lost its reciprocal structure.",
                "INTERNAL_ERROR",
            )
        if current_kind == "palindromic" and current_degree % 2 == 1:
            root = -1.0
            quotient, remainder = _synthetic_divide(work, root)
            factors.append(
                {
                    "factor": "x + 1",
                    "root": -1.0,
                    "reason": "x = −1 is a root of every odd-degree palindromic polynomial: p(−1) = 0.",
                }
            )
            factored_roots.append(root)
            steps.append(
                {
                    "title": "Factor out (x + 1)",
                    "detail": (
                        f"p(−1) = 0 because the degree is odd and the coefficients are palindromic. Synthetic division "
                        f"by (x + 1) leaves {format_polynomial([float(c) for c in quotient], 'x')} (remainder {format_number(remainder, 10)})."
                    ),
                }
            )
            work = [float(c) for c in quotient]
            continue
        if current_kind == "anti_palindromic":
            root = 1.0
            quotient, remainder = _synthetic_divide(work, root)
            factors.append(
                {
                    "factor": "x − 1",
                    "root": 1.0,
                    "reason": "x = 1 is a root of every anti-palindromic polynomial: p(1) = 0.",
                }
            )
            factored_roots.append(root)
            steps.append(
                {
                    "title": "Factor out (x − 1)",
                    "detail": (
                        f"p(1) = 0 because a_k = −a_(n−k). Synthetic division by (x − 1) leaves "
                        f"{format_polynomial([float(c) for c in quotient], 'x')} (remainder {format_number(remainder, 10)})."
                    ),
                }
            )
            work = [float(c) for c in quotient]
            continue
        break

    # Remove tiny noise from the reduced polynomial.
    work = _strip_leading_zeros(work)
    work_degree = len(work) - 1

    solved_roots: list[float | complex] = [float(r) for r in factored_roots]
    u_polynomial: list[float] | None = None
    u_roots: list[float | complex] = []
    quadratics: list[dict[str, Any]] = []

    if work_degree >= 2:
        if work_degree % 2 != 0 or recognize_reciprocal(work, tol=max(tol, 1e-12))["kind"] != "palindromic":
            raise MathError("Internal reduction error: expected an even-degree palindromic polynomial.", "INTERNAL_ERROR")
        m = work_degree // 2
        u_polynomial = _u_polynomial(work)
        raw_u_roots = np.roots(u_polynomial)
        u_roots = [_clean_root(complex(v), 1e-9) for v in raw_u_roots]
        steps.append(
            {
                "title": f"Divide by x^{m} and substitute u = x + 1/x",
                "detail": (
                    f"p(x)/x^{m} is expressed with x^k + x^(−k) = S_k(u). This gives the degree-{m} equation "
                    f"U(u) = {format_polynomial(u_polynomial, 'u')} = 0 (where S₀ = 2, S₁ = u, S_k = u·S_(k−1) − S_(k−2))."
                ),
            }
        )
        steps.append(
            {
                "title": "Solve U(u) = 0",
                "detail": "u = " + ", ".join(format_complex(complex(v), 6) for v in u_roots) + ".",
            }
        )
        for u in u_roots:
            pair_roots, pair_info = _solve_reciprocal_pair(u)
            solved_roots.extend(pair_roots)
            quadratics.append(
                {
                    "u": cnum(complex(u)),
                    "u_value": float(u) if isinstance(u, float) else {"re": float(complex(u).real), "im": float(complex(u).imag)},
                    "equation": f"x² − ({format_complex(complex(u), 6)})·x + 1 = 0",
                    "discriminant": pair_info["discriminant"],
                    "nature": pair_info["nature"],
                    "roots": [cnum(complex(r)) for r in pair_roots],
                }
            )
        steps.append(
            {
                "title": "Recover x from x² − u·x + 1 = 0 for each u",
                "detail": "Each u yields a reciprocal pair with product x₁·x₂ = 1. " + " ".join(
                    f"u = {format_complex(complex(q['u']['re'], q['u']['im']), 6)} → x = "
                    + ", ".join(format_complex(complex(r['re'], r['im']), 6) for r in q["roots"]) + "."
                    for q in quadratics
                ),
            }
        )
    elif work_degree == 1:
        # Only possible for pathological input (e.g. after reduction of a degree-1 equation).
        raise MathError("Internal reduction error: unexpected linear factor.", "INTERNAL_ERROR")

    # ---- Verification against the ORIGINAL polynomial -----------------------------------
    coefficient_scale = max(abs(c) for c in trimmed)
    residuals: list[dict[str, Any]] = []
    max_relative = 0.0
    for root in solved_roots:
        value = complex(root)
        magnitude = abs(value)
        evaluated = 0j
        for coefficient in trimmed:
            evaluated = evaluated * value + coefficient
        denominator = sum(abs(c) * (magnitude ** (degree - i)) for i, c in enumerate(trimmed))
        relative = abs(evaluated) / max(denominator, 1e-300)
        max_relative = max(max_relative, relative)
        residuals.append({"root": cnum(value), "residual_abs": float(abs(evaluated)), "residual_relative": float(relative), "ok": bool(relative <= residual_tol)})

    count_ok = len(solved_roots) == degree
    pairing_ok = True
    worst_pairing = 0.0
    for root in solved_roots:
        r = complex(root)
        if abs(r) < 1e-14:
            pairing_ok = False
            worst_pairing = float("inf")
            continue
        best = min(abs(r * complex(other) - 1.0) for other in solved_roots)
        worst_pairing = max(worst_pairing, best)
        if best > residual_tol * max(1.0, abs(r), 1.0 / max(abs(r), 1e-300)):
            pairing_ok = False
    residuals_ok = max_relative <= residual_tol
    verified = bool(count_ok and residuals_ok and pairing_ok)
    steps.append(
        {
            "title": "Numerical verification",
            "detail": (
                f"{len(solved_roots)} of {degree} roots recovered; max relative residual |p(r)|/Σ|aₖ||r|ᵏ = {max_relative:.3e} "
                f"(tolerance {residual_tol:.0e}); reciprocal pairing error max |r·r′ − 1| = {worst_pairing:.3e}."
            ),
        }
    )

    base.update(
        is_reciprocal=True,
        kind=recognition["kind"],
        standard_form=True,
        monic_polynomial=format_polynomial(monic, "x"),
        reduced_polynomial=format_polynomial(work, "x"),
        reduced_degree=work_degree,
        factors=factors,
        degree_even=work_degree,
        m=work_degree // 2,
        u_polynomial=u_polynomial,
        u_polynomial_string=format_polynomial(u_polynomial, "u") if u_polynomial else None,
        u_roots=[cnum(complex(v)) for v in u_roots],
        quadratics=quadratics,
        roots=[cnum(complex(r)) for r in solved_roots],
        root_rows=_multiplicity_rows(solved_roots),
        steps=steps,
        verification={
            "verified": verified,
            "roots_count_ok": bool(count_ok),
            "residuals_ok": bool(residuals_ok),
            "pairing_ok": bool(pairing_ok),
            "max_relative_residual": float(max_relative),
            "residual_tolerance": float(residual_tol),
            "max_pairing_error": float(worst_pairing),
            "residuals": residuals,
            "count": {"found": len(solved_roots), "expected": degree},
            "note": "Every recovered root is substituted into the ORIGINAL polynomial; |p(r)| must vanish to tolerance and reciprocal pairs must satisfy r·r′ = 1.",
        },
        notes=[
            "Factorisation yields the guaranteed roots (±1); the substitution u = x + 1/x then reduces the remaining even palindromic equation to half its degree, and x² − u·x + 1 = 0 recovers reciprocal root pairs.",
            "Reciprocal pairing is verified numerically: for every root r there is a partner r′ with r·r′ = 1.",
        ],
    )
    if not verified:
        base["notes"].append("Verification FAILED: the recovered roots do not satisfy the original equation within tolerance.")
    return base
