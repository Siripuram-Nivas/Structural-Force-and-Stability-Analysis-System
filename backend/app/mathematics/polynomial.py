"""Modules 7 & 8 — Theory of Equations.

Module 7 (roots and root relationships)
---------------------------------------
* roots of a polynomial (numerical, LAPACK companion-matrix eigenvalues),
* rational root test (exact ``Fraction`` arithmetic) and classification of
  roots as rational / irrational / complex,
* surds and irrational roots: for quadratics the exact form
  ``(−b ± √D) / (2a)`` is reported together with the discriminant,
* Vieta's formulas (symmetric functions of roots) checked numerically,
* roots in arithmetic / geometric / harmonic progression.

Module 8 (formation and transformation of equations)
----------------------------------------------------
* :func:`form_polynomial` — construct the monic polynomial with given roots
  (complex conjugate pairs and irrational conjugate pairs ``a ± √b`` are
  automatically closed and produce real coefficients),
* :func:`transform_polynomial` — shift roots (``p(y − h)``), scale roots
  (``kⁿ p(y/k)``), negate roots (``p(−y)``) and reciprocate roots
  (``yⁿ p(1/y)``).  Coefficient formulas are exact polynomial algebra; the
  result is verified by comparing roots of the transformed polynomial with
  the mapped original roots.

The characteristic polynomial of the structural matrix is analysed with the
same functions, so Modules 6, 7 and 8 share one workflow.
"""

from __future__ import annotations

import math
from fractions import Fraction
from typing import Any, Sequence

import numpy as np

from .eigenvalues import cnum, to_complex
from .exceptions import MathError

__all__ = [
    "trim_coefficients",
    "poly_eval",
    "format_polynomial",
    "format_number",
    "roots_of_polynomial",
    "sum_of_powers",
    "analyze_polynomial",
    "form_polynomial",
    "transform_polynomial",
]

_SUPERSCRIPTS = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")
_REAL_TOL = 1e-9


# --------------------------------------------------------------------------------------
# Validation and basic polynomial algebra
# --------------------------------------------------------------------------------------
def _finite_coefficients(coeffs: Any, name: str = "coefficients") -> list[float]:
    if isinstance(coeffs, (str, bytes)) or not isinstance(coeffs, Sequence):
        try:
            coeffs = list(coeffs)
        except TypeError:
            raise MathError(f"{name} must be a list of real numbers.", "INVALID_POLYNOMIAL") from None
    if len(coeffs) == 0:
        raise MathError(f"{name} must contain at least one coefficient.", "INVALID_POLYNOMIAL")
    values: list[float] = []
    for index, raw in enumerate(coeffs):
        if isinstance(raw, bool):
            raise MathError(f"{name}[{index}] must be a real number.", "INVALID_POLYNOMIAL")
        try:
            value = float(raw)
        except (TypeError, ValueError):
            raise MathError(f"{name}[{index}] must be a real number (received {raw!r}).", "INVALID_POLYNOMIAL") from None
        if not math.isfinite(value):
            raise MathError(f"{name}[{index}] must be finite.", "INVALID_POLYNOMIAL")
        values.append(value)
    return values


def trim_coefficients(coeffs: Any, tol: float = 1e-12) -> list[float]:
    """Validate coefficients (descending powers) and strip leading zeros.

    Raises ``DEGREE_UNDEFINED`` when no non-zero coefficient remains and
    ``INVALID_POLYNOMIAL`` when the polynomial has degree < 1.
    """
    values = _finite_coefficients(coeffs)
    scale = max(abs(v) for v in values)
    if scale == 0.0:
        raise MathError("All coefficients are zero: the polynomial is identically zero.", "DEGREE_UNDEFINED")
    start = 0
    while start < len(values) - 1 and abs(values[start]) <= tol * scale:
        start += 1
    trimmed = [0.0 if abs(v) <= tol * scale else float(v) for v in values[start:]]
    trimmed[0] = float(values[start])
    if len(trimmed) < 2:
        raise MathError(
            "A polynomial of degree at least 1 is required (received a non-zero constant).",
            "INVALID_POLYNOMIAL",
        )
    return trimmed


def poly_eval(coeffs: Sequence[float], x: Any) -> complex | float:
    """Evaluate a polynomial (descending coefficients) with Horner's scheme."""
    z = complex(x) if isinstance(x, complex) else x
    result: Any = 0
    for coefficient in coeffs:
        result = result * z + coefficient
    return result


