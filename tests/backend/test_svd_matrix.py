"""Modules 2, 3, 4 & 10 — RREF, determinants, inverses, subspaces and the SVD.

Covers the required cases: singular detection (det = 0, no inverse), SVD
reconstruction A = UΣVᵀ with orthogonality, rank / nullity, pseudo-inverse and
the manual Jacobi cross-check.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from app.mathematics.exceptions import MathError
from app.mathematics.matrices import adjugate, determinant_by_cofactors, matrix_properties, rref_steps
from app.mathematics.svd import analyze_svd
from app.services.lab import matrix_lab


# --------------------------------------------------------------------------------------
# Matrix laboratory: determinant, inverse, RREF, subspaces
# --------------------------------------------------------------------------------------
def test_2x2_determinant_and_inverse_by_two_independent_methods():
    A = [[4.0, 7.0], [2.0, 6.0]]
    lab = matrix_lab(A)
    assert lab["shape"] == {"rows": 2, "cols": 2}
    assert lab["determinant"] == pytest.approx(10.0, abs=1e-12)
    assert lab["numpy_determinant"] == pytest.approx(10.0, abs=1e-12)
    assert lab["cofactor_determinant"]["value"] == pytest.approx(10.0, abs=1e-12)
    expected_inverse = [[0.6, -0.7], [-0.2, 0.4]]
    assert np.array(lab["inverse_by_adjoint"]["inverse"]) == pytest.approx(np.array(expected_inverse), abs=1e-10)
    assert np.array(lab["inverse_by_row_reduction"]["matrix"]) == pytest.approx(np.array(expected_inverse), abs=1e-10)
    assert lab["inverse_by_row_reduction"]["verified"] is True
    # Independent NumPy check
    assert np.array(expected_inverse) == pytest.approx(np.linalg.inv(np.array(A)), abs=1e-12)
    assert np.array(expected_inverse) @ np.array(A) == pytest.approx(np.eye(2), abs=1e-12)
    assert lab["rref"]["matrix"] == pytest.approx(np.eye(2), abs=1e-12)
    assert lab["rref"]["pivot_columns"] == [0, 1]
    assert lab["properties"]["rank"] == 2 and lab["properties"]["nullity"] == 0
    assert lab["properties"]["invertible"] is True and lab["properties"]["singular"] is False
    assert lab["null_space"]["basis"] == []
    assert lab["column_space"]["dimension"] == 2 and lab["row_space"]["dimension"] == 2
    assert lab["left_null_space"]["dimension"] == 0
    assert lab["verification"]["verified"] is True
    assert lab["verification"]["status"] == "verified"
    assert all(check["passed"] for check in lab["verification"]["checks"])
    names = [check["name"] for check in lab["verification"]["checks"]]
    assert "det(A): cofactor expansion vs row reduction" in names
    assert "A·A⁻¹ = I" in names
    assert "Rank–nullity theorem: rank + nullity = n" in names


def test_3x3_determinant_expansion_and_inverse_against_numpy():
    A = [[2.0, 1.0, -1.0], [-3.0, -1.0, 2.0], [-2.0, 1.0, 2.0]]
    lab = matrix_lab(A)
    # det(A) = −1, recomputed independently with the explicit 3×3 cofactor formula:
    # 2·((−1)(2) − (2)(1)) − 1·((−3)(2) − (2)(−2)) + (−1)·((−3)(1) − (−1)(−2)) = −8 + 2 + 5 = −1
    a, b, c = A[0]
    d, e, f = A[1]
    g, h, i = A[2]
    explicit_det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    assert explicit_det == pytest.approx(-1.0, abs=1e-12)
    assert lab["determinant"] == pytest.approx(explicit_det, abs=1e-10)
    assert lab["numpy_determinant"] == pytest.approx(np.linalg.det(np.array(A)), abs=1e-10)
    assert lab["cofactor_determinant"]["value"] == pytest.approx(explicit_det, abs=1e-10)
    assert lab["cofactor_determinant"]["matches_numpy"] is True

    inverse = np.array(lab["inverse_by_adjoint"]["inverse"])
    assert inverse == pytest.approx(np.linalg.inv(np.array(A)), abs=1e-9)
    # adj(A) = det(A) · A⁻¹ → inverse = adj / det
    adj = np.array(lab["inverse_by_adjoint"]["adjugate"])
    assert adj / lab["determinant"] == pytest.approx(inverse, abs=1e-9)
    assert adj @ np.array(A) == pytest.approx(lab["determinant"] * np.eye(3), abs=1e-9)
    assert inverse @ np.array(A) == pytest.approx(np.eye(3), abs=1e-9)
    assert lab["rref"]["rank"] == 3
    assert lab["verification"]["verified"] is True

    # Cofactor determinant on a 2×2 matrix directly
    cof2 = determinant_by_cofactors([[3, 8], [4, 6]])
    assert cof2["value"] == pytest.approx(3 * 6 - 8 * 4, abs=1e-12)  # −14
    assert cof2["numpy_value"] == pytest.approx(-14.0, abs=1e-12)
    assert cof2["matches_numpy"] is True
    with pytest.raises(MathError) as too_big:
        determinant_by_cofactors(np.eye(7).tolist())
    assert too_big.value.code == "MATRIX_TOO_LARGE"


def test_singular_matrix_detection_and_no_fabricated_inverse():
    # Row 2 = 2 × row 1
    A = [[1.0, 2.0], [2.0, 4.0]]
    lab = matrix_lab(A)
    assert lab["determinant"] == pytest.approx(0.0, abs=1e-12)
    assert lab["cofactor_determinant"]["value"] == pytest.approx(0.0, abs=1e-12)
    assert lab["properties"]["singular"] is True
    assert lab["properties"]["invertible"] is False
    assert lab["rref"]["rank"] == 1
    assert lab["rref"]["pivot_columns"] == [0]
    assert lab["rref"]["free_columns"] == [1]
    assert lab["null_space"]["dimension"] == 1
    assert np.array(lab["null_space"]["basis"]) == pytest.approx(np.array([[-2.0, 1.0]]), abs=1e-12)
    assert np.allclose(np.array(A) @ np.array(lab["null_space"]["basis"][0]), 0.0)
    # No inverse is produced by either method; the adjoint still exists.
    assert lab["inverse_by_adjoint"]["singular"] is True
    assert lab["inverse_by_adjoint"]["inverse"] is None
    assert lab["inverse_by_row_reduction"]["matrix"] is None
    assert lab["inverse_by_row_reduction"]["verified"] is False
    assert lab["inverse_by_row_reduction"]["code"] == "SINGULAR_MATRIX"
    adj_result = adjugate(A)
    assert np.array(adj_result["adjugate"]) == pytest.approx(np.array([[4.0, -2.0], [-2.0, 1.0]]), abs=1e-12)
    assert adj_result["verified"] is False
    # Overall verification passes: "A is singular" is the verified truth.
    assert lab["verification"]["verified"] is True
    singular_check = next(check for check in lab["verification"]["checks"] if check["name"].startswith("A is singular"))
    assert singular_check["passed"] is True
    with pytest.raises(MathError) as info:
        # matrix_properties never raises for singular, but inverse() should report singular.
        from app.mathematics.matrices import inverse

        inverse(A)
    assert info.value.code == "SINGULAR_MATRIX"


def test_rank_deficient_3x3_rref_and_four_subspaces():
    A = [[1.0, 2.0, 3.0], [2.0, 4.0, 6.0], [1.0, 1.0, 1.0]]
    lab = matrix_lab(A)
    rref = np.array(lab["rref"]["matrix"])
    # RREF: [[1, 0, −1], [0, 1, 2], [0, 0, 0]]
    assert rref == pytest.approx(np.array([[1.0, 0.0, -1.0], [0.0, 1.0, 2.0], [0.0, 0.0, 0.0]]), abs=1e-12)
    assert lab["rref"]["pivot_columns"] == [0, 1]
    assert lab["rref"]["free_columns"] == [2]
    assert lab["properties"]["rank"] == 2
    assert lab["properties"]["nullity"] == 1
    assert lab["properties"]["rank_deficiency"] == 1
    assert lab["determinant"] == pytest.approx(0.0, abs=1e-9)
    assert np.array(lab["null_space"]["basis"]) == pytest.approx(np.array([[1.0, -2.0, 1.0]]), abs=1e-12)
    assert np.allclose(np.array(A) @ np.array([1.0, -2.0, 1.0]), 0.0)
    # Four subspaces and rank–nullity identities
    assert lab["row_space"]["dimension"] == 2
    assert lab["column_space"]["dimension"] == 2
    assert lab["left_null_space"]["dimension"] == 1
    assert lab["spaces"]["rank_plus_nullity"] == 3
    assert lab["spaces"]["rank_nullity_holds"] is True
    # Left null vector w satisfies Aᵀw = 0: rows 1 and 2 of A are equal → w = (1, −1, 0)/√2
    w = np.array(lab["left_null_space"]["basis"][0])
    assert np.allclose(np.array(A).T @ w, 0.0)
    # Column space basis vectors lie in the column space of A: each is a combination of A's columns
    # (equivalently orthogonal to the left null space).
    for vector in lab["column_space"]["basis"]:
        assert np.dot(vector, w) == pytest.approx(0.0, abs=1e-9)
    for vector in lab["row_space"]["basis"]:
        assert np.array(A) @ np.array(vector) != pytest.approx(np.zeros(3), abs=1e-6)
    assert lab["verification"]["verified"] is True
    # RREF steps carry snapshots and end in the "done" state
    steps = lab["rref"]["steps"]
    assert steps[0]["type"] == "start"
    assert steps[-1]["type"] == "done"
    assert np.array(steps[-1]["matrix"]) == pytest.approx(rref, abs=1e-12)
    assert any(step["type"] == "eliminate" for step in steps)


def test_rref_trace_records_subspaces_for_rectangular_matrix():
    A = [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]]
    lab = matrix_lab(A)
    assert lab["shape"] == {"rows": 2, "cols": 3}
    assert lab["determinant"] is None
    assert lab["cofactor_determinant"] is None
    assert lab["inverse_by_adjoint"] is None
    assert lab["inverse_by_row_reduction"] is None
    assert lab["rref"]["rank"] == 2
    assert lab["properties"]["nullity"] == 1
    assert np.array(lab["null_space"]["basis"]) == pytest.approx(np.array([[1.0, -2.0, 1.0]]), abs=1e-12)
    assert lab["left_null_space"]["dimension"] == 0
    assert lab["verification"]["verified"] is True
    names = [check["name"] for check in lab["verification"]["checks"]]
    assert not any(name.startswith("det(A)") for name in names)
    assert "Rank–nullity theorem: rank + nullity = n" in names


def test_matrix_lab_verification_fails_when_given_a_corrupted_tolerance(monkeypatch):
    """Verification is a real check: corrupting a result must flip verified to False."""
    import app.services.lab as lab_module

    real_props = lab_module.matrix_properties

    def fake_props(M, tol=1e-9):
        props = real_props(M, tol=tol)
        props["rank"] = props["rank"] + 1
        return props

    monkeypatch.setattr(lab_module, "matrix_properties", fake_props)
    result = lab_module.matrix_lab([[1.0, 2.0], [3.0, 4.0]])
    assert result["verification"]["verified"] is False
    failed = [check["name"] for check in result["verification"]["checks"] if not check["passed"]]
    assert any("rank(A)" in name for name in failed)


# --------------------------------------------------------------------------------------
# SVD — Module 10
# --------------------------------------------------------------------------------------
def test_svd_tall_matrix_reconstruction_orthogonality_and_values():
    A = np.array([[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]])
    result = analyze_svd(A)

    U = np.array(result["U"], dtype=float)
    Vt = np.array(result["Vt"], dtype=float)
    Sigma = np.array(result["Sigma"], dtype=float)
    s = np.array(result["singular_values"], dtype=float)

    assert result["shape"] == {"rows": 3, "cols": 2, "min_dimension": 2}
    assert U.shape == (3, 3)
    assert Vt.shape == (2, 2)
    assert Sigma.shape == (3, 2)
    assert s.shape == (2,)
    # Independent NumPy singular values
    numpy_s = np.linalg.svd(A, compute_uv=False)
    assert s == pytest.approx(numpy_s, abs=1e-10)
    assert s == pytest.approx([math.sqrt(90.73549491273418), math.sqrt(0.26450508726582)], abs=1e-8)
    # A = U Σ Vᵀ
    reconstructed = U @ Sigma @ Vt
    assert reconstructed == pytest.approx(A, abs=1e-10)
    assert result["reconstruction"]["frobenius_error"] < 1e-10
    assert result["reconstruction"]["max_abs_error"] < 1e-10
    assert np.array(result["reconstruction"]["reconstructed"]) == pytest.approx(A, abs=1e-10)
    # Orthogonality
    assert U.T @ U == pytest.approx(np.eye(3), abs=1e-10)
    assert Vt @ Vt.T == pytest.approx(np.eye(2), abs=1e-10)
    assert result["orthogonality"]["u_error_fro"] < 1e-10
    assert result["orthogonality"]["v_error_fro"] < 1e-10
    # Rank and nullities
    assert result["rank"] == 2
    assert result["nullity"] == 0  # n − rank = 2 − 2
    assert result["left_nullity"] == 1  # m − rank = 3 − 2
    assert len(result["range_basis"]) == 2
    assert result["null_space_basis"] == []
    assert len(result["left_null_space_basis"]) == 1
    # Condition number σmax / σmin
    assert result["condition_number"] == pytest.approx(numpy_s[0] / numpy_s[1], rel=1e-9)
    assert result["condition_infinite"] is False
    # σ² are the eigenvalues of AᵀA
    assert s**2 == pytest.approx(np.linalg.eigvalsh(A.T @ A)[::-1], abs=1e-8)
    assert result["eigen_connection"]["passed"] is True
    assert result["eigen_connection"]["gram_eigenvalues"] == pytest.approx(list(np.linalg.eigvalsh(A.T @ A)[::-1]), abs=1e-8)


def test_svd_pseudo_inverse_moore_penrose_and_least_squares():
    A = np.array([[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]])
    result = analyze_svd(A)
    pinv = np.array(result["pseudo_inverse"]["matrix"], dtype=float)
    assert pinv.shape == (2, 3)
    assert pinv == pytest.approx(np.linalg.pinv(A), abs=1e-9)
    # Moore–Penrose identities
    assert A @ pinv @ A == pytest.approx(A, abs=1e-9)
    assert pinv @ A @ pinv == pytest.approx(pinv, abs=1e-9)
    assert (A @ pinv).T == pytest.approx(A @ pinv, abs=1e-9)
    assert (pinv @ A).T == pytest.approx(pinv @ A, abs=1e-9)
    assert pinv @ A == pytest.approx(np.eye(2), abs=1e-9)  # full column rank → left inverse
    assert result["pseudo_inverse"]["verified"] is True
    # Least-squares solution x = A⁺b agrees with numpy.linalg.lstsq
    b = np.array([1.0, 2.0, 2.0])
    assert pinv @ b == pytest.approx(np.linalg.lstsq(A, b, rcond=None)[0], abs=1e-9)


def test_svd_low_rank_approximation_eckart_young():
    A = np.array([[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]])
    result = analyze_svd(A)
    s = result["singular_values"]
    frobenius = math.sqrt(float(np.sum(A**2)))  # √91
    assert result["frobenius_norm"] == pytest.approx(frobenius, abs=1e-9)
    assert result["nuclear_norm"] == pytest.approx(s[0] + s[1], abs=1e-9)
    ranks = [entry["k"] for entry in result["low_rank"]]
    assert ranks == [0, 1, 2]
    # k = 1 is the best rank-1 approximation; k = 2 is exact.
    best_rank1 = next(entry for entry in result["low_rank"] if entry["k"] == 1)
    # Eckart–Young: the best rank-1 approximation has error σ₂ (here the only discarded value)
    assert best_rank1["truncated_frobenius_error"] == pytest.approx(s[1], abs=1e-8)
    assert best_rank1["relative_error"] == pytest.approx(s[1] / frobenius, abs=1e-9)
    assert best_rank1["next_singular_value"] == pytest.approx(s[1], abs=1e-10)
    # The rank-0 approximation is the zero matrix (error = ‖A‖_F) and rank-2 is exact
    assert result["low_rank"][0]["relative_error"] == pytest.approx(1.0, abs=1e-12)
    assert result["low_rank"][2]["truncated_frobenius_error"] == pytest.approx(0.0, abs=1e-10)
    # Energy fractions sum to 1
    assert sum(entry["energy_fraction"] for entry in result["spectrum"]) == pytest.approx(1.0, abs=1e-12)
    assert result["spectrum"][0]["squared"] == pytest.approx(s[0] ** 2, abs=1e-8)


def test_svd_manual_jacobi_cross_check_agrees_with_lapack():
    A = [[4.0, 1.0, -2.0], [1.0, 3.0, 0.5], [-2.0, 0.5, 5.0], [0.0, 2.0, 1.0]]
    result = analyze_svd(A)
    manual = result["manual_jacobi"]
    assert manual["available"] is True
    assert manual["converged"] is True
    assert manual["agrees"] is True
    assert manual["rank"] == result["rank"]
    # Independently compare with NumPy
    numpy_s = np.linalg.svd(np.array(A), compute_uv=False)
    assert result["singular_values"] == pytest.approx(numpy_s, abs=1e-8)
    assert manual["singular_values"] == pytest.approx(numpy_s, abs=1e-5)
    assert manual["max_singular_value_difference"] < manual["bound"]
    assert manual["relative_reconstruction_error"] < 1e-6
    checks = {check["name"]: check["passed"] for check in result["verification"]["checks"]}
    assert checks["Manual Jacobi SVD agrees with LAPACK"] is True
    assert result["verified"] is True
    assert all(checks.values())


def test_svd_rank_deficient_matrix_reports_rank_nullity_and_infinite_condition():
    A = [[1.0, 2.0], [2.0, 4.0]]  # rank 1, σ = (5, 0)
    result = analyze_svd(A)
    assert result["singular_values"] == pytest.approx([5.0, 0.0], abs=1e-9)
    assert result["rank"] == 1
    assert result["nullity"] == 1
    assert result["left_nullity"] == 1
    assert result["condition_infinite"] is True
    assert result["condition_number"] is None
    assert result["sigma_max"] == pytest.approx(5.0, abs=1e-9)
    assert result["sigma_min"] == pytest.approx(0.0, abs=1e-9)
    # Null space spanned by a unit vector parallel to (−2, 1)
    null_vector = np.array(result["null_space_basis"][0], dtype=float)
    assert np.allclose(np.array(A) @ null_vector, 0.0, atol=1e-10)
    assert abs(abs(null_vector[0]) - 2.0 / math.sqrt(5.0)) < 1e-9
    # Pseudo-inverse A⁺ = (1/25)·Aᵀ for this symmetric rank-1 matrix: [[0.04, 0.08], [0.08, 0.16]]
    pinv = np.array(result["pseudo_inverse"]["matrix"], dtype=float)
    assert pinv == pytest.approx(np.array([[0.04, 0.08], [0.08, 0.16]]), abs=1e-9)
    assert pinv @ np.array(A) @ pinv == pytest.approx(pinv, abs=1e-9)
    assert result["verified"] is True
    assert result["manual_jacobi"]["agrees"] is True
    assert result["manual_jacobi"]["rank"] == 1
    # Low-rank k = 1 is already exact for a rank-1 matrix
    rank1 = next(entry for entry in result["low_rank"] if entry["k"] == 1)
    assert rank1["truncated_frobenius_error"] == pytest.approx(0.0, abs=1e-9)
    # No k = 2 entry is needed/offered for a rank-1 matrix
    assert max(entry["k"] for entry in result["low_rank"]) == 1


def test_svd_zero_matrix():
    result = analyze_svd([[0.0, 0.0], [0.0, 0.0]])
    assert result["singular_values"] == pytest.approx([0.0, 0.0], abs=1e-12)
    assert result["rank"] == 0 and result["nullity"] == 2 and result["left_nullity"] == 2
    assert result["condition_infinite"] is True
    assert result["verified"] is True
    reconstructed = np.array(result["U"]) @ np.array(result["Sigma"]) @ np.array(result["Vt"])
    assert reconstructed == pytest.approx(np.zeros((2, 2)), abs=1e-12)
    assert result["pseudo_inverse"]["matrix"] == pytest.approx(np.zeros((2, 2)), abs=1e-12)


def test_svd_wide_matrix_shapes_and_right_null_space():
    A = np.array([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])  # 2×3, rank 2
    result = analyze_svd(A)
    U, Vt, Sigma = (np.array(result[k], dtype=float) for k in ("U", "Vt", "Sigma"))
    assert U.shape == (2, 2)
    assert Vt.shape == (3, 3)
    assert Sigma.shape == (2, 3)
    assert result["shape"] == {"rows": 2, "cols": 3, "min_dimension": 2}
    assert result["rank"] == 2 and result["nullity"] == 1 and result["left_nullity"] == 0
    assert U @ Sigma @ Vt == pytest.approx(A, abs=1e-10)
    assert U.T @ U == pytest.approx(np.eye(2), abs=1e-10)
    assert Vt @ Vt.T == pytest.approx(np.eye(3), abs=1e-10)
    null_vector = np.array(result["null_space_basis"][0], dtype=float)
    assert np.allclose(A @ null_vector, 0.0, atol=1e-10)
    # Known right null vector of [[1,2,3],[4,5,6]] is parallel to (1, −2, 1) → unit (1,−2,1)/√6
    unit = np.array([1.0, -2.0, 1.0]) / math.sqrt(6.0)
    assert abs(np.dot(unit, null_vector)) == pytest.approx(1.0, abs=1e-9)
    pinv = np.array(result["pseudo_inverse"]["matrix"], dtype=float)
    assert pinv.shape == (3, 2)
    assert A @ pinv == pytest.approx(np.eye(2), abs=1e-9)  # full row rank → right inverse
    assert result["verified"] is True


def test_svd_endpoint_and_verify_endpoint(client):
    response = client.post("/api/svd", json={"matrix": [[1, 2], [3, 4], [5, 6]]})
    assert response.status_code == 200
    data = response.json()
    assert data["verified"] is True
    assert data["rank"] == 2
    assert data["singular_values"] == pytest.approx([9.5255180916, 0.5143005807], abs=1e-8)
    assert data["reconstruction"]["frobenius_error"] < 1e-9
    assert data["manual_jacobi"]["agrees"] is True
    assert data["status"] == "verified"

    verification = client.post("/api/verify", json={"kind": "svd", "matrix": [[1, 2], [3, 4], [5, 6]]})
    assert verification.status_code == 200
    report = verification.json()
    assert report["verified"] is True
    assert report["kind"] == "svd"
    assert len(report["checks"]) >= 6
    assert "verification failed" not in report["message"].lower()


def test_matrix_endpoint_returns_verified_structure(client):
    response = client.post("/api/matrix/analyze", json={"A": [[4, 7], [2, 6]]})
    assert response.status_code == 200
    data = response.json()
    assert data["determinant"] == pytest.approx(10.0, abs=1e-9)
    assert np.array(data["inverse_by_adjoint"]["inverse"]) == pytest.approx(np.array([[0.6, -0.7], [-0.2, 0.4]]), abs=1e-9)
    assert data["verification"]["verified"] is True


def test_matrix_endpoint_rejects_ragged_and_non_finite_input(client):
    ragged = client.post("/api/matrix/analyze", json={"A": [[1, 2], [3]]})
    assert ragged.status_code == 422
    assert ragged.json()["detail"]["code"] == "INVALID_A"
    empty = client.post("/api/matrix/analyze", json={"A": []})
    assert empty.status_code == 422
    assert empty.json()["detail"]["code"] == "INVALID_A"
    # A non-numeric entry is caught by Pydantic shape validation
    text_entry = client.post("/api/matrix/analyze", json={"A": [["one", 2], [3, 4]]})
    assert text_entry.status_code == 422
    assert text_entry.json()["detail"]["code"] == "VALIDATION_ERROR"
