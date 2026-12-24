"""Module 5 — systems of linear equations.

Covers the required cases: Gaussian elimination, Gauss–Jordan elimination and LU
decomposition, plus singular detection, under-determined and inconsistent
systems, Jacobi / Gauss–Seidel iteration and the five-solver comparison.

Every manual solver result is compared with an independent NumPy computation
and the residual.
"""

from __future__ import annotations

import numpy as np
import pytest

from app.mathematics.exceptions import MathError
from app.mathematics.gauss_jordan import gauss_jordan
from app.mathematics.gaussian import gaussian_elimination
from app.mathematics.iterative_methods import gauss_seidel, iteration_matrix, jacobi
from app.mathematics.lu_decomposition import lu_decompose, lu_solve

# Classic 3×3 system with the exact integer solution x = (2, 3, −1)
A3 = [[2.0, 1.0, -1.0], [-3.0, -1.0, 2.0], [-2.0, 1.0, 2.0]]
B3 = [8.0, -11.0, -3.0]
X3 = [2.0, 3.0, -1.0]


# --------------------------------------------------------------------------------------
# Gaussian elimination
# --------------------------------------------------------------------------------------
def test_gaussian_unique_solution_matches_numpy_and_residual():
    result = gaussian_elimination(A3, B3)

    assert result["status"] == "unique"
    assert result["unique"] is True
    assert result["consistent"] is True
    assert result["rank"] == 3
    assert result["pivot_columns"] == [0, 1, 2]
    assert result["free_variables"] == []
    assert result["null_space_basis"] == []
    assert result["solution"] == pytest.approx(X3, abs=1e-10)
    assert result["numpy_reference"] == pytest.approx(X3, abs=1e-10)

    # Independent NumPy solve and residual
    numpy_x = np.linalg.solve(np.array(A3), np.array(B3))
    assert result["solution"] == pytest.approx(numpy_x, abs=1e-10)
    residual = np.array(A3) @ np.array(result["solution"]) - np.array(B3)
    assert np.max(np.abs(residual)) < 1e-10
    assert result["residual"]["norm_inf"] < 1e-10
    assert result["residual"]["relative"] < 1e-12

    assert result["verification"]["verified"] is True
    assert result["verification"]["status"] == "verified"
    assert all(check["passed"] for check in result["verification"]["checks"])


def test_gaussian_uses_partial_pivoting_and_records_every_step():
    result = gaussian_elimination(A3, B3)
    steps = result["steps"]
    # First pivot search must choose row 2 (|-3| > |2|) and record the row swap.
    first = steps[0]
    assert first["type"] == "pivot"
    assert first["pivot_row"] == 1
    assert first["pivot_value"] == pytest.approx(-3.0)
    assert any(step["type"] == "swap" for step in steps[:3])
    # Back substitution is recorded separately from the elimination trace.
    assert len(result["back_substitution"]) == 3
    assert steps[-1]["type"] == "echelon"
    # Every step carries an augmented-matrix snapshot; the final one is upper triangular in A.
    for step in steps:
        assert "augmented" in step
    upper = np.array(result["upper_triangular"], dtype=float)
    assert np.allclose(np.triu(upper), upper)
    assert np.linalg.det(upper) == pytest.approx(np.linalg.det(np.array(A3)), abs=1e-9)
    # The transformed right-hand side equals U·x
    assert np.array(result["transformed_rhs"]) == pytest.approx(upper @ np.array(result["solution"]), abs=1e-9)


def test_gaussian_detects_singular_consistent_system_as_underdetermined():
    # Second equation is twice the first → rank 1, infinite solutions along (−2, 1)
    result = gaussian_elimination([[1.0, 2.0], [2.0, 4.0]], [3.0, 6.0])
    assert result["status"] == "underdetermined"
    assert result["consistent"] is True
    assert result["unique"] is False
    assert result["rank"] == 1
    assert result["free_variables"] == [1]
    assert np.array(result["null_space_basis"]) == pytest.approx(np.array([[-2.0, 1.0]]), abs=1e-12)

    # The particular solution sets free variables to zero: x1 = 3, x2 = 0
    x = np.array(result["solution"])
    assert x == pytest.approx([3.0, 0.0], abs=1e-12)
    null = np.array(result["null_space_basis"][0])
    # Any x + t·null is a solution: A(x + 5·null) = b, and the residual stays zero.
    assert np.array([[1.0, 2.0], [2.0, 4.0]]) @ (x + 5.0 * null) == pytest.approx([3.0, 6.0], abs=1e-9)
    assert np.allclose(np.array([[1.0, 2.0], [2.0, 4.0]]) @ null, 0.0)
    # NumPy least-squares gives the minimum-norm member of the same solution family.
    lstsq = np.linalg.lstsq(np.array([[1.0, 2.0], [2.0, 4.0]]), np.array([3.0, 6.0]), rcond=None)[0]
    assert np.allclose(np.array([[1.0, 2.0], [2.0, 4.0]]) @ lstsq, [3.0, 6.0])
    assert result["verification"]["verified"] is True
    assert "under-determined" in result["message"].lower()