def format_number(value: float, digits: int = 6) -> str:
    """Compact formatting of a real number for polynomial strings."""
    if not math.isfinite(value):
        return "NaN"
    if abs(value) < 5 * 10 ** (-(digits + 2)):
        return "0"
    rounded = round(value, digits)
    if abs(rounded - round(rounded)) < 10 ** (-(digits + 1)):
        return str(int(round(rounded)))
    text = f"{rounded:.{digits}f}".rstrip("0").rstrip(".")
    return text if text not in ("-0", "") else "0"


def format_complex(z: Any, digits: int = 6) -> str:
    """Format a complex number as ``a + bi`` (or just ``a`` when real)."""
    value = complex(z)
    re_part = format_number(value.real, digits)
    im_part = format_number(abs(value.imag), digits)
    if im_part == "0":
        return re_part
    if re_part == "0":
        return ("i" if im_part == "1" else f"{im_part}i") if value.imag > 0 else ("−i" if im_part == "1" else f"−{im_part}i")
    sign = "+" if value.imag > 0 else "−"
    imaginary = "i" if im_part == "1" else f"{im_part}i"
    return f"{re_part} {sign} {imaginary}"


def _variable_power(power: int, variable: str) -> str:
    if power == 0:
        return ""
    if power == 1:
        return variable
    return variable + str(power).translate(_SUPERSCRIPTS)


def format_polynomial(coeffs: Sequence[float], variable: str = "x", digits: int = 6) -> str:
    """Human readable polynomial such as ``x³ − 3x + 1``."""
    n = len(coeffs) - 1
    terms: list[str] = []
    for index, coefficient in enumerate(coeffs):
        if abs(coefficient) < 5 * 10 ** (-(digits + 2)):
            continue
        power = n - index
        magnitude = abs(coefficient)
        if power == 0:
            body = format_number(magnitude, digits)
        else:
            coefficient_text = "" if format_number(magnitude, digits) == "1" else format_number(magnitude, digits)
            body = coefficient_text + _variable_power(power, variable)
        sign = "−" if coefficient < 0 else "+"
        terms.append((sign, body))
    if not terms:
        return "0"
    first_sign, first_body = terms[0]
    result = ("−" if first_sign == "−" else "") + first_body
    for sign, body in terms[1:]:
        result += f" {sign} {body}"
    return result


def roots_of_polynomial(coeffs: Sequence[float]) -> list[complex | float]:
    """Numerical roots of a polynomial (descending coefficients).

    The polynomial is normalised to be monic before calling ``numpy.roots``
    (companion-matrix eigenvalues).  Tiny imaginary parts caused by round-off
    are removed and the roots are sorted by real part, then imaginary part.
    """
    trimmed = trim_coefficients(coeffs)
    leading = trimmed[0]
    monic = [c / leading for c in trimmed]
    raw_roots = np.roots(monic)
    cleaned: list[complex | float] = []
    for root in raw_roots:
        z = complex(root)
        if abs(z.imag) <= _REAL_TOL * max(1.0, abs(z)):
            cleaned.append(float(z.real))
        else:
            cleaned.append(z)
    cleaned.sort(key=lambda r: (round(complex(r).real, 9), round(complex(r).imag, 9)))
    return cleaned


def _real_if_close(z: complex, tol: float = 1e-9) -> float | complex:
    """Return a float when the imaginary part is numerically zero."""
    if abs(z.imag) <= tol * max(1.0, abs(z)):
        return float(z.real)
    return z


