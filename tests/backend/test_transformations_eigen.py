"""Modules 4 & 6 — linear transformations and eigenvalues / eigenvectors.

Covers the required cases: transformation of a force vector (with determinant,
rank, nullity, linearity verification, eigen-link) and eigen-analysis
(real symmetric, defective, complex rotation, Gram matrix for rectangular A
and the truss stiffness matrix K_ff).
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from app.mathematics.eigenvalues import eigen_analysis
from app.mathematics.exceptions import MathError
from app.mathematics.transformations import analyze_transformation, build_transformation
from conftest import structure_payload


# --------------------------------------------------------------------------------------
# Linear transformations
# --------------------------------------------------------------------------------------
def test_rotation_by_90_degrees_turns_a_force_vector():
    built = build_transformation("rotation", {"theta_deg": 90})
    T = np.array(built["matrix"])
    assert T == pytest.approx(np.array([[0.0, -1.0], [1.0, 0.0]]), abs=1e-12)

    result = analyze_transformation(T, (10.0, 0.0))
    assert result["transformed_vector"] == pytest.approx([0.0, 10.0], abs=1e-10)
    assert result["original"]["magnitude"] == pytest.approx(10.0)
    assert result["transformed"]["magnitude"] == pytest.approx(10.0, abs=1e-10)
    assert result["magnitude_ratio"] == pytest.approx(1.0, abs=1e-10)
    assert result["angle_change_deg"] == pytest.approx(90.0, abs=1e-9)

    props = result["properties"]
    assert props["determinant"] == pytest.approx(1.0, abs=1e-12)
    assert props["rank"] == 2 and props["nullity"] == 0
    assert props["invertible"] is True and props["singular"] is False
    assert props["orthogonal"] is True
    # Rotation matrix [[0,−1],[1,0]] has characteristic polynomial λ² + 1, so eigenvalues ±i
    eigenvalues = sorted((row["re"], row["im"]) for row in props["eigenvalues"])
    assert np.array(eigenvalues) == pytest.approx(np.array([(0.0, -1.0), (0.0, 1.0)]), abs=1e-9)
    assert props["characteristic_polynomial"] == pytest.approx([1.0, 0.0, 1.0], abs=1e-9)

    assert result["linearity"]["passed"] is True
    assert result["linearity"]["error"] < 1e-12
    assert result["verification"]["verified"] is True
    assert all(check["passed"] for check in result["verification"]["checks"])


def test_reflection_in_x_axis_flips_the_vertical_component_and_orientation():
    built = build_transformation("reflection_x", {})
    result = analyze_transformation(np.array(built["matrix"]), (1.0, -2.0))
    assert result["transformed_vector"] == pytest.approx([1.0, 2.0], abs=1e-12)
    props = result["properties"]
    assert props["determinant"] == pytest.approx(-1.0, abs=1e-12)
    assert props["rank"] == 2 and props["nullity"] == 0
    assert props["orthogonal"] is True
    assert props["symmetric"] is True
    assert props["orientation"].startswith("orientation-reversing")
    eigenvalues = sorted(row["re"] for row in props["eigenvalues"])
    assert eigenvalues == pytest.approx([-1.0, 1.0], abs=1e-10)
    # Magnitude preserved by a reflection, angle changes sign
    assert result["magnitude_ratio"] == pytest.approx(1.0, abs=1e-12)
    assert result["verification"]["verified"] is True


def test_reflection_in_line_at_45_degrees_swaps_components():
    built = build_transformation("reflection_line", {"theta_deg": 45})
    T = np.array(built["matrix"])
    assert T == pytest.approx(np.array([[0.0, 1.0], [1.0, 0.0]]), abs=1e-12)
    result = analyze_transformation(T, (1.0, 2.0))
    assert result["transformed_vector"] == pytest.approx([2.0, 1.0], abs=1e-12)
    assert result["properties"]["determinant"] == pytest.approx(-1.0, abs=1e-12)
    assert result["properties"]["trace"] == pytest.approx(0.0, abs=1e-12)
    assert result["verification"]["verified"] is True


def test_scaling_multiplies_area_and_components():
    built = build_transformation("scale", {"sx": 2, "sy": 3})
    result = analyze_transformation(np.array(built["matrix"]), (1.0, 1.0))
    assert result["transformed_vector"] == pytest.approx([2.0, 3.0], abs=1e-12)
    assert result["properties"]["determinant"] == pytest.approx(6.0, abs=1e-12)
    assert result["properties"]["rank"] == 2
    assert result["properties"]["invertible"] is True
    assert result["properties"]["orthogonal"] is False
    eigenvalues = sorted(row["re"] for row in result["properties"]["eigenvalues"])
    assert eigenvalues == pytest.approx([2.0, 3.0], abs=1e-10)
    assert result["verification"]["verified"] is True


def test_shear_preserves_area_but_not_lengths():
    built = build_transformation("shear_x", {"k": 2})
    T = np.array(built["matrix"])
    assert T == pytest.approx(np.array([[1.0, 2.0], [0.0, 1.0]]), abs=1e-12)
    result = analyze_transformation(T, (0.0, 1.0))
    assert result["transformed_vector"] == pytest.approx([2.0, 1.0], abs=1e-12)
    props = result["properties"]
    assert props["determinant"] == pytest.approx(1.0, abs=1e-12)
    assert props["rank"] == 2 and props["nullity"] == 0
    assert props["orthogonal"] is False
    assert props["trace"] == pytest.approx(2.0, abs=1e-12)
    # A shear has the repeated eigenvalue 1 (algebraic multiplicity 2, listed once per algebraic multiplicity)
    # and is defective: its geometric multiplicity is only 1.
    assert len(props["eigenvalues"]) == 2
    assert all(row["re"] == pytest.approx(1.0, abs=1e-10) and row["im"] == pytest.approx(0.0, abs=1e-12) for row in props["eigenvalues"])
    assert props["characteristic_polynomial"] == pytest.approx([1.0, -2.0, 1.0], abs=1e-10)
    # |(2,1)| = √5 ≠ 1 ⇒ length not preserved
    assert result["magnitude_ratio"] == pytest.approx(math.sqrt(5.0), abs=1e-10)
    assert result["verification"]["verified"] is True


def test_projection_onto_a_line_is_singular_rank_one():
    # Orthogonal projection onto the line at 30°: P = [[cos²θ, sinθcosθ],[sinθcosθ, sin²θ]]
    built = build_transformation("projection", {"theta_deg": 30})
    P = np.array(built["matrix"])
    c, s = math.cos(math.radians(30)), math.sin(math.radians(30))
    assert P == pytest.approx(np.array([[c * c, c * s], [c * s, s * s]]), abs=1e-12)
    assert P @ P == pytest.approx(P, abs=1e-12)  # idempotent

    result = analyze_transformation(P, (10.0, 0.0))
    expected = np.array([10.0 * c * c, 10.0 * c * s])
    assert result["transformed_vector"] == pytest.approx(expected, abs=1e-10)
    assert result["transformed"]["magnitude"] == pytest.approx(10.0 * c, abs=1e-10)
    assert result["transformed"]["angle_deg"] == pytest.approx(30.0, abs=1e-8)
    props = result["properties"]
    assert props["rank"] == 1
    assert props["nullity"] == 1
    assert props["singular"] is True
    assert props["determinant"] == pytest.approx(0.0, abs=1e-12)
    eigenvalues = sorted(row["re"] for row in props["eigenvalues"])
    assert eigenvalues == pytest.approx([0.0, 1.0], abs=1e-9)
    assert result["verification"]["verified"] is True


def test_custom_singular_transformation_reports_kernel_and_rank():
    built = build_transformation("custom", {}, [[1.0, 2.0], [2.0, 4.0]])
    result = analyze_transformation(np.array(built["matrix"]), (1.0, 1.0))
    # (1,1) ↦ (3,6); both columns are multiples of (1,2) so the range is the line spanned by (1,2)
    assert result["transformed_vector"] == pytest.approx([3.0, 6.0], abs=1e-12)
    props = result["properties"]
    assert props["rank"] == 1 and props["nullity"] == 1
    assert props["singular"] is True
    assert props["determinant"] == pytest.approx(0.0, abs=1e-12)
    assert props["trace"] == pytest.approx(5.0, abs=1e-12)
    eigenvalues = sorted(row["re"] for row in props["eigenvalues"])
    assert eigenvalues == pytest.approx([0.0, 5.0], abs=1e-9)
    assert result["verification"]["verified"] is True

    # The null space vector (−2, 1) is annihilated by T
    kernel = np.array([-2.0, 1.0])
    assert np.allclose(np.array(built["matrix"]) @ kernel, 0.0)


def test_frame_rotation_is_the_transpose_of_the_active_rotation():
    active = np.array(build_transformation("rotation", {"theta_deg": 90})["matrix"])
    frame = np.array(build_transformation("frame_rotation", {"theta_deg": 90})["matrix"])
    assert frame == pytest.approx(active.T, abs=1e-12)
    assert active @ frame == pytest.approx(np.eye(2), abs=1e-12)


def test_invalid_transformations_raise_structured_errors():
    with pytest.raises(MathError) as unknown:
        build_transformation("nonsense", {})
    assert unknown.value.code == "INVALID_TRANSFORMATION"
    with pytest.raises(MathError) as rectangular:
        build_transformation("custom", {}, [[1, 2, 3], [4, 5, 6]])
    assert rectangular.value.code == "INVALID_TRANSFORMATION"
    # Non-numeric parameters are rejected with a structured engine error
    with pytest.raises(MathError) as bad_param:
        build_transformation("rotation", {"theta_deg": "ninety"})
    assert bad_param.value.code == "INVALID_NUMBER"
    with pytest.raises(MathError):
        build_transformation("custom", {})  # custom requires a matrix


# --------------------------------------------------------------------------------------
# Eigenvalues and eigenvectors
# --------------------------------------------------------------------------------------
def test_eigen_analysis_real_symmetric_2x2():
    A = [[2.0, 1.0], [1.0, 2.0]]
    result = eigen_analysis(A)
    values = sorted(round(row["value"]["re"]) for row in result["eigenvalues"])
    assert values == [1, 3]
    assert all(row["value"]["im"] == pytest.approx(0.0, abs=1e-9) for row in result["eigenvalues"])
    assert all(row["is_real"] for row in result["eigenvalues"])
    assert all(row["algebraic_multiplicity"] == 1 and row["geometric_multiplicity"] == 1 for row in result["eigenvalues"])
    assert result["diagonalizable"] is True
    assert result["symmetric"] is True
    # Characteristic polynomial: det(λI − A) = λ² − 4λ + 3
    cp = result["characteristic_polynomial"]
    assert cp["coeffs"] == pytest.approx([1.0, -4.0, 3.0], abs=1e-9)
    assert "λ" in cp["equation"]
    # Invariants: trace = Σλ = 4, det = Πλ = 3
    assert result["invariants"]["trace"] == pytest.approx(4.0)
    assert result["invariants"]["determinant"] == pytest.approx(3.0)
    assert result["invariants"]["trace_matches"] is True
    assert result["invariants"]["determinant_matches"] is True
    # λ = 3 has eigenvector (1, 1)/√2, λ = 1 has (1, −1)/√2 or its negative
    by_value = {round(row["value"]["re"]): row for row in result["eigenvalues"]}
    v3 = np.array([complex(c["re"], c["im"]) for c in by_value[3]["eigenspace"]["basis"][0]])
    v1 = np.array([complex(c["re"], c["im"]) for c in by_value[1]["eigenspace"]["basis"][0]])
    assert abs(v3[0]) == pytest.approx(abs(v3[1]), abs=1e-9)
    assert abs(v1[0]) == pytest.approx(abs(v1[1]), abs=1e-9)
    assert np.allclose(np.array(A) @ v3, 3.0 * v3, atol=1e-9)
    assert np.allclose(np.array(A) @ v1, 1.0 * v1, atol=1e-9)
    assert np.vdot(v1, v3) == pytest.approx(0.0, abs=1e-9)  # symmetric → orthogonal eigenspaces
    # Diagonalisation A = P D P⁻¹ verified with orthogonal P
    diagonalization = result["diagonalization"]
    assert diagonalization["verified"] is True
    assert diagonalization["P_is_orthonormal"] is True
    P = np.array([[complex(c["re"], c["im"]) for c in row] for row in diagonalization["P"]])
    assert P.conj().T @ P == pytest.approx(np.eye(2), abs=1e-9)
    assert result["verification"]["verified"] is True
    assert all(check["passed"] for check in result["verification"]["checks"])


def test_eigen_analysis_defective_matrix_is_not_diagonalizable():
    A = [[1.0, 2.0], [0.0, 1.0]]
    result = eigen_analysis(A)
    assert len(result["eigenvalues"]) == 1
    row = result["eigenvalues"][0]
    assert row["value"]["re"] == pytest.approx(1.0, abs=1e-12)
    assert row["algebraic_multiplicity"] == 2
    assert row["geometric_multiplicity"] == 1
    assert row["defect"] == 1
    assert result["diagonalizable"] is False
    assert result["diagonalization"]["verified"] is False
    assert "not diagonalizable" in result["diagonalization"]["note"].lower()
    assert result["characteristic_polynomial"]["coeffs"] == pytest.approx([1.0, -2.0, 1.0], abs=1e-9)
    # Only one eigenvector direction, span{(1, 0)}: the eigenspace has dimension 1 < 2.
    basis = result["eigenvalues"][0]["eigenspace"]["basis"]
    assert len(basis) == 1
    v = np.array([complex(c["re"], c["im"]) for c in basis[0]])
    assert np.allclose(np.array(A) @ v, 1.0 * v, atol=1e-9)
    # The eigenpair, trace and determinant checks pass; diagonalisation is reported separately as failed
    # and the AP = PD / P⁻¹AP = D checks are not claimed to have passed.
    assert result["verification"]["verified"] is True
    check_names = [check["name"] for check in result["verification"]["checks"]]
    assert check_names == ["Eigenpair residuals ‖Av − λv‖₂", "Σλᵢ = tr(A)", "Πλᵢ = det(A)"]
    assert all(check["passed"] for check in result["verification"]["checks"])


def test_eigen_analysis_rotation_has_complex_conjugate_eigenvalues():
    A = [[0.0, -1.0], [1.0, 0.0]]  # 90° rotation
    result = eigen_analysis(A)
    assert len(result["eigenvalues"]) == 2
    assert all(row["is_real"] is False for row in result["eigenvalues"])
    pairs = sorted((round(row["value"]["re"], 9), round(row["value"]["im"], 9)) for row in result["eigenvalues"])
    assert pairs == [(0.0, -1.0), (0.0, 1.0)]
    assert all(row["magnitude"] == pytest.approx(1.0, abs=1e-10) for row in result["eigenvalues"])
    assert all(abs(row["argument_deg"]) == pytest.approx(90.0, abs=1e-8) for row in result["eigenvalues"])
    assert all(row["eigenspace"]["is_real_space"] is False for row in result["eigenvalues"])
    assert result["diagonalizable"] is True  # distinct complex eigenvalues ⇒ diagonalisable over ℂ
    assert result["diagonalization"]["verified"] is True
    assert result["characteristic_polynomial"]["coeffs"] == pytest.approx([1.0, 0.0, 1.0], abs=1e-9)
    # Av = λv for λ = i with v = (−i, 1)
    lam = complex(0.0, 1.0)
    v = np.array([complex(0.0, 1.0), complex(1.0, 0.0)])  # A·(i, 1) = (−1, i) = i·(i, 1)
    assert np.allclose(np.array(A, dtype=complex) @ v, lam * v, atol=1e-12)
    assert result["verification"]["verified"] is True


def test_eigen_analysis_3x3_symmetric_with_repeated_eigenvalue_and_char_poly():
    A = [[2.0, 1.0, 0.0], [1.0, 2.0, 0.0], [0.0, 0.0, 3.0]]
    result = eigen_analysis(A)
    by_value = {round(row["value"]["re"], 6): row for row in result["eigenvalues"]}
    assert set(by_value) == {3.0, 1.0}
    assert by_value[3.0]["algebraic_multiplicity"] == 2
    assert by_value[3.0]["geometric_multiplicity"] == 2
    assert by_value[1.0]["algebraic_multiplicity"] == 1
    assert result["diagonalizable"] is True
    # p(λ) = (λ − 3)²(λ − 1) = λ³ − 7λ² + 15λ − 9
    cp = result["characteristic_polynomial"]
    assert cp["degree"] == 3
    assert cp["coeffs"] == pytest.approx([1.0, -7.0, 15.0, -9.0], abs=1e-8)
    # Coefficients are independently checked: p(λᵢ) = 0 and Vieta: Σλ = 7, Πλ = 9
    assert result["invariants"]["trace"] == pytest.approx(7.0)
    assert result["invariants"]["determinant"] == pytest.approx(9.0)
    assert result["verification"]["verified"] is True
    # Each eigenvalue satisfies the characteristic polynomial
    for lam in (3.0, 1.0):
        assert np.polyval(cp["coeffs"], lam) == pytest.approx(0.0, abs=1e-9)
    # Power iteration recovers the dominant eigenvalue 3
    power = result["power_iteration"]
    assert power["converged"] is True
    assert power["eigenvalue"] == pytest.approx(3.0, abs=1e-6)
    assert power["verified"] is True


def test_eigen_analysis_invariants_and_verification_checks_are_present():
    A = [[4.0, 1.0, 2.0], [0.0, 3.0, -1.0], [1.0, 0.0, 2.0]]
    result = eigen_analysis(A)
    names = [check["name"] for check in result["verification"]["checks"]]
    assert "Eigenpair residuals ‖Av − λv‖₂" in names
    assert "Σλᵢ = tr(A)" in names
    assert "Πλᵢ = det(A)" in names
    # Independent NumPy check of the characteristic polynomial coefficients
    assert result["characteristic_polynomial"]["coeffs"] == pytest.approx(list(np.poly(A)), abs=1e-8)
    # Eigenvalue sum and product against NumPy
    numpy_values = np.linalg.eigvals(np.array(A))
    reported = np.array([complex(row["value"]["re"], row["value"]["im"]) for row in result["eigenvalues"]])
    for value in reported:
        assert np.min(np.abs(numpy_values - value)) < 1e-7
    assert result["verification"]["verified"] is True


def test_eigen_analysis_rejects_non_square_and_empty_matrices():
    with pytest.raises(MathError) as info:
        eigen_analysis([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
    assert info.value.code == "NON_SQUARE_A"
    with pytest.raises(MathError):
        eigen_analysis([])


# --------------------------------------------------------------------------------------
# Eigen API: sources A, gram, stiffness
# --------------------------------------------------------------------------------------
def test_eigen_endpoint_square_matrix(client):
    response = client.post("/api/eigen", json={"matrix": [[2, 1], [1, 2]]})
    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "a"
    assert data["role"] == "A"
    values = sorted(round(row["value"]["re"]) for row in data["eigen"]["eigenvalues"])
    assert values == [1, 3]
    assert data["verified"] is True
    assert data["verification"]["verified"] is True
    assert data["eigen"]["characteristic_polynomial"]["coeffs"] == pytest.approx([1, -4, 3], abs=1e-9)
    assert data["svd_connection"] is None


def test_eigen_endpoint_gram_source_for_rectangular_matrix_links_to_svd(client):
    A = [[1, 2], [3, 4], [5, 6]]
    response = client.post("/api/eigen", json={"matrix": A})
    assert response.status_code == 200
    data = response.json()
    # auto → gram for a non-square matrix
    assert data["source"] == "gram"
    assert data["role"] == "AᵀA"
    K = np.array(A, dtype=float).T @ np.array(A, dtype=float)
    assert np.array(data["analyzed_matrix"]) == pytest.approx(K, abs=1e-9)
    singular_values = np.linalg.svd(np.array(A, dtype=float), compute_uv=False)
    top = max(row["value"]["re"] for row in data["eigen"]["eigenvalues"])
    assert top == pytest.approx(singular_values[0] ** 2, abs=1e-8)  # λ_max(AᵀA) = σ_max²(A)
    assert data["svd_connection"]["passed"] is True
    assert data["svd_connection"]["singular_values"] == pytest.approx(singular_values.tolist(), abs=1e-9)
    assert data["svd_connection"]["expected_lambda_equals_sigma_squared"][0] == pytest.approx(singular_values[0] ** 2, abs=1e-9)
    assert data["verified"] is True
    # Explicit source="gram" on a square matrix gives the same Gram matrix
    explicit = client.post("/api/eigen", json={"matrix": [[2, 1], [1, 2]], "source": "gram"}).json()
    assert np.array(explicit["analyzed_matrix"]) == pytest.approx(np.array([[5, 4], [4, 5]]), abs=1e-12)
    gram_values = sorted(row["value"]["re"] for row in explicit["eigen"]["eigenvalues"])
    assert gram_values == pytest.approx([1.0, 9.0], abs=1e-9)  # eigenvalues of A are 1, 3 → squares 1, 9


def test_eigen_endpoint_rejects_source_a_for_rectangular_matrix(client):
    response = client.post("/api/eigen", json={"matrix": [[1, 2, 3], [4, 5, 6]], "source": "A"})
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "MATRIX_NOT_SQUARE"


def test_eigen_endpoint_stiffness_source_for_stable_truss(templates, client):
    triangle = structure_payload(templates["triangle"])
    response = client.post("/api/eigen", json={"source": "stiffness", "structure": triangle})
    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "stiffness"
    assert data["role"] == "K_ff"
    stiffness = data["stiffness"]
    assert stiffness["num_free_dofs"] == 3
    assert stiffness["num_constrained_dofs"] == 3
    assert stiffness["labels"] == ["N2·u_x", "N3·u_x", "N3·u_y"]
    assert stiffness["zero_eigenvalue_count"] == 0
    assert stiffness["positive_eigenvalue_count"] == 3
    assert stiffness["stable_indicated"] is True
    assert "NOT a safety factor" in stiffness["note"]
    # All eigenvalues positive and real; they match numpy.linalg.eigvalsh of the assembled K_ff
    K = np.array(stiffness["matrix"], dtype=float)
    eigs = sorted(row["value"]["re"] for row in data["eigen"]["eigenvalues"])
    assert eigs == pytest.approx(sorted(np.linalg.eigvalsh(K)), abs=1e-6 * max(eigs))
    assert min(eigs) > 0
    assert data["verified"] is True


def test_eigen_endpoint_stiffness_source_detects_mechanism_zero_eigenvalue(templates, client):
    mech = structure_payload(templates["four-bar-mechanism"])
    response = client.post("/api/eigen", json={"source": "stiffness", "structure": mech})
    assert response.status_code == 200
    data = response.json()
    stiffness = data["stiffness"]
    assert stiffness["num_free_dofs"] == 5
    assert stiffness["zero_eigenvalue_count"] == 1
    assert stiffness["positive_eigenvalue_count"] == 4
    assert stiffness["stable_indicated"] is False
    zero_rows = [row for row in data["eigen"]["eigenvalues"] if abs(row["value"]["re"]) <= stiffness["zero_tolerance"]]
    assert len(zero_rows) == 1 and zero_rows[0]["algebraic_multiplicity"] == 1
    # Independent check of the single zero eigenvalue
    K = np.array(stiffness["matrix"], dtype=float)
    eigs = np.linalg.eigvalsh(K)
    assert abs(eigs[0]) < 1e-6 and np.all(eigs[1:] > 1e-3)
    assert data["verified"] is True


def test_eigen_endpoint_stiffness_source_for_indeterminate_but_stable_truss(templates, client):
    braced = structure_payload(templates["braced-square"])
    response = client.post("/api/eigen", json={"source": "stiffness", "structure": braced})
    assert response.status_code == 200
    data = response.json()
    # Statically indeterminate (degree 1) yet kinematically stable: K_ff is positive definite.
    assert data["stiffness"]["num_free_dofs"] == 5
    assert data["stiffness"]["zero_eigenvalue_count"] == 0
    assert data["stiffness"]["stable_indicated"] is True
    assert data["verified"] is True


def test_eigen_endpoint_stiffness_requires_a_structure_and_free_dof(client):
    missing = client.post("/api/eigen", json={"source": "stiffness"})
    assert missing.status_code == 422
    assert missing.json()["detail"]["code"] == "STRUCTURE_REQUIRED"

    # Every DOF pinned: 1 node, but no members is invalid.  Build a valid truss with pins at all nodes.
    locked = {
        "name": "Locked triangle",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}, {"id": 3, "x": 2, "y": 3}],
        "members": [{"id": 1, "nodes": [1, 2]}, {"id": 2, "nodes": [1, 3]}, {"id": 3, "nodes": [2, 3]}],
        "supports": [
            {"id": 1, "node": 1, "type": "pin"},
            {"id": 2, "node": 2, "type": "pin"},
            {"id": 3, "node": 3, "type": "pin"},
        ],
        "loads": [],
    }
    response = client.post("/api/eigen", json={"source": "stiffness", "structure": locked})
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "EMPTY_STIFFNESS"