def test_gaussian_detects_inconsistent_system():
    result = gaussian_elimination([[1.0, 2.0], [2.0, 4.0]], [1.0, 3.0])
    assert result["status"] == "inconsistent"
    assert result["consistent"] is False
    assert result["unique"] is False
    assert result["solution"] is None
    assert result["rank"] == 1
    assert result["verification"] is None
    assert "inconsistent" in result["message"].lower()


def test_gaussian_rectangular_tall_full_column_rank_and_underdetermined_wide():
    # Overdetermined but consistent: 3 equations, 2 unknowns, rank 2
    tall = gaussian_elimination([[1.0, 1.0], [1.0, 2.0], [1.0, 3.0]], [3.0, 4.0, 5.0])
    assert tall["status"] == "unique"
    assert tall["solution"] == pytest.approx([2.0, 1.0], abs=1e-12)

    # Wide system: 2 equations, 3 unknowns, rank 2 → one free variable
    wide = gaussian_elimination([[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]], [1.0, 2.0])
    assert wide["status"] == "underdetermined"
    assert wide["rank"] == 1
    assert wide["free_variables"] == [1, 2]
    assert len(wide["null_space_basis"]) == 2
    for vector in wide["null_space_basis"]:
        assert np.allclose(np.array([[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]]) @ np.array(vector), 0.0)
    assert wide["verification"]["verified"] is True


def test_gaussian_rejects_dimension_mismatch():
    with pytest.raises(MathError) as info:
        gaussian_elimination([[1.0, 2.0], [3.0, 4.0]], [1.0, 2.0, 3.0])
    assert info.value.code == "DIMENSION_MISMATCH"


# --------------------------------------------------------------------------------------
# Gauss–Jordan elimination
# --------------------------------------------------------------------------------------
def test_gauss_jordan_reduces_to_identity_and_finds_the_same_solution():
    result = gauss_jordan(A3, B3)
    assert result["status"] == "unique"
    assert result["unique"] is True
    assert result["rank"] == 3
    assert result["rref"] == pytest.approx(np.eye(3), abs=1e-12)
    assert result["solution"] == pytest.approx(X3, abs=1e-10)
    assert np.max(np.abs(np.array(result["rref"]) @ np.array(result["solution"]) - np.array(result["reduced_rhs"]))) < 1e-12
    assert result["verification"]["verified"] is True

    types = {step["type"] for step in result["steps"]}
    assert {"pivot", "normalize", "eliminate"}.issubset(types)
    assert any(step["type"] == "swap" for step in result["steps"])  # partial pivoting is used

    # Identical to Gaussian elimination and NumPy
    gauss = gaussian_elimination(A3, B3)
    assert result["solution"] == pytest.approx(gauss["solution"], abs=1e-10)
    assert result["solution"] == pytest.approx(np.linalg.solve(np.array(A3), np.array(B3)), abs=1e-10)


def test_gauss_jordan_rref_of_underdetermined_and_inconsistent_systems():
    under = gauss_jordan([[1.0, 2.0, 3.0], [2.0, 4.0, 6.0]], [1.0, 2.0])
    assert under["status"] == "underdetermined"
    assert under["consistent"] is True
    assert under["rank"] == 1
    assert np.array(under["rref"]) == pytest.approx(np.array([[1.0, 2.0, 3.0], [0.0, 0.0, 0.0]]), abs=1e-12)
    assert under["free_variables"] == [1, 2]
    assert under["solution"] == pytest.approx([1.0, 0.0, 0.0], abs=1e-12)
    assert under["verification"]["verified"] is True

    bad = gauss_jordan([[1.0, 2.0], [2.0, 4.0]], [1.0, 3.0])
    assert bad["status"] == "inconsistent"
    assert bad["consistent"] is False
    assert bad["solution"] is None
    # Reduced coefficient matrix has a zero row, and the transformed right-hand side on that row is non-zero:
    # [0 0 | c] with c ≠ 0 proves 0 = c, i.e. the system is inconsistent.
    assert np.array(bad["rref"]) == pytest.approx(np.array([[1.0, 2.0], [0.0, 0.0]]), abs=1e-12)
    assert abs(bad["reduced_rhs"][1]) > 1e-9
    assert bad["inconsistent_rows"] == [2]
    assert bad["pivot_columns"] == [0]
    assert bad["rank"] == 1
    assert bad["free_variables"] == [1]
    assert bad["verification"] is None