# --------------------------------------------------------------------------------------
# Rational root test (exact arithmetic)
# --------------------------------------------------------------------------------------
def _divisors(number: int, limit: int = 400) -> list[int] | None:
    number = abs(number)
    if number == 0:
        return [1]
    divisors: list[int] = []
    i = 1
    while i * i <= number:
        if number % i == 0:
            divisors.append(i)
            if i * i != number:
                divisors.append(number // i)
            if len(divisors) > limit:
                return None
        i += 1
    return sorted(divisors)


def _rational_root_test(trimmed: list[float], tol: float = 1e-9) -> dict[str, Any] | None:
    """Exact rational root test using the Rational Root Theorem and Fractions.

    Returns ``None`` when the coefficients are not (close to) rational numbers
    with small denominators or when the divisor sets would be too large.
    """
    fractions: list[Fraction] = []
    for value in trimmed:
        fraction = Fraction(value).limit_denominator(10_000)
        if abs(float(fraction) - value) > 1e-9 * max(1.0, abs(value)):
            return None
        fractions.append(fraction)
    denominators = [f.denominator for f in fractions]
    lcm = 1
    for d in denominators:
        lcm = math.lcm(lcm, d)
    ints = [int(f * lcm) for f in fractions]
    g = 0
    for value in ints:
        g = math.gcd(g, abs(value))
    if g > 1:
        ints = [value // g for value in ints]

    # Factor out powers of x (root 0) so that the constant term is non-zero.
    zero_multiplicity = 0
    working = list(ints)
    while len(working) > 1 and working[-1] == 0:
        working = working[:-1]
        zero_multiplicity += 1
    if len(working) < 2:
        return {
            "integer_coefficients": ints,
            "candidates_tested": 0,
            "roots": [{"value": 0.0, "exact": "0", "numerator": 0, "denominator": 1}] * zero_multiplicity,
            "zero_multiplicity": zero_multiplicity,
            "note": "After factoring out x, only a constant remains.",
            "skipped": False,
        }
    leading, constant = working[0], working[-1]
    if abs(leading) > 10**7 or abs(constant) > 10**7:
        return {
            "integer_coefficients": ints,
            "candidates_tested": 0,
            "roots": [],
            "zero_multiplicity": zero_multiplicity,
            "skipped": True,
            "note": "Coefficients are too large for an exhaustive rational root test; roots are reported numerically.",
        }
    p_divisors = _divisors(constant)
    q_divisors = _divisors(leading)
    if p_divisors is None or q_divisors is None:
        return {
            "integer_coefficients": ints,
            "candidates_tested": 0,
            "roots": [],
            "zero_multiplicity": zero_multiplicity,
            "skipped": True,
            "note": "Too many divisors for an exhaustive rational root test; roots are reported numerically.",
        }

    candidates: set[Fraction] = set()
    for p in p_divisors:
        for q in q_divisors:
            for sign in (1, -1):
                candidates.add(Fraction(sign * p, q))
    found: list[Fraction] = []
    tested = 0
    for candidate in sorted(candidates):
        tested += 1
        value = Fraction(0)
        for coefficient in working:
            value = value * candidate + coefficient
        if value == 0:
            found.append(candidate)
    roots: list[dict[str, Any]] = [{"value": 0.0, "exact": "0", "numerator": 0, "denominator": 1}] * zero_multiplicity
    for fraction in sorted(found, key=lambda f: float(f)):
        # Each rational root is listed once per multiplicity.
        multiplicity = 0
        synthetic = list(working)
        while len(synthetic) > 1:
            next_row = [synthetic[0]]
            for coefficient in synthetic[1:-1]:
                next_row.append(next_row[-1] * fraction + coefficient)
            remainder = next_row[-1] * fraction + synthetic[-1]
            if remainder != 0:
                break
            multiplicity += 1
            synthetic = next_row
        for _ in range(multiplicity):
            roots.append(
                {
                    "value": float(fraction),
                    "exact": str(fraction.numerator) if fraction.denominator == 1 else f"{fraction.numerator}/{fraction.denominator}",
                    "numerator": fraction.numerator,
                    "denominator": fraction.denominator,
                }
            )
    return {
        "integer_coefficients": ints,
        "candidates_tested": tested,
        "roots": roots,
        "zero_multiplicity": zero_multiplicity,
        "skipped": False,
        "note": "Rational Root Theorem: every rational root p/q (lowest terms) of the integer polynomial aₙxⁿ + … + a₀ satisfies p | a₀ and q | aₙ.",
    }


# --------------------------------------------------------------------------------------
# Vieta's formulas
# --------------------------------------------------------------------------------------
def _elementary_symmetric(roots: Sequence[complex]) -> list[complex]:
    """Elementary symmetric sums e_k via the expansion of Π(1 + rᵢ t)."""
    elementary = [1.0 + 0.0j]
    for root in roots:
        r = complex(root)
        new = [0j] * (len(elementary) + 1)
        for k, value in enumerate(elementary):
            new[k] += value
            new[k + 1] += value * r
        elementary = new
    return elementary


def _vieta(coeffs: Sequence[float], roots: Sequence[complex]) -> dict[str, Any]:
    n = len(coeffs) - 1
    leading = coeffs[0]
    elementary = _elementary_symmetric(roots)
    rows: list[dict[str, Any]] = []
    all_ok = True
    for k in range(1, n + 1):
        computed = complex(elementary[k])
        expected = ((-1) ** k) * coeffs[k] / leading
        difference = abs(computed - expected)
        scale = max(1.0, abs(expected))
        ok = difference <= 1e-6 * scale
        all_ok = all_ok and ok
        if k == 1:
            description = "Σ rᵢ (sum of roots)"
        elif k == n:
            description = "Π rᵢ (product of roots)"
        elif k == 2:
            description = "Σ rᵢrⱼ (sum of pairwise products)"
        else:
            description = f"Σ (products of {k} distinct roots)"
        rows.append(
            {
                "k": k,
                "description": description,
                "computed": cnum(computed),
                "expected": float(expected),
                "difference": float(difference),
                "matches": bool(ok),
                "formula": f"e{k} = (−1)^{k} · a{n - k}/a{n}",
            }
        )
    return {"rows": rows, "all_match": bool(all_ok), "leading": leading, "degree": n}


# --------------------------------------------------------------------------------------
# Full polynomial analysis (Module 7)
# --------------------------------------------------------------------------------------
def _root_patterns(roots: Sequence[complex | float], multiplicity_distinct: bool) -> dict[str, Any]:
    all_real = all(isinstance(r, float) for r in roots)
    if not all_real:
        return {
            "all_real": False,
            "ap": None,
            "gp": None,
            "hp": None,
            "meaningful": False,
            "note": "Not all roots are real, so the real-root progression tests (AP, GP, HP) do not apply.",
        }
    values = sorted(float(r) for r in roots)
    n = len(values)
    scale = max(1.0, max(abs(v) for v in values))
    ap = False
    if n >= 3:
        ap = all(abs(values[i + 1] - values[i] - (values[i + 2] - values[i + 1])) <= 1e-6 * scale for i in range(n - 2) if i + 2 < n)
    nonzero = all(abs(v) > 1e-9 * scale for v in values)
    gp = False
    hp = False
    if n >= 3 and nonzero:
        gp = all(abs(values[i + 1] * values[i + 1] - values[i] * values[i + 2]) <= 1e-6 * scale * scale for i in range(n - 2))
        reciprocals = [1.0 / v for v in values]
        hp = all(abs(reciprocals[i + 1] - reciprocals[i] - (reciprocals[i + 2] - reciprocals[i + 1])) <= 1e-6 * max(abs(x) for x in reciprocals) for i in range(n - 2))
    meaningful = bool(multiplicity_distinct and n >= 3 and nonzero)
    notes: list[str] = []
    if n < 3:
        notes.append("At least three roots are required for a non-trivial progression test.")
    elif not multiplicity_distinct:
        notes.append("Repeated roots make AP / GP / HP relations hold trivially; the flags are reported for completeness only.")
    if not nonzero:
        notes.append("A zero root is present: geometric and harmonic progressions are only defined for non-zero roots.")
    if meaningful:
        labels = [name for name, flag in (("AP", ap), ("GP", gp), ("HP", hp)) if flag]
        notes.append(
            "The sorted real roots form an " + " and ".join(labels) + "." if labels else "The sorted real roots do not form an AP, GP or HP."
        )
    return {
        "all_real": True,
        "distinct": bool(multiplicity_distinct),
        "nonzero": bool(nonzero),
        "ap": bool(ap) if n >= 3 else None,
        "gp": bool(gp) if n >= 3 else None,
        "hp": bool(hp) if n >= 3 else None,
        "meaningful": meaningful,
        "sorted_roots": values,
        "note": " ".join(notes),
    }


def analyze_polynomial(coeffs: Any, tol: float = 1e-9, variable: str = "x") -> dict[str, Any]:
    """Complete Module 7 analysis of a real polynomial ``aₙxⁿ + … + a₀``."""
    trimmed = trim_coefficients(coeffs)
    original_length = len(list(coeffs)) if not isinstance(coeffs, (str, bytes)) else len(trimmed)
    degree = len(trimmed) - 1
    leading = trimmed[0]
    monic = [c / leading for c in trimmed]
    roots = roots_of_polynomial(trimmed)

    # ---- Rational root test ------------------------------------------------------------
    rational = _rational_root_test(trimmed, tol=tol)
    rational_list = rational["roots"] if rational else []
    rational_used: set[int] = set()

    # ---- Root rows -------------------------------------------------------------------------
    root_rows: list[dict[str, Any]] = []
    remaining = list(roots)
    clusters: list[list[complex]] = []
    while remaining:
        current = remaining.pop(0)
        cluster = [current]
        kept: list[complex] = []
        for other in remaining:
            if abs(complex(other) - complex(current)) <= 1e-6 * max(1.0, abs(complex(current))):
                cluster.append(other)
            else:
                kept.append(other)
        remaining = kept
        clusters.append(cluster)

    distinct_count = 0
    for cluster in clusters:
        representative = complex(np.mean(np.array([complex(c) for c in cluster], dtype=complex)))
        multiplicity = len(cluster)
        z = _real_if_close(representative, 1e-9)
        is_real = isinstance(z, float)
        value_abs = abs(complex(z))
        poly_value = abs(complex(poly_eval(trimmed, complex(z))))
        denominator = sum(abs(c) * (value_abs ** (degree - i)) for i, c in enumerate(trimmed))
        relative_residual = poly_value / denominator if denominator > 0 else poly_value
        classification: str
        exact: str | None = None
        if not is_real:
            classification = "complex (non-real)"
            if abs(z.real) <= 1e-9 * max(1.0, value_abs) and abs(z.imag) > 0:
                classification = "purely imaginary"
        else:
            exact = None
            for idx, candidate in enumerate(rational_list):
                if idx in rational_used:
                    continue
                if abs(candidate["value"] - z) <= 1e-7 * max(1.0, abs(z)):
                    exact = candidate["exact"]
                    rational_used.add(idx)
                    break
            if exact is not None:
                classification = "rational" if ("/" not in exact) else "rational (fraction)"
            else:
                classification = "irrational"
        if is_real and abs(z - round(z)) <= 1e-9 * max(1.0, abs(z)):
            numeric_label = str(int(round(z)))
        else:
            numeric_label = format_complex(complex(z), 6)
        root_rows.append(
            {
                "value": cnum(complex(z)),
                "numeric": float(z) if is_real else {"re": float(z.real), "im": float(z.imag)},
                "is_real": bool(is_real),
                "real": float(z.real),
                "imag": 0.0 if is_real else float(z.imag),
                "magnitude": float(abs(complex(z))),
                "multiplicity": multiplicity,
                "classification": classification,
                "exact": exact,
                "label": numeric_label,
                "residual_abs": float(poly_value),
                "residual_relative": float(relative_residual),
                "residual_ok": bool(relative_residual <= 1e-5),
            }
        )
        distinct_count += 1

    # ---- Vieta -----------------------------------------------------------------------------
    vieta = _vieta(trimmed, roots)
    cubic_relations = None
    if degree == 3:
        a, b, c, d = trimmed
        cubic_relations = [
            f"α + β + γ = −b/a = {format_number(-b / a, 6)}",
            f"αβ + βγ + γα = c/a = {format_number(c / a, 6)}",
            f"αβγ = −d/a = {format_number(-d / a, 6)}",
        ]
    elif degree == 2:
        a, b, c = trimmed
        cubic_relations = [
            f"α + β = −b/a = {format_number(-b / a, 6)}",
            f"αβ = c/a = {format_number(c / a, 6)}",
        ]

    # ---- Quadratic exact/surd form ---------------------------------------------------------
    quadratic = None
    if degree == 2:
        a, b, c = trimmed
        discriminant = b * b - 4.0 * a * c
        scale_d = max(1.0, b * b, abs(4.0 * a * c))
        discriminant = 0.0 if abs(discriminant) <= 1e-12 * scale_d else discriminant
        sqrt_abs = math.sqrt(abs(discriminant))
        is_square = False
        if discriminant >= 0:
            nearest = int(round(sqrt_abs))
            is_square = abs(sqrt_abs - nearest) <= 1e-9 * max(1.0, sqrt_abs)
        def _coef(value: float) -> str:
            return format_number(value, 6)
        minus_b = -b
        if discriminant > 0:
            exact_form = f"({_coef(minus_b)} ± √{_coef(discriminant)}) / {_coef(2 * a)}"
            if is_square:
                exact_form = f"({_coef(minus_b)} ± {int(round(sqrt_abs))}) / {_coef(2 * a)}"
            irrational = not is_square
        elif discriminant == 0:
            exact_form = f"{_coef(minus_b / (2 * a))} (double root)"
            irrational = False
        else:
            exact_form = f"({_coef(minus_b)} ± i√{_coef(-discriminant)}) / {_coef(2 * a)}"
            irrational = False
        quadratic = {
            "a": a,
            "b": b,
            "c": c,
            "discriminant": float(discriminant),
            "sqrt_abs_discriminant": float(sqrt_abs),
            "is_perfect_square": bool(is_square),
            "irrational_roots": bool(irrational),
            "nature": (
                "two distinct real roots" if discriminant > 0 else ("one repeated real root" if discriminant == 0 else "two complex conjugate roots")
            ),
            "exact_form": exact_form,
            "surd_form_example": f"√{_coef(discriminant)}" if discriminant > 0 and not is_square else None,
        }

    # ---- Factored form over the reals --------------------------------------------------------
    real_roots = [row for row in root_rows if row["is_real"]]
    complex_roots = [row for row in root_rows if not row["is_real"]]
    factors: list[str] = []
    used_complex: set[int] = set()
    lead_prefix = "" if abs(leading - 1.0) <= 1e-12 else format_number(leading, 6)
    for row in real_roots:
        r = row["real"]
        if abs(r) <= 1e-9:
            body = variable
        else:
            body = f"{variable} {'+' if r < 0 else '−'} {format_number(abs(r), 6)}"
        if row["multiplicity"] > 1:
            body = f"({body}){str(row['multiplicity']).translate(_SUPERSCRIPTS)}"
        else:
            body = f"({body})"
        factors.append(body)
    for i, row in enumerate(complex_roots):
        if i in used_complex:
            continue
        a_re, a_im = row["real"], row["imag"]
        # Find the conjugate partner.
        partner = None
        for j, other in enumerate(complex_roots):
            if j != i and j not in used_complex and abs(other["real"] - a_re) <= 1e-6 * max(1.0, abs(a_re)) and abs(other["imag"] + a_im) <= 1e-6 * max(1.0, abs(a_im)):
                partner = j
                break
        used_complex.add(i)
        multiplicity = row["multiplicity"]
        if partner is not None:
            used_complex.add(partner)
            multiplicity = max(multiplicity, complex_roots[partner]["multiplicity"])
        sum_ab = 2 * a_re
        product = a_re * a_re + a_im * a_im
        body = f"{variable}² {'−' if sum_ab >= 0 else '+'} {format_number(abs(sum_ab), 6)}{variable} + {format_number(product, 6)}"
        body = f"({body})"
        if multiplicity > 1:
            body += str(multiplicity).translate(_SUPERSCRIPTS)
        factors.append(body)
    factored_form = (lead_prefix + "·" if lead_prefix else "") + "".join(factors) if factors else format_polynomial(trimmed, variable)

    # ---- Verification -------------------------------------------------------------------------
    all_residuals_ok = all(row["residual_ok"] for row in root_rows)
    count_ok = sum(row["multiplicity"] for row in root_rows) == degree
    verified = bool(all_residuals_ok and vieta["all_match"] and count_ok)

    return {
        "variable": variable,
        "coeffs": trimmed,
        "trimmed_leading_zeros": original_length - len(trimmed),
        "monic_coeffs": monic,
        "degree": degree,
        "leading_coefficient": leading,
        "equation": format_polynomial(trimmed, variable) + " = 0",
        "polynomial": format_polynomial(trimmed, variable),
        "roots": root_rows,
        "num_distinct_roots": distinct_count,
        "rational_root_test": rational
        if rational is not None
        else {
            "skipped": True,
            "roots": [],
            "candidates_tested": 0,
            "note": "The coefficients are not close to rational numbers; the Rational Root Theorem does not apply directly.",
        },
        "quadratic": quadratic,
        "vieta": vieta,
        "vieta_relations": cubic_relations,
        "root_patterns": _root_patterns(roots, all(row["multiplicity"] == 1 for row in root_rows)),
        "factored_form": factored_form,
        "verification": {
            "roots_count_ok": bool(count_ok),
            "all_root_residuals_ok": bool(all_residuals_ok),
            "max_relative_residual": max((row["residual_relative"] for row in root_rows), default=0.0),
            "vieta_ok": bool(vieta["all_match"]),
            "verified": verified,
            "method": "numpy.roots (companion-matrix eigenvalues) + exact Fraction rational root test",
        },
    }


# --------------------------------------------------------------------------------------
# Module 8 — formation of equations from roots
# --------------------------------------------------------------------------------------
def form_polynomial(roots: Any, tol: float = 1e-9) -> dict[str, Any]:
    """Expand ``Π (x − rᵢ)`` for the given roots.

    Complex roots must be closed under conjugation (and irrational surd
    roots ``a ± √b`` must be supplied as a pair) so that the resulting
    polynomial has real coefficients; otherwise ``NON_REAL_COEFFICIENTS`` is
    raised instead of silently dropping imaginary parts.
    """
    if not isinstance(roots, (list, tuple)) or len(roots) == 0:
        raise MathError("Provide at least one root to form a polynomial.", "INVALID_ROOTS")
    parsed: list[complex] = []
    for index, raw in enumerate(roots):
        try:
            parsed.append(to_complex(raw))
        except MathError as exc:
            raise MathError(f"Root {index + 1} is invalid: {exc.message}", "INVALID_ROOTS") from None

    coefficients: list[complex] = [1.0 + 0.0j]
    for root in parsed:
        new = [0j] * (len(coefficients) + 1)
        for i, coefficient in enumerate(coefficients):
            new[i] += coefficient
            new[i + 1] += -root * coefficient
        coefficients = new
    max_imag = max(abs(c.imag) for c in coefficients)
    real_scale = max(1.0, max(abs(c.real) for c in coefficients))
    if max_imag > 1e-7 * real_scale:
        raise MathError(
            "The given roots are not closed under complex conjugation, so the expanded polynomial has non-real "
            "coefficients. Add the conjugate partners (for example a − bi for every a + bi) to obtain a real polynomial.",
            "NON_REAL_COEFFICIENTS",
            {"max_imaginary_part": float(max_imag)},
        )
    real_coeffs = [0.0 if abs(c.real) <= 1e-12 * real_scale else float(c.real) for c in coefficients]
    real_coeffs[0] = 1.0

    residuals: list[float] = []
    scale = max(1.0, max(abs(c) for c in real_coeffs))
    for root in parsed:
        magnitude = abs(root)
        denominator = sum(abs(c) * (magnitude ** (len(real_coeffs) - 1 - i)) for i, c in enumerate(real_coeffs))
        residuals.append(abs(complex(poly_eval(real_coeffs, root))) / max(denominator, 1e-300))
    max_residual = max(residuals)
    conjugate_pairs = sum(1 for root in parsed if abs(root.imag) > 1e-12) // 2
    irrational_pairs = sum(1 for root in parsed if abs(root.imag) <= 1e-12 and abs(root.real - round(root.real)) > 1e-9) // 2
    return {
        "coeffs": real_coeffs,
        "degree": len(real_coeffs) - 1,
        "roots_given": [cnum(r) for r in parsed],
        "monic": True,
        "conjugate_pairs": int(conjugate_pairs),
        "factored_form": " · ".join(
            (
                ("x" if abs(complex(r).real) <= 1e-12 else f"(x {'+' if complex(r).real < 0 else '−'} {format_number(abs(complex(r).real), 6)})")
                if abs(complex(r).imag) <= 1e-12
                else f"(x − ({format_complex(r, 6)}))"
            )
            for r in parsed
        ),
        "polynomial": format_polynomial(real_coeffs, "x"),
        "verification": {
            "max_relative_residual": float(max_residual),
            "verified": bool(max_residual <= 1e-6),
            "residuals": [float(v) for v in residuals],
            "detail": "Each given root was substituted back into the expanded polynomial: |p(rᵢ)| / scale ≈ 0.",
        },
        "note": (
            "The polynomial is formed as Π(x − rᵢ); conjugate pairs automatically combine into real quadratic factors "
            "(for example (x − (a + bi))(x − (a − bi)) = x² − 2ax + a² + b²)."
        ),
    }


# --------------------------------------------------------------------------------------
# Module 8 — root transformations
# --------------------------------------------------------------------------------------
def _strip_leading_zeros(coeffs: list[float], tol: float = 1e-12) -> list[float]:
    scale = max(1.0, max(abs(c) for c in coeffs))
    start = 0
    while start < len(coeffs) - 1 and abs(coeffs[start]) <= tol * scale:
        start += 1
    return [0.0 if abs(c) <= tol * scale else float(c) for c in coeffs[start:]]


def _match_roots(expected: list[complex], actual: list[complex]) -> float:
    """Greedy nearest-neighbour matching; returns the largest matched distance."""
    if len(expected) != len(actual):
        return float("inf")
    remaining = list(actual)
    worst = 0.0
    for root in expected:
        if not remaining:
            return float("inf")
        distances = [abs(root - candidate) for candidate in remaining]
        best = int(np.argmin(distances))
        worst = max(worst, distances[best])
        remaining.pop(best)
    return float(worst)


def transform_polynomial(coeffs: Any, operation: str, value: float = 0.0, tol: float = 1e-9) -> dict[str, Any]:
    """Transform the roots of a polynomial and build the transformed equation.

    Operations (``r`` is a root of the input polynomial)::

        shift       q(y) = p(y − h)        roots r + h
        scale       q(y) = kⁿ p(y / k)     roots k·r          (k ≠ 0)
        negate      q(y) = p(−y)           roots −r
        reciprocal  q(y) = yⁿ p(1 / y)     roots 1 / r        (r ≠ 0, a₀ ≠ 0)

    Coefficients are transformed by exact polynomial algebra.  The routine
    then computes the roots of the transformed polynomial and checks that
    they equal the mapped original roots.
    """
    trimmed = trim_coefficients(coeffs)
    n = len(trimmed) - 1
    op = str(operation or "").strip().lower().replace("_", "-")
    aliases = {
        "shift": "shift",
        "translate": "shift",
        "roots+h": "shift",
        "scale": "scale",
        "scaling": "scale",
        "negate": "negate",
        "negation": "negate",
        "sign": "negate",
        "reciprocal": "reciprocal",
        "reciprocate": "reciprocal",
        "reciprocal-roots": "reciprocal",
    }
    if op not in aliases:
        raise MathError(
            f"Unknown transformation '{operation}'. Use 'shift', 'scale', 'negate' or 'reciprocal'.",
            "INVALID_TRANSFORMATION",
        )
    op = aliases[op]
    try:
        h = float(value)
    except (TypeError, ValueError):
        raise MathError("Transformation value must be a real number.", "INVALID_NUMBER") from None
    if not math.isfinite(h):
        raise MathError("Transformation value must be finite.", "INVALID_NUMBER")

    if op == "shift":
        # q(y) = p(y − h) via Horner composition.
        result: list[float] = [0.0]
        for coefficient in trimmed:
            new = [0.0] * (len(result) + 1)
            for j, current in enumerate(result):
                new[j] += current
                new[j + 1] += -h * current
            new[-1] += coefficient
            result = new
        output = _strip_leading_zeros(result)
        label = f"Shift roots by h = {format_number(h, 6)}: q(y) = p(y − {format_number(h, 6)})" if h >= 0 else f"Shift roots by h = {format_number(h, 6)}: q(y) = p(y + {format_number(-h, 6)})"
        description = "Replacing x by (y − h) moves every root to r + h."
        expected = [complex(r) + h for r in roots_of_polynomial(trimmed)]
        variable = "y"
        value_used = h
    elif op == "scale":
        if abs(h) <= 1e-15:
            raise MathError("Scaling factor k must be non-zero (k = 0 collapses all roots to 0).", "INVALID_SCALE")
        output = _strip_leading_zeros([coefficient * (h ** i) for i, coefficient in enumerate(trimmed)])
        label = f"Scale roots by k = {format_number(h, 6)}: q(y) = ({format_number(h, 6)}){str(n).translate(_SUPERSCRIPTS)} · p(y / {format_number(h, 6)})"
        description = "Replacing x by y/k and multiplying by kⁿ multiplies every root by k."
        expected = [complex(r) * h for r in roots_of_polynomial(trimmed)]
        variable = "y"
        value_used = h
    elif op == "negate":
        output = _strip_leading_zeros([coefficient * ((-1.0) ** (n - i)) for i, coefficient in enumerate(trimmed)])
        label = "Negate the roots: q(y) = p(−y)"
        description = "Replacing x by −y reflects every root to −r."
        expected = [-complex(r) for r in roots_of_polynomial(trimmed)]
        variable = "y"
        value_used = 0.0
    else:  # reciprocal
        if abs(trimmed[-1]) <= 1e-12 * max(1.0, max(abs(c) for c in trimmed)):
            raise MathError(
                "The constant term is zero (x = 0 is a root), so the reciprocal roots 1/r do not exist. "
                "The reciprocal transformation requires a₀ ≠ 0.",
                "RECIPROCAL_UNDEFINED",
            )
        output = _strip_leading_zeros(list(reversed(trimmed)))
        label = "Reciprocate the roots: q(y) = yⁿ · p(1/y)"
        description = "Reversing the coefficients maps every non-zero root r to 1/r. A palindromic polynomial is a fixed point of this transformation."
        expected = [1.0 / complex(r) for r in roots_of_polynomial(trimmed)]
        variable = "y"
        value_used = 0.0

    output_roots = [complex(r) for r in roots_of_polynomial(output)]
    max_difference = _match_roots(expected, output_roots)
    root_scale = max([1.0] + [abs(r) for r in expected] + [abs(r) for r in output_roots])
    verified = bool(max_difference <= 1e-5 * max(1.0, root_scale))
    mapping = [
        {"from": cnum(complex(r)), "to": cnum(mapped)}
        for r, mapped in zip(roots_of_polynomial(trimmed), expected)
    ]
    return {
        "operation": op,
        "label": label,
        "description": description,
        "value": float(value_used),
        "input_coeffs": trimmed,
        "output_coeffs": output,
        "input_polynomial": format_polynomial(trimmed, "x"),
        "output_polynomial": format_polynomial(output, variable),
        "output_variable": variable,
        "input_roots": [cnum(complex(r)) for r in roots_of_polynomial(trimmed)],
        "output_roots": [cnum(r) for r in output_roots],
        "mapping": mapping,
        "verification": {
            "max_root_difference": float(max_difference),
            "tolerance": float(1e-5 * max(1.0, root_scale)),
            "verified": verified,
            "detail": "Roots of the transformed polynomial were computed independently and matched to the mapped roots of p.",
        },
    }
