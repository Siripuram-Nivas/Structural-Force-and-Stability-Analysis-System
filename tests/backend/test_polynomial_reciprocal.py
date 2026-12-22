"""Modules 7, 8 & 9 — theory of equations, formation/transformation and reciprocal equations.

Key honesty requirement: the engine must never label a non-reciprocal
polynomial as reciprocal.  The valid "reciprocal closure"
q(x) = p(x)·xⁿ·p(1/x) is a *construction* whose result q is palindromic for
every p with p(0) ≠ 0; it is not a claim that p itself is reciprocal.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from app.mathematics.exceptions import MathError
from app.mathematics.polynomial import analyze_polynomial, form_polynomial, transform_polynomial
from app.mathematics.reciprocal_equations import recognize_reciprocal, reciprocal_closure, solve_reciprocal


# --------------------------------------------------------------------------------------
# Module 7 — roots, rational root test, surds, Vieta, AP / GP / HP
# --------------------------------------------------------------------------------------
def test_quadratic_with_surds_is_reported_exactly():
    result = analyze_polynomial([1, -4, 1])  # x² − 4x + 1 = 0 → x = 2 ± √3
    assert result["degree"] == 2
    assert result["equation"] == "x² − 4x + 1 = 0"
    assert result["verification"]["verified"] is True
    assert result["verification"]["vieta_ok"] is True
    roots = {round(row["numeric"], 9): row for row in result["roots"]}
    assert set(roots) == {round(2 - math.sqrt(3), 9), round(2 + math.sqrt(3), 9)}
    assert roots[round(2 + math.sqrt(3), 9)]["value"]["re"] == pytest.approx(3.7320508075688772, abs=1e-9)
    assert roots[round(2 + math.sqrt(3), 9)]["value"]["im"] == pytest.approx(0.0, abs=1e-12)
    assert roots[round(2 - math.sqrt(3), 9)]["value"]["re"] == pytest.approx(0.2679491924311228, abs=1e-9)
    assert all(row["is_real"] is True and row["multiplicity"] == 1 for row in result["roots"])
    assert all(row["classification"] == "irrational" for row in result["roots"])

    quadratic = result["quadratic"]
    assert quadratic["a"] == 1.0 and quadratic["b"] == -4.0 and quadratic["c"] == 1.0
    assert quadratic["discriminant"] == pytest.approx(12.0, abs=1e-12)
    assert quadratic["is_perfect_square"] is False
    assert quadratic["irrational_roots"] is True
    assert quadratic["exact_form"] == "(4 ± √12) / 2"

    # Vieta: α + β = 4, αβ = 1
    vieta = result["vieta"]
    assert vieta["all_match"] is True
    assert "4" in result["vieta_relations"][0]
    # Irrational roots are shown numerically; the quadratic itself is reproduced exactly by the surd form above.
    assert result["factored_form"] == "(x − 0.267949)(x − 3.732051)"


def test_cubic_with_three_integer_roots_in_arithmetic_progression():
    # (x − 1)(x − 3)(x − 5) = x³ − 9x² + 23x − 15
    result = analyze_polynomial([1, -9, 23, -15])
    labels = [row["label"] for row in result["roots"]]
    assert labels == ["1", "3", "5"]
    assert all(row["classification"] == "rational" for row in result["roots"])
    assert result["factored_form"] == "(x − 1)(x − 3)(x − 5)"
    assert [entry["value"] for entry in result["rational_root_test"]["roots"]] == [1.0, 3.0, 5.0]
    assert [entry["exact"] for entry in result["rational_root_test"]["roots"]] == ["1", "3", "5"]

    patterns = result["root_patterns"]
    assert patterns["all_real"] is True and patterns["distinct"] is True
    assert patterns["meaningful"] is True
    assert patterns["ap"] is True
    assert patterns["gp"] is False
    assert patterns["hp"] is False
    assert "AP" in patterns["note"]

    # Vieta for a cubic: sum = 9, pair sum = 23, product = 15, with signs from ax³ + bx² + cx + d
    assert result["vieta"]["all_match"] is True
    relations = " ".join(result["vieta_relations"])
    assert "α + β + γ = −b/a = 9" in relations
    assert "αβ + βγ + γα = c/a = 23" in relations
    assert "αβγ = −d/a = 15" in relations
    # Independent check: expand the factored form
    expanded = np.poly([1.0, 3.0, 5.0])
    assert expanded == pytest.approx([1.0, -9.0, 23.0, -15.0], abs=1e-9)
    assert result["verification"]["verified"] is True


def test_cubic_with_roots_in_geometric_progression():
    # (x − 1)(x − 2)(x − 4) = x³ − 7x² + 14x − 8
    result = analyze_polynomial([1, -7, 14, -8])
    assert [row["label"] for row in result["roots"]] == ["1", "2", "4"]
    patterns = result["root_patterns"]
    assert patterns["gp"] is True
    assert patterns["ap"] is False
    assert patterns["hp"] is False
    assert "GP" in patterns["note"]
    assert result["verification"]["verified"] is True


def test_cubic_with_roots_in_harmonic_progression():
    # Roots 1, 1/2, 1/3 → 6(x − 1)(x − 1/2)(x − 1/3) = 6x³ − 11x² + 6x − 1
    result = analyze_polynomial([6, -11, 6, -1])
    numeric = sorted(row["numeric"] for row in result["roots"])
    assert numeric == pytest.approx([1.0 / 3.0, 0.5, 1.0], abs=1e-9)
    patterns = result["root_patterns"]
    assert patterns["hp"] is True
    assert patterns["ap"] is False and patterns["gp"] is False
    assert "HP" in patterns["note"]
    assert result["vieta"]["all_match"] is True
    assert result["verification"]["verified"] is True


def test_irreducible_cubic_x3_minus_3x_plus_1_has_no_rational_root():
    result = analyze_polynomial([1, 0, -3, 1])
    assert result["rational_root_test"]["roots"] == []
    assert [row["classification"] for row in result["roots"]] == ["irrational", "irrational", "irrational"]
    values = sorted(row["numeric"] for row in result["roots"])
    # Known trigonometric values: 2cos(2π/9), 2cos(4π/9), 2cos(8π/9)
    expected = sorted([2 * math.cos(2 * math.pi / 9), 2 * math.cos(4 * math.pi / 9), 2 * math.cos(8 * math.pi / 9)])
    assert values == pytest.approx(expected, abs=1e-8)
    assert values[0] == pytest.approx(-1.8793852415718, abs=1e-8)
    assert values[1] == pytest.approx(0.3472963553339, abs=1e-8)
    assert values[2] == pytest.approx(1.5320888862380, abs=1e-8)
    # Vieta: roots sum to 0, pair sum −3, product −1
    assert sum(values) == pytest.approx(0.0, abs=1e-9)
    assert values[0] * values[1] + values[1] * values[2] + values[0] * values[2] == pytest.approx(-3.0, abs=1e-8)
    assert values[0] * values[1] * values[2] == pytest.approx(-1.0, abs=1e-8)
    assert result["verification"]["verified"] is True


def test_x3_minus_2_has_one_real_and_two_complex_roots():
    result = analyze_polynomial([1, 0, 0, -2])
    real = [row for row in result["roots"] if row["is_real"]]
    complex_rows = [row for row in result["roots"] if not row["is_real"]]
    assert len(real) == 1 and len(complex_rows) == 2
    a = 2.0 ** (1.0 / 3.0)
    assert real[0]["numeric"] == pytest.approx(a, abs=1e-9)
    # The complex cube roots of 2 are a·(−1/2 ± i√3/2)
    complex_values = sorted((row["numeric"]["re"], row["numeric"]["im"]) for row in complex_rows)
    assert complex_values[0] == pytest.approx((-a / 2, -a * math.sqrt(3) / 2), abs=1e-9)
    assert complex_values[1] == pytest.approx((-a / 2, a * math.sqrt(3) / 2), abs=1e-9)
    assert all(row["residual_ok"] for row in result["roots"])
    assert result["verification"]["verified"] is True
    # Independent check with numpy.roots
    assert sorted(np.roots([1, 0, 0, -2]).real) == pytest.approx(sorted(row["numeric"] if row["is_real"] else row["numeric"]["re"] for row in result["roots"]), abs=1e-8)


def test_repeated_root_is_reported_with_multiplicity():
    result = analyze_polynomial([1, -2, 1])  # (x − 1)²
    assert len(result["roots"]) == 1
    row = result["roots"][0]
    assert row["label"] == "1"
    assert row["multiplicity"] == 2
    assert result["factored_form"] == "(x − 1)²"
    assert result["root_patterns"]["distinct"] is False
    assert result["verification"]["verified"] is True


def test_complex_conjugate_pair_from_literal_coefficients():
    result = analyze_polynomial([1, 0, 1])  # x² + 1
    labels = {row["label"] for row in result["roots"]}
    assert labels == {"i", "−i"}
    assert all(row["classification"] == "purely imaginary" for row in result["roots"])
    assert all(row["magnitude"] == pytest.approx(1.0, abs=1e-12) for row in result["roots"])
    assert result["verification"]["verified"] is True


def test_invalid_polynomial_inputs_raise_structured_errors():
    with pytest.raises(MathError) as zero:
        analyze_polynomial([0, 0, 0])
    assert zero.value.code == "DEGREE_UNDEFINED"
    with pytest.raises(MathError) as empty:
        analyze_polynomial([])
    assert empty.value.code == "INVALID_POLYNOMIAL"


# --------------------------------------------------------------------------------------
# Module 8 — forming and transforming equations
# --------------------------------------------------------------------------------------
def test_form_polynomial_from_integer_roots():
    result = form_polynomial([-1, 1, 2])
    assert result["coeffs"] == pytest.approx([1.0, -2.0, -1.0, 2.0], abs=1e-12)
    assert result["polynomial"] == "x³ − 2x² − x + 2"
    assert result["degree"] == 3
    assert result["monic"] is True
    assert result["verification"]["verified"] is True
    assert result["verification"]["max_relative_residual"] < 1e-12
    # (x + 1)(x − 1)(x − 2) = (x² − 1)(x − 2) = x³ − 2x² − x + 2 — independent expansion
    assert np.poly([-1.0, 1.0, 2.0]) == pytest.approx(result["coeffs"], abs=1e-12)


def test_form_polynomial_from_complex_conjugate_pair():
    result = form_polynomial([{"re": 1, "im": 2}, {"re": 1, "im": -2}])
    # (x − (1 + 2i))(x − (1 − 2i)) = (x − 1)² + 4 = x² − 2x + 5
    assert result["coeffs"] == pytest.approx([1.0, -2.0, 5.0], abs=1e-12)
    assert result["polynomial"] == "x² − 2x + 5"
    assert result["conjugate_pairs"] == 1
    assert result["verification"]["verified"] is True


def test_form_polynomial_rejects_unpaired_complex_root():
    # Real coefficients require non-real roots to come in conjugate pairs.
    with pytest.raises(MathError) as info:
        form_polynomial([{"re": 1, "im": 2}])
    assert info.value.code == "NON_REAL_COEFFICIENTS"


@pytest.mark.parametrize(
    "operation,value,expected_coeffs,expected_text",
    [
        ("shift", 2, [1.0, -8.0, 13.0], "y² − 8y + 13"),  # roots 4 ± √3
        ("scale", 2, [1.0, -8.0, 4.0], "y² − 8y + 4"),  # roots 4 ± 2√3
        ("negate", 0, [1.0, 4.0, 1.0], "y² + 4y + 1"),  # roots −2 ∓ √3
        ("reciprocal", 0, [1.0, -4.0, 1.0], "y² − 4y + 1"),  # roots 1/(2 ± √3) = 2 ∓ √3
    ],
)
def test_transform_roots_of_x2_minus_4x_plus_1(operation, value, expected_coeffs, expected_text):
    result = transform_polynomial([1, -4, 1], operation, value)
    assert result["output_coeffs"] == pytest.approx(expected_coeffs, abs=1e-10)
    assert result["output_polynomial"] == expected_text
    assert result["verification"]["verified"] is True
    assert result["verification"]["max_root_difference"] < 1e-9
    assert len(result["mapping"]) == 2
    assert result["verification"]["max_root_difference"] <= result["verification"]["tolerance"]


def test_shift_maps_roots_exactly():
    # Roots of x² − 4x + 1 are 2 ± √3.  Shifting roots by +2 gives 4 ± √3, roots of y² − 8y + 13.
    result = transform_polynomial([1, -4, 1], "shift", 2)
    mapped = sorted(entry["to"]["re"] for entry in result["mapping"])
    assert mapped == pytest.approx([4 - math.sqrt(3), 4 + math.sqrt(3)], abs=1e-9)
    # y² − 8y + 13 evaluated at 4 + √3: (4+√3)² − 8(4+√3) + 13 = 16+8√3+3 − 32 − 8√3 + 13 = 0
    assert np.polyval([1.0, -8.0, 13.0], 4 + math.sqrt(3)) == pytest.approx(0.0, abs=1e-9)


def test_transform_rejects_invalid_operations_and_values():
    with pytest.raises(MathError):
        transform_polynomial([1, -4, 1], "explode", 2)
    with pytest.raises(MathError):
        transform_polynomial([1, -4, 1], "scale", 0)  # scaling roots by zero collapses the polynomial


# --------------------------------------------------------------------------------------
# Module 9 — reciprocal equations: recognition
# --------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "coeffs,expected_kind",
    [
        ([3, -16, 26, -16, 3], "palindromic"),  # (x² − 4x + 3)(3x² − 4x + 1)
        ([2, -5, 3, 3, -5, 2], "palindromic"),  # odd degree 5
        ([1, 0, 1], "palindromic"),  # x² + 1
        ([1, -4, 1], "palindromic"),  # x² − 4x + 1
        ([1, 3, 0, -3, -1], "anti_palindromic"),  # x⁴ + 3x³ − 3x − 1
        ([2, 0, -5, 0, 2], "palindromic"),  # even-degree with missing terms: 2x⁴ − 5x² + 2
    ],
)
def test_reciprocal_recognition_accepts_genuine_reciprocal_equations(coeffs, expected_kind):
    recognition = recognize_reciprocal(coeffs)
    assert recognition["is_reciprocal"] is True
    assert recognition["kind"] == expected_kind
    assert recognition["degree"] == len(coeffs) - 1
    assert recognition["parity"] == ("even" if recognition["degree"] % 2 == 0 else "odd")


@pytest.mark.parametrize(
    "coeffs",
    [
        [1, 0, -3, 1],  # x³ − 3x + 1: a₀ = 1, a₃ = 1 but a₁ = 0 ≠ −3 = a₂
        [1, 2, 3],  # x² + 2x + 3
        [1, 1, 2, 1],  # 1,1,2,1: a₁ = 1 vs a₂ = 2
        [1, 2, 2],  # x² + 2x + 2: a₀ = 1 ≠ 2 = a₂
        [1, 0, -1, 0],  # constant term zero: x is a factor, not reciprocal in the standard sense
    ],
)
def test_reciprocal_recognition_never_falsely_claims_non_reciprocal(coeffs):
    recognition = recognize_reciprocal(coeffs)
    assert recognition["is_reciprocal"] is False
    assert recognition["kind"] is None
    solution = solve_reciprocal(coeffs)
    assert solution["is_reciprocal"] is False
    assert solution["roots"] == [] and solution["root_rows"] == []
    assert solution["verification"] is None
    assert "NOT reciprocal" in " ".join(recognition["notes"])


# --------------------------------------------------------------------------------------
# Module 9 — solving reciprocal equations
# --------------------------------------------------------------------------------------
def test_solve_even_quartic_from_reciprocal_closure():
    # q(x) = 3x⁴ − 16x³ + 26x² − 16x + 3 = (x − 1)²(3x − 1)(x − 3)
    coeffs = [3, -16, 26, -16, 3]
    result = solve_reciprocal(coeffs)
    assert result["is_reciprocal"] is True
    assert result["kind"] == "palindromic"
    assert result["degree"] == 4 and result["degree_even"] == 4 and result["m"] == 2
    # u = x + 1/x: 3(u² − 2) − 16u + 26 = 0 → 3u² − 16u + 20 = 0 → u² − (16/3)u + 20/3 = 0
    assert result["u_polynomial"] == pytest.approx([1.0, -16.0 / 3.0, 20.0 / 3.0], abs=1e-9)
    assert result["u_polynomial_string"] == "u² − 5.333333u + 6.666667"
    u_values = sorted(entry["re"] for entry in result["u_roots"])
    assert u_values == pytest.approx([2.0, 10.0 / 3.0], abs=1e-9)
    # u = 2 gives (x − 1)² = 0 → x = 1 double; u = 10/3 gives 3x² − 10x + 3 = 0 → x = 3, 1/3
    rows = {row["label"]: row for row in result["root_rows"]}
    assert set(rows) == {"3", "0.333333", "1"}
    assert rows["3"]["multiplicity"] == 1
    assert rows["0.333333"]["multiplicity"] == 1
    assert rows["1"]["multiplicity"] == 2
    assert "Divide by x^2 and substitute u = x + 1/x" in [step["title"] for step in result["steps"]]

    # Every distinct root satisfies the ORIGINAL polynomial to working precision
    for root in (3.0, 1.0 / 3.0, 1.0):
        assert np.polyval(coeffs, root) == pytest.approx(0.0, abs=1e-9)
    # Independent factorisation check
    expanded = np.polymul(np.polymul([1, -1], [1, -1]), np.polymul([3, -1], [1, -3]))
    assert expanded == pytest.approx(coeffs, abs=1e-9)
    verification = result["verification"]
    assert verification["verified"] is True
    assert verification["roots_count_ok"] is True
    assert verification["residuals_ok"] is True
    assert verification["pairing_ok"] is True
    assert verification["max_relative_residual"] < 1e-12
    assert verification["count"] == {"found": 4, "expected": 4}


def test_solve_quartic_with_complex_conjugate_pair_on_unit_circle():
    # 3x⁴ − 16x³ + 22x² − 16x + 3 = (x² − 4x + 1)(3x² − 4x + 3)
    coeffs = [3, -16, 22, -16, 3]
    result = solve_reciprocal(coeffs)
    assert result["is_reciprocal"] is True
    assert result["u_polynomial_string"] == "u² − 5.333333u + 5.333333"
    rows = {row["label"]: row for row in result["root_rows"]}
    assert rows["3.732051"]["is_real"] is True
    assert rows["0.267949"]["is_real"] is True
    assert rows["0.666667 + 0.745356i"]["is_real"] is False
    assert rows["0.666667 − 0.745356i"]["is_real"] is False
    roots = result["roots"]
    real_parts = sorted(root["re"] for root in roots)
    assert real_parts[0] == pytest.approx(2 - math.sqrt(3), abs=1e-6)
    assert real_parts[-1] == pytest.approx(2 + math.sqrt(3), abs=1e-6)
    # Complex pair: (2 ± i√5)/3, modulus 1 (conjugate reciprocal pair)
    complex_roots = [complex(root["re"], root["im"]) for root in roots if abs(root["im"]) > 1e-9]
    assert len(complex_roots) == 2
    for root in complex_roots:
        assert root.real == pytest.approx(2.0 / 3.0, abs=1e-6)
        assert abs(root.imag) == pytest.approx(math.sqrt(5.0) / 3.0, abs=1e-6)
        assert abs(root) == pytest.approx(1.0, abs=1e-6)
    for root in roots:
        assert abs(np.polyval(coeffs, complex(root["re"], root["im"]))) < 1e-7
    assert result["verification"]["verified"] is True
    # Reciprocal pairing: 0.267949 = 1/3.732051
    assert 3.7320508075688772 * 0.2679491924311228 == pytest.approx(1.0, abs=1e-12)


def test_solve_odd_degree_palindromic_factors_out_x_plus_1():
    # 2x⁵ − 5x⁴ + 3x³ + 3x² − 5x + 2 = (x + 1)²(x − 1)(2x² − 3x + 2)
    coeffs = [2, -5, 3, 3, -5, 2]
    result = solve_reciprocal(coeffs)
    assert result["kind"] == "palindromic"
    # After factoring out (x + 1) the remaining palindromic equation has even degree 4 → m = 2.
    assert result["degree"] == 5 and result["degree_even"] == 4 and result["m"] == 2
    assert any(factor["factor"] == "x + 1" for factor in result["factors"])
    assert "Factor out (x + 1)" in [step["title"] for step in result["steps"]]
    rows = {row["label"]: row for row in result["root_rows"]}
    assert rows["-1"]["multiplicity"] == 1
    assert rows["1"]["multiplicity"] == 2
    assert rows["0.75 + 0.661438i"]["multiplicity"] == 1
    assert rows["0.75 − 0.661438i"]["multiplicity"] == 1
    assert result["u_polynomial_string"] == "u² − 3.5u + 3"
    for root in (-1.0, 1.0, complex(0.75, 0.6614378277661477), complex(0.75, -0.6614378277661477)):
        assert abs(np.polyval(coeffs, root)) < 1e-8
    assert result["verification"]["verified"] is True


def test_solve_anti_palindromic_quartic_always_has_roots_plus_minus_one():
    coeffs = [1, 3, 0, -3, -1]
    result = solve_reciprocal(coeffs)
    assert result["is_reciprocal"] is True
    assert result["kind"] == "anti_palindromic"
    rows = {row["label"]: row for row in result["root_rows"]}
    assert "-1" in rows and "1" in rows
    assert rows["-0.381966"]["multiplicity"] == 1
    assert rows["-2.618034"]["multiplicity"] == 1
    # The remaining quadratic is x² + 3x + 1 = 0 → roots (−3 ± √5)/2
    assert rows["-0.381966"]["value"]["re"] == pytest.approx((-3 + math.sqrt(5)) / 2, abs=1e-6)
    assert rows["-2.618034"]["value"]["re"] == pytest.approx((-3 - math.sqrt(5)) / 2, abs=1e-6)
    for root in (1.0, -1.0, (-3 + math.sqrt(5)) / 2, (-3 - math.sqrt(5)) / 2):
        assert np.polyval(coeffs, root) == pytest.approx(0.0, abs=1e-9)
    assert result["verification"]["verified"] is True


def test_solve_quadratic_reciprocal_equations():
    # x² + 1 = 0 → u = x + 1/x gives U(u) = u ⇒ u = 0 ⇒ x² + 1 = 0 ⇒ x = ±i
    plus = solve_reciprocal([1, 0, 1])
    assert plus["u_polynomial_string"] == "u"
    assert sorted(row["label"] for row in plus["root_rows"]) == ["i", "−i"]
    assert plus["verification"]["verified"] is True

    # x² − 4x + 1 = 0 → u = 4 → x = 2 ± √3
    minus = solve_reciprocal([1, -4, 1])
    assert minus["u_polynomial_string"] == "u − 4"
    labels = sorted(row["label"] for row in minus["root_rows"])
    assert labels == ["0.267949", "3.732051"]
    assert minus["verification"]["verified"] is True


# --------------------------------------------------------------------------------------
# Reciprocal closure — the honest link to a 2×2 characteristic polynomial
# --------------------------------------------------------------------------------------
def test_reciprocal_closure_of_characteristic_polynomial_lambda2_minus_4lambda_plus_3():
    # p(λ) = det(λI − T) for T = [[2, 1], [1, 2]] is λ² − 4λ + 3.  p itself is NOT reciprocal (1 ≠ 3).
    p = [1, -4, 3]
    assert recognize_reciprocal(p)["is_reciprocal"] is False

    closure = reciprocal_closure(p)
    # xⁿp(1/x) = 3x² − 4x + 1, so q(x) = (x² − 4x + 3)(3x² − 4x + 1) = 3x⁴ − 16x³ + 26x² − 16x + 3
    assert closure["q"] == pytest.approx([3.0, -16.0, 26.0, -16.0, 3.0], abs=1e-12)
    assert closure["q_polynomial"] == "3x⁴ − 16x³ + 26x² − 16x + 3"
    assert closure["degree"] == 4
    assert closure["recognition"]["is_reciprocal"] is True
    assert closure["recognition"]["kind"] == "palindromic"
    # The coefficients satisfy q_k = q_(4−k); this is what makes q palindromic.
    q = closure["q"]
    assert q == list(reversed(q))
    # Independent polynomial multiplication
    assert np.polymul([1.0, -4.0, 3.0], [3.0, -4.0, 1.0]) == pytest.approx(q, abs=1e-9)

    solution = solve_reciprocal(q)
    assert solution["is_reciprocal"] is True
    assert solution["verification"]["verified"] is True
    roots = {row["label"]: row["multiplicity"] for row in solution["root_rows"]}
    assert roots == {"3": 1, "0.333333": 1, "1": 2}


def test_reciprocal_closure_is_palindromic_for_a_non_reciprocal_cubic():
    # p(x) = x³ − 3x + 1 is not reciprocal, has no rational roots, and the closure of degree 2n = 6 is palindromic.
    p = [1, 0, -3, 1]
    assert recognize_reciprocal(p)["is_reciprocal"] is False
    closure = reciprocal_closure(p)
    assert closure["degree"] == 6
    assert closure["recognition"]["is_reciprocal"] is True
    assert closure["recognition"]["kind"] == "palindromic"
    q = closure["q"]
    assert q == pytest.approx(list(reversed(q)), abs=1e-12)
    # x³p(1/x) = x³ − 3x² + 1, so q = (x³ − 3x + 1)(x³ − 3x² + 1) = x⁶ − 3x⁵ − 3x⁴ + 11x³ − 3x² − 3x + 1
    assert q == pytest.approx([1.0, -3.0, -3.0, 11.0, -3.0, -3.0, 1.0], abs=1e-9)
    assert closure["q_polynomial"] == "x⁶ − 3x⁵ − 3x⁴ + 11x³ − 3x² − 3x + 1"
    assert np.polymul([1.0, 0.0, -3.0, 1.0], [1.0, -3.0, 0.0, 1.0]) == pytest.approx(q, abs=1e-9)


def test_reciprocal_closure_requires_nonzero_constant_term():
    with pytest.raises(MathError) as info:
        reciprocal_closure([1, 0, -1, 0])  # constant term zero → 1/root undefined
    assert info.value.code == "RECIPROCAL_UNDEFINED"


# --------------------------------------------------------------------------------------
# API — polynomial + reciprocal endpoints
# --------------------------------------------------------------------------------------
def test_polynomial_analyze_endpoint_reports_roots_and_honest_reciprocal_flag(client):
    ap = client.post("/api/polynomial/analyze", json={"coeffs": [1, -9, 23, -15]})
    assert ap.status_code == 200
    data = ap.json()
    assert data["factored_form"] == "(x − 1)(x − 3)(x − 5)"
    assert data["root_patterns"]["ap"] is True
    assert data["verification"]["verified"] is True
    assert data["reciprocal_recognition"]["is_reciprocal"] is False
    assert "NOT a reciprocal equation" in data["reciprocal_recognition"]["note"]

    recip = client.post("/api/polynomial/analyze", json={"coeffs": [3, -16, 26, -16, 3]}).json()
    assert recip["reciprocal_recognition"]["is_reciprocal"] is True
    assert recip["reciprocal_recognition"]["kind"] == "palindromic"
    assert recip["verification"]["verified"] is True

    surd = client.post("/api/polynomial/analyze", json={"coeffs": [1, -4, 1]}).json()
    assert surd["quadratic"]["exact_form"] == "(4 ± √12) / 2"
    assert surd["verification"]["verified"] is True


def test_polynomial_form_and_transform_endpoints(client):
    formed = client.post(
        "/api/polynomial/form",
        json={"roots": [{"re": 1, "im": 2}, {"re": 1, "im": -2}, 3]},
    )
    assert formed.status_code == 200
    data = formed.json()
    assert data["coeffs"] == pytest.approx([1.0, -5.0, 11.0, -15.0], abs=1e-9)
    assert data["polynomial"] == "x³ − 5x² + 11x − 15"
    assert data["verification"]["verified"] is True
    # (x² − 2x + 5)(x − 3) = x³ − 5x² + 11x − 15
    assert np.polymul([1.0, -2.0, 5.0], [1.0, -3.0]) == pytest.approx(data["coeffs"], abs=1e-9)

    bad = client.post("/api/polynomial/form", json={"roots": [{"re": 1, "im": 2}]})
    assert bad.status_code == 422
    assert bad.json()["detail"]["code"] == "NON_REAL_COEFFICIENTS"

    transformed = client.post(
        "/api/polynomial/transform",
        json={"coeffs": [1, -4, 1], "operation": "scale", "value": 2},
    )
    assert transformed.status_code == 200
    data = transformed.json()
    assert data["output_polynomial"] == "y² − 8y + 4"
    assert data["verification"]["verified"] is True


def test_reciprocal_endpoints_recognize_solve_and_closure(client):
    recognized = client.post("/api/reciprocal/recognize", json={"coeffs": [1, 0, -3, 1]}).json()
    assert recognized["is_reciprocal"] is False and recognized["kind"] is None

    solved = client.post("/api/reciprocal/solve", json={"coeffs": [3, -16, 26, -16, 3]})
    assert solved.status_code == 200
    data = solved.json()
    assert data["is_reciprocal"] is True
    assert data["kind"] == "palindromic"
    assert data["u_polynomial_string"] == "u² − 5.333333u + 6.666667"
    assert data["verification"]["verified"] is True

    not_recip = client.post("/api/reciprocal/solve", json={"coeffs": [1, 0, -3, 1]}).json()
    assert not_recip["is_reciprocal"] is False
    assert not_recip["roots"] == []
    assert not_recip["verification"] is None


def test_reciprocal_closure_endpoint_from_2x2_matrix(client):
    response = client.post("/api/reciprocal/closure", json={"matrix": [[2, 1], [1, 2]]})
    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "matrix"
    assert data["trace"] == pytest.approx(4.0)
    assert data["determinant"] == pytest.approx(3.0)
    assert data["p_polynomial"] == "λ² − 4λ + 3"
    assert data["characteristic_polynomial"]["coeffs"] == pytest.approx([1.0, -4.0, 3.0], abs=1e-9)
    assert data["closure"]["q"] == pytest.approx([3.0, -16.0, 26.0, -16.0, 3.0], abs=1e-9)
    assert data["closure"]["q_polynomial"] == "3x⁴ − 16x³ + 26x² − 16x + 3"
    assert data["closure"]["recognition"]["is_reciprocal"] is True
    assert data["solution"]["is_reciprocal"] is True
    assert data["solution"]["verification"]["verified"] is True
    assert data["root_set_check"]["passed"] is True
    assert data["verification"]["verified"] is True
    # roots_of_p lists the two eigenvalues of T: 1 and 3
    eigenvalues = sorted((complex(r["re"], r["im"]) for r in data["roots_of_p"]), key=lambda z: (z.real, z.imag))
    assert [z.real for z in eigenvalues] == pytest.approx([1.0, 3.0], abs=1e-9)
    # The four roots of q (with multiplicity) are the two eigenvalues and their reciprocals: 3, 1/3, 1, 1
    roots = sorted((complex(r["re"], r["im"]) for r in data["solution"]["roots"]), key=lambda z: z.real)
    assert [z.real for z in roots] == pytest.approx([1.0 / 3.0, 1.0, 1.0, 3.0], abs=1e-6)
    assert all(abs(z.imag) < 1e-9 for z in roots)


def test_reciprocal_closure_for_spiral_and_rotation_matrices(client):
    # T = [[1, −1], [1, 1]]: p(λ) = λ² − 2λ + 2 → q(x) = 2x⁴ − 6x³ + 9x² − 6x + 2 = (x² − 2x + 2)(2x² − 2x + 1)
    spiral = client.post("/api/reciprocal/closure", json={"matrix": [[1, -1], [1, 1]]})
    assert spiral.status_code == 200
    data = spiral.json()
    assert data["p_polynomial"] == "λ² − 2λ + 2"
    assert data["closure"]["q"] == pytest.approx([2.0, -6.0, 9.0, -6.0, 2.0], abs=1e-9)
    assert data["closure"]["q_polynomial"] == "2x⁴ − 6x³ + 9x² − 6x + 2"
    labels = {row["label"]: row["multiplicity"] for row in data["solution"]["root_rows"]}
    assert labels == {"1 + i": 1, "1 − i": 1, "0.5 + 0.5i": 1, "0.5 − 0.5i": 1}
    for root in data["solution"]["roots"]:
        assert abs(np.polyval([2.0, -6.0, 9.0, -6.0, 2.0], complex(root["re"], root["im"]))) < 1e-7
    assert data["verification"]["verified"] is True

    # 90° rotation [[0, −1], [1, 0]]: p(λ) = λ² + 1 → q(x) = (x² + 1)² = x⁴ + 2x² + 1
    rotation = client.post("/api/reciprocal/closure", json={"matrix": [[0, -1], [1, 0]]})
    assert rotation.status_code == 200
    data = rotation.json()
    assert data["p_polynomial"] == "λ² + 1"
    assert data["closure"]["q"] == pytest.approx([1.0, 0.0, 2.0, 0.0, 1.0], abs=1e-9)
    assert data["closure"]["q_polynomial"] == "x⁴ + 2x² + 1"
    labels = {row["label"]: row["multiplicity"] for row in data["solution"]["root_rows"]}
    assert labels == {"i": 2, "−i": 2}
    assert data["verification"]["verified"] is True


def test_reciprocal_closure_for_shear_matrix_gives_x_minus_1_to_the_fourth(client):
    # T = [[1, 1], [0, 1]]: p(λ) = (λ − 1)² = λ² − 2λ + 1 → q(x) = (x − 1)⁴ = x⁴ − 4x³ + 6x² − 4x + 1
    response = client.post("/api/reciprocal/closure", json={"matrix": [[1, 1], [0, 1]]})
    assert response.status_code == 200
    data = response.json()
    assert data["p_polynomial"] == "λ² − 2λ + 1"
    assert data["closure"]["q"] == pytest.approx([1.0, -4.0, 6.0, -4.0, 1.0], abs=1e-9)
    labels = {row["label"]: row["multiplicity"] for row in data["solution"]["root_rows"]}
    assert labels == {"1": 4}
    assert data["verification"]["verified"] is True


def test_reciprocal_closure_endpoint_errors(client):
    singular = client.post("/api/reciprocal/closure", json={"matrix": [[1, 0], [0, 0]]})
    assert singular.status_code == 422
    assert singular.json()["detail"]["code"] == "RECIPROCAL_UNDEFINED"

    wrong_size = client.post("/api/reciprocal/closure", json={"matrix": [[1, 2, 3], [4, 5, 6], [7, 8, 10]]})
    assert wrong_size.status_code == 422
    assert wrong_size.json()["detail"]["code"] == "MATRIX_NOT_2X2"

    empty = client.post("/api/reciprocal/closure", json={})
    assert empty.status_code == 422
    assert empty.json()["detail"]["code"] == "MISSING_FIELD"