# --------------------------------------------------------------------------------------
# LU decomposition
# --------------------------------------------------------------------------------------
def test_lu_decomposition_with_row_swap_solves_system():
    # [[4, 3], [6, 3]] x = [10, 12] → x = (1, 2); partial pivoting must swap the rows.
    A, b = [[4.0, 3.0], [6.0, 3.0]], [10.0, 12.0]
    result = lu_solve(A, b)
    P = np.array(result["P"], dtype=float)
    L = np.array(result["L"], dtype=float)
    U = np.array(result["U"], dtype=float)

    assert result["status"] == "unique"
    assert result["swaps"] == 1
    assert P == pytest.approx(np.array([[0.0, 1.0], [1.0, 0.0]]))
    assert L == pytest.approx(np.array([[1.0, 0.0], [4.0 / 6.0, 1.0]]), abs=1e-9)
    assert U == pytest.approx(np.array([[6.0, 3.0], [0.0, 1.0]]), abs=1e-9)
    # PA = LU exactly
    assert L @ U == pytest.approx(P @ np.array(A), abs=1e-8)
    assert np.array(result["PA"]) == pytest.approx(P @ np.array(A), abs=1e-8)
    assert np.array(result["LU"]) == pytest.approx(L @ U, abs=1e-8)
    # L is unit lower triangular, U is upper triangular
    assert np.allclose(np.tril(L), L) and np.allclose(np.diag(L), 1.0)
    assert np.allclose(np.triu(U), U)
    # Permuted right-hand side and the two substitution stages
    assert result["pb"] == pytest.approx([12.0, 10.0])
    assert result["y"] == pytest.approx([12.0, 2.0], abs=1e-9)
    assert result["solution"] == pytest.approx([1.0, 2.0], abs=1e-9)
    # det(A) = (−1)^swaps · det(L)·det(U) = −6, which equals numpy.linalg.det([[4,3],[6,3]]) = 12 − 18 = −6
    assert result["determinant"] == pytest.approx(-6.0, abs=1e-9)
    assert result["determinant"] == pytest.approx(np.linalg.det(np.array(A)), abs=1e-9)
    assert result["verified"] is True
    assert result["verification"]["verified"] is True
    assert result["solution"] == pytest.approx(np.linalg.solve(np.array(A), np.array(b)), abs=1e-10)


def test_lu_3x3_matches_hand_solution_and_residual():
    # Chosen x = (1, 2, 3) → b = A·x = (7, −8, 18)
    A = [[2.0, 1.0, 1.0], [4.0, -6.0, 0.0], [-2.0, 7.0, 2.0]]
    b = [7.0, -8.0, 18.0]
    result = lu_solve(A, b)
    assert result["solution"] == pytest.approx([1.0, 2.0, 3.0], abs=1e-9)
    assert result["verified"] is True
    P, L, U = (np.array(result[k], dtype=float) for k in ("P", "L", "U"))
    assert L @ U == pytest.approx(P @ np.array(A), abs=1e-10)
    residual = np.array(A) @ np.array(result["solution"]) - np.array(b)
    assert np.max(np.abs(residual)) < 1e-10
    assert np.linalg.det(np.array(A)) == pytest.approx(result["determinant"], abs=1e-8)
    # Forward and back substitution steps are included for the UI trace
    assert len(result["forward_steps"]) >= 1
    assert len(result["back_steps"]) >= 1
    assert len(result["decomposition_steps"]) >= 1


def test_lu_rejects_singular_matrix_and_non_square_matrix():
    # [[1, 2], [2, 4]] is singular: no LU factorisation with non-zero pivots exists.
    with pytest.raises(MathError) as info:
        lu_solve([[1.0, 2.0], [2.0, 4.0]], [1.0, 2.0])
    assert info.value.code == "SINGULAR_MATRIX"
    # Singular is decided by the numerical pivot tolerance, not by exact zero only
    with pytest.raises(MathError) as info2:
        lu_decompose([[1.0, 2.0], [2.0, 4.0 + 1e-14]])
    assert info2.value.code == "SINGULAR_MATRIX"
    with pytest.raises(MathError) as info3:
        lu_solve([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]], [1.0, 2.0])
    assert info3.value.code == "NON_SQUARE_A"


def test_singular_detection_is_consistent_across_direct_solvers():
    singular_A = [[1.0, 2.0, 3.0], [2.0, 4.0, 6.0], [1.0, 1.0, 1.0]]
    b = [1.0, 2.0, 3.0]
    # LU refuses with SINGULAR_MATRIX; Gaussian reports rank 2 < 3 as underdetermined; Gauss–Jordan agrees.
    with pytest.raises(MathError) as info:
        lu_solve(singular_A, b)
    assert info.value.code == "SINGULAR_MATRIX"
    g = gaussian_elimination(singular_A, b)
    gj = gauss_jordan(singular_A, b)
    assert g["rank"] == gj["rank"] == 2
    assert g["status"] == gj["status"] == "underdetermined"
    assert g["solution"] == pytest.approx(gj["solution"], abs=1e-10)
    # The residual of the returned particular solution is zero
    assert np.max(np.abs(np.array(singular_A) @ np.array(g["solution"]) - np.array(b))) < 1e-10


# --------------------------------------------------------------------------------------
# Iterative methods
# --------------------------------------------------------------------------------------
A_DD = [
    [10.0, -1.0, 2.0, 0.0],
    [-1.0, 11.0, -1.0, 3.0],
    [2.0, -1.0, 10.0, -1.0],
    [0.0, 3.0, -1.0, 8.0],
]
B_DD = [6.0, 25.0, -11.0, 15.0]


def test_jacobi_converges_on_diagonally_dominant_system():
    result = jacobi(A_DD, B_DD, tol=1e-10, max_iter=500)
    expected = np.linalg.solve(np.array(A_DD), np.array(B_DD))
    assert result["status"] == "converged"
    assert result["converged"] is True
    assert result["diverged"] is False
    assert result["solution"] == pytest.approx(expected, abs=1e-8)
    assert result["residual_inf"] <= result["tolerance_used"]
    assert result["tolerance_used"] == pytest.approx(1e-10 * 25.0)
    assert result["verification"]["verified"] is True
    assert result["verified"] is True
    assert result["criteria"]["strictly_diagonally_dominant"] is True
    assert result["criteria"]["spectral_radius_lt_one"] is True
    assert result["spectral_radius"] < 1.0
    # Spectral radius of the Jacobi iteration matrix T_J = −D⁻¹(L + U)
    D = np.diag(np.diag(np.array(A_DD)))
    T = -np.linalg.inv(D) @ (np.array(A_DD) - D)
    assert result["spectral_radius"] == pytest.approx(max(abs(np.linalg.eigvals(T))), abs=1e-10)
    # History: iteration 0 is the initial guess, then one entry per iteration
    assert result["history"][0]["iteration"] == 0
    assert len(result["history"]) == result["iterations"] + 1
    residuals = [row["residual_inf"] for row in result["history"]]
    assert all(later <= earlier + 1e-12 for earlier, later in zip(residuals, residuals[1:]))
    assert result["tolerance_used"] == pytest.approx(1e-10 * max(1.0, float(np.max(np.abs(B_DD)))))


def test_gauss_seidel_converges_faster_than_jacobi():
    j = jacobi(A_DD, B_DD, tol=1e-10, max_iter=500)
    gs = gauss_seidel(A_DD, B_DD, tol=1e-10, max_iter=500)
    expected = np.linalg.solve(np.array(A_DD), np.array(B_DD))
    assert gs["status"] == "converged"
    assert gs["solution"] == pytest.approx(expected, abs=1e-8)
    assert gs["verified"] is True
    assert gs["iterations"] < j["iterations"]
    assert gs["spectral_radius"] < j["spectral_radius"] < 1.0
    assert gs["solution"] == pytest.approx(j["solution"], abs=1e-8)
    # Spectral radius of the Gauss–Seidel matrix T_GS = −(D + L)⁻¹ U
    M = np.array(A_DD)
    D = np.diag(np.diag(M))
    L = np.tril(M, -1)
    U = np.triu(M, 1)
    T_gs = -np.linalg.inv(D + L) @ U
    assert gs["spectral_radius"] == pytest.approx(max(abs(np.linalg.eigvals(T_gs))), abs=1e-10)
    assert np.allclose(iteration_matrix(A_DD, "gauss-seidel"), T_gs)


def test_iteration_diverges_when_spectral_radius_exceeds_one():
    A = [[1.0, 2.0], [3.0, 1.0]]
    b = [1.0, 2.0]
    result = jacobi(A, b, tol=1e-10, max_iter=40)
    assert result["status"] == "diverged"
    assert result["converged"] is False
    assert result["diverged"] is True
    assert result["solution"] is None
    assert result["verified"] is False
    assert result["verification"] is None
    assert result["spectral_radius"] > 1.0
    assert result["iterations"] <= 40
    # The divergent algorithm must never present a "solution" even though eventually its residual might dip.
    assert result["residual_inf"] is not None


def test_iteration_not_converged_within_max_iter_returns_no_solution():
    # Spectral radius slightly below 1 → converges eventually, but not in 3 iterations.
    A = [[2.0, 1.9], [1.9, 3.0]]
    b = [1.0, 1.0]
    rho = max(abs(np.linalg.eigvals(-np.linalg.inv(np.diag(np.diag(A))) @ (np.array(A) - np.diag(np.diag(A))))))
    assert rho < 1.0
    result = jacobi(A, b, tol=1e-12, max_iter=3)
    assert result["status"] == "not_converged"
    assert result["converged"] is False
    assert result["solution"] is None
    assert result["verified"] is False
    assert result["iterations"] == 3


def test_iterative_methods_require_square_matrix_with_nonzero_diagonal():
    with pytest.raises(MathError) as info:
        jacobi([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]], [1.0, 2.0])
    assert info.value.code == "NON_SQUARE_A"
    with pytest.raises(MathError) as info2:
        gauss_seidel([[0.0, 1.0], [1.0, 1.0]], [1.0, 1.0])
    assert info2.value.code == "ZERO_DIAGONAL"


# --------------------------------------------------------------------------------------
# API endpoints
# --------------------------------------------------------------------------------------
def test_direct_solver_endpoints_agree(client):
    payload = {"A": A3, "b": B3}
    solutions = {}
    for path in ("gaussian", "gauss-jordan", "lu"):
        response = client.post(f"/api/solve/{path}", json=payload)
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["status"] == "unique"
        assert data["solution"] == pytest.approx(X3, abs=1e-9)
        assert data["verification"]["verified"] is True
        solutions[path] = data["solution"]
    assert solutions["gaussian"] == pytest.approx(solutions["gauss-jordan"], abs=1e-10)
    assert solutions["lu"] == pytest.approx(solutions["gaussian"], abs=1e-10)


def test_lu_endpoint_returns_structured_singular_error(client):
    response = client.post("/api/solve/lu", json={"A": [[1, 2], [2, 4]], "b": [1, 2]})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "SINGULAR_MATRIX"
    assert "LU" in detail["message"]


def test_gaussian_endpoint_inconsistent_is_not_an_error_but_has_no_solution(client):
    response = client.post("/api/solve/gaussian", json={"A": [[1, 2], [2, 4]], "b": [1, 3]})
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "inconsistent"
    assert data["solution"] is None
    assert data["verification"] is None


def test_iterative_endpoint_runs_both_methods(client):
    payload = {"A": A_DD, "b": B_DD, "method": "both", "tol": 1e-10, "max_iter": 500}
    response = client.post("/api/solve/iterative", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert set(data["results"].keys()) == {"jacobi", "gauss_seidel"}
    assert data["verification"]["verified"] is True
    for method in ("jacobi", "gauss_seidel"):
        result = data["results"][method]
        assert result["status"] == "converged"
        assert result["verified"] is True
        assert result["solution"] == pytest.approx(np.linalg.solve(A_DD, B_DD), abs=1e-8)
    comparison = {row["method"]: row for row in data["comparison"]}
    assert comparison["gauss_seidel"]["iterations"] < comparison["jacobi"]["iterations"]
    assert data["effective_system"]["normal_equations"] is False


def test_iterative_endpoint_diverged_method_is_not_verified(client):
    response = client.post(
        "/api/solve/iterative",
        json={"A": [[1, 2], [3, 1]], "b": [1, 2], "method": "jacobi", "max_iter": 50},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["results"]["jacobi"]["status"] == "diverged"
    assert data["results"]["jacobi"]["solution"] is None
    assert data["verification"]["verified"] is False
    assert data["comparison"][0]["verified"] is False


def test_iterative_endpoint_normal_equations_for_rectangular_system(client):
    # 3 equations, 2 unknowns, inconsistent: least-squares solution of AᵀA x = Aᵀb
    A = [[1.0, 1.0], [1.0, 2.0], [1.0, 3.0]]
    b = [1.0, 2.0, 2.0]
    response = client.post(
        "/api/solve/iterative",
        json={"A": A, "b": b, "method": "gauss-seidel", "normal_equations": True, "tol": 1e-12},
    )
    assert response.status_code == 200
    data = response.json()
    result = data["results"]["gauss_seidel"]
    least_squares = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)[0]
    assert result["status"] == "converged"
    assert result["solution"] == pytest.approx(least_squares, abs=1e-7)
    assert data["effective_system"]["normal_equations"] is True
    assert data["effective_system"]["original_shape"] == {"rows": 3, "cols": 2}
    assert data["verification"]["verified"] is True


def test_compare_endpoint_runs_all_five_methods_and_checks_agreement(client):
    response = client.post("/api/solve/compare", json={"A": A_DD, "b": B_DD})
    assert response.status_code == 200
    data = response.json()
    assert [entry["method"] for entry in data["entries"]] == ["gaussian", "gauss-jordan", "lu", "jacobi", "gauss_seidel"]
    assert data["errors"] == {}
    assert data["verification"]["verified"] is True
    for entry in data["entries"]:
        assert entry["verified"] is True
        assert entry["solution"] == pytest.approx(np.linalg.solve(A_DD, B_DD), abs=1e-8)
        assert entry["agrees_with_gaussian"] is True
    by_method = {entry["method"]: entry for entry in data["entries"]}
    assert by_method["gaussian"]["kind"] == "direct"
    assert by_method["gauss_seidel"]["kind"] == "iterative"
    assert by_method["gauss_seidel"]["iterations"] < by_method["jacobi"]["iterations"]


def test_compare_endpoint_handles_singular_matrix_without_crashing(client):
    response = client.post("/api/solve/compare", json={"A": [[1, 2], [2, 4]], "b": [1, 3]})
    assert response.status_code == 200
    data = response.json()
    by_method = {entry["method"]: entry for entry in data["entries"]}
    # LU cannot factorise and must be reported as an error row; the system is inconsistent.
    assert by_method["lu"]["status"] == "error"
    assert by_method["lu"]["verified"] is False
    assert by_method["lu"]["error"]["code"] == "SINGULAR_MATRIX"
    assert by_method["gaussian"]["status"] == "inconsistent"
    assert by_method["gaussian"]["solution"] is None
    assert by_method["gaussian"]["verified"] is False
    assert data["verification"]["verified"] is False
    assert "not every method" in data["verification"]["note"].lower() or "Not every method" in data["verification"]["note"]


def test_compare_endpoint_handles_iterative_math_errors_without_500(client):
    # Zero diagonal in a singular system makes both iterative methods raise MathError;
    # every failure must become an error row, never an HTTP 500.
    response = client.post("/api/solve/compare", json={"A": [[0, 1], [1, 0]], "b": [1, 2]})
    assert response.status_code == 200
    data = response.json()
    by_method = {entry["method"]: entry for entry in data["entries"]}
    assert len(data["entries"]) == 5
    for method in ("jacobi", "gauss_seidel"):
        assert by_method[method]["status"] == "error"
        assert by_method[method]["verified"] is False
        assert by_method[method]["solution"] is None
        assert by_method[method]["error"]["code"] == "ZERO_DIAGONAL"
        assert by_method[method]["method_name"]
    assert by_method["lu"]["status"] == "unique"
    assert by_method["lu"]["solution"] == pytest.approx([2.0, 1.0], abs=1e-9)
    assert data["verification"]["verified"] is False
    assert set(data["errors"].keys()) == {"jacobi", "gauss_seidel"}


def test_solver_validation_errors_use_uniform_envelope(client):
    ragged = client.post("/api/solve/gaussian", json={"A": [[1, 2], [3]], "b": [1, 2]})
    assert ragged.status_code == 422
    assert ragged.json()["detail"]["code"] == "INVALID_A"

    bad_tol = client.post("/api/solve/gaussian", json={"A": [[1, 2], [3, 4]], "b": [1, 2], "tol": 0})
    assert bad_tol.status_code == 422
    assert bad_tol.json()["detail"]["code"] == "VALIDATION_ERROR"

    mismatch = client.post("/api/solve/gaussian", json={"A": [[1, 2], [3, 4]], "b": [1, 2, 3]})
    assert mismatch.status_code == 422
    assert mismatch.json()["detail"]["code"] == "DIMENSION_MISMATCH"
