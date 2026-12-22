"""Static analysis of 2-D pin-jointed trusses (method of joints).

Covers the required cases: triangle truss, multiple loads / superposition,
stability classification, invalid structures and equilibrium verification.
Expected values are derived independently from statics and from NumPy.
"""

from __future__ import annotations

import copy
import math

import numpy as np
import pytest

from app.mathematics.exceptions import MathError
from app.mathematics.structural_solver import analyze_structure, assemble_stiffness, build_system, validate_structure
from conftest import structure_payload

S3 = math.sqrt(3.0)
SQRT13 = math.sqrt(13.0)


# --------------------------------------------------------------------------------------
# Triangle truss
# --------------------------------------------------------------------------------------
def test_triangle_truss_matches_hand_calculation(templates):
    structure = structure_payload(templates["triangle"])
    result = analyze_structure(structure)

    assert result["ok"] is True
    assert result["status"] == "determinate"
    assert result["stable"] is True
    assert result["consistent"] is True
    assert result["unique"] is True
    assert result["classification"]["rank"] == 6
    assert result["classification"]["equations"] == 6
    assert result["classification"]["unknowns"] == 6
    assert result["classification"]["mechanism_count"] == 0
    assert result["classification"]["degree_of_indeterminacy"] == 0

    # Unknown order: T1 (1-2), T2 (1-3), T3 (2-3), R1x, R1y, R2y
    expected = [10.0 / 3.0, -5.0 * SQRT13 / 3.0, -5.0 * SQRT13 / 3.0, 0.0, 5.0, 5.0]
    assert result["solution"] == pytest.approx(expected, abs=1e-9)

    forces = {m["id"]: m for m in result["member_forces"]}
    assert forces[1]["force"] == pytest.approx(10.0 / 3.0, abs=1e-9)
    assert forces[1]["classification"] == "tension"
    assert forces[2]["force"] == pytest.approx(-6.0092521258, abs=1e-8)
    assert forces[2]["classification"] == "compression"
    assert forces[3]["force"] == pytest.approx(-6.0092521258, abs=1e-8)
    assert forces[3]["classification"] == "compression"

    reactions = {r["symbol"]: r["value"] for r in result["reactions"]}
    assert reactions == pytest.approx({"R1x": 0.0, "R1y": 5.0, "R2y": 5.0}, abs=1e-9)

    # Geometry: member 1-3 has length sqrt(13), angle atan2(3, 2) (display values are rounded to 10 dp)
    members = {m["id"]: m for m in result["members"]}
    assert members[2]["length"] == pytest.approx(SQRT13, abs=1e-9)
    assert members[2]["angle_deg"] == pytest.approx(math.degrees(math.atan2(3, 2)), abs=1e-8)

    # Independent NumPy solve of the returned system A X = B
    A = np.array(result["A"], dtype=float)
    b = np.array(result["b"], dtype=float)
    assert A.shape == (6, 6)
    assert np.linalg.solve(A, b) == pytest.approx(expected, abs=1e-9)
    assert np.max(np.abs(A @ np.array(result["solution"]) - b)) < 1e-9


def test_triangle_truss_equilibrium_verification_passes(templates):
    structure = structure_payload(templates["triangle"])
    result = analyze_structure(structure)
    verification = result["verification"]

    assert verification["verified"] is True
    assert verification["status"] == "verified"
    assert verification["residual_inf"] < 1e-10
    assert verification["joint_residual_max"] < 1e-10
    names = [check["name"] for check in verification["checks"]]
    assert "Residual ‖Ax − b‖∞" in names
    assert "NumPy reference residual" in names
    assert "Agreement with NumPy solution" in names
    assert "Global equilibrium: ΣFx = 0" in names
    assert "Global equilibrium: ΣFy = 0" in names
    assert "Global equilibrium: ΣM(origin) = 0" in names
    assert all(check["passed"] for check in verification["checks"])
    assert all(row["ok"] for row in result["joint_equilibrium"])

    equilibrium = verification["equilibrium"]
    assert equilibrium["sum_fx"] == pytest.approx(0.0, abs=1e-10)
    assert equilibrium["sum_fy"] == pytest.approx(0.0, abs=1e-10)
    assert equilibrium["moment_about_origin"] == pytest.approx(0.0, abs=1e-10)


def test_triangle_system_matrix_structure(templates):
    """Method of joints: B = −F_ext and each member column has +(c, s) at a and −(c, s) at b."""
    structure = structure_payload(templates["triangle"])
    system = build_system(structure)
    A, b = system["A"], system["b"]
    # Load 10 kN downward at node 3 (index 2): F_ext = (0, -10) → B = (0, +10)
    assert b == pytest.approx([0, 0, 0, 0, 0, 10], abs=1e-12)
    # Member 1 (nodes 1→2): c=1, s=0 at rows of node 1 and node 2
    assert A[0, 0] == pytest.approx(1.0)
    assert A[1, 0] == pytest.approx(0.0)
    assert A[2, 0] == pytest.approx(-1.0)
    assert A[3, 0] == pytest.approx(0.0)
    # Member 2 (nodes 1→3): (c, s) = (2, 3)/√13
    assert A[0, 1] == pytest.approx(2 / SQRT13)
    assert A[1, 1] == pytest.approx(3 / SQRT13)
    assert A[4, 1] == pytest.approx(-2 / SQRT13)
    assert A[5, 1] == pytest.approx(-3 / SQRT13)
    # Reactions: pin at node 1 → column 3 is node 1 x (row 0) and column 4 is node 1 y (row 1);
    # the vertical roller at node 2 → column 5 is node 2 y (row 3).  No other entries are non-zero.
    assert A[0, 3] == 1.0 and A[1, 4] == 1.0 and A[3, 5] == 1.0
    assert np.count_nonzero(A[:, 3:]) == 3
    assert [u["symbol"] for u in system["unknowns"]] == ["T1", "T2", "T3", "R1x", "R1y", "R2y"]
    assert [u["kind"] for u in system["unknowns"]] == ["member"] * 3 + ["reaction"] * 3


# --------------------------------------------------------------------------------------
# Multiple loads, superposition and larger trusses
# --------------------------------------------------------------------------------------
@pytest.mark.parametrize("template_id,unknowns", [("warren-bridge", 14), ("pratt-truss", 16)])
def test_multiple_load_trusses_are_determinate_and_verified(templates, template_id, unknowns):
    structure = structure_payload(templates[template_id])
    result = analyze_structure(structure)
    assert result["status"] == "determinate"
    assert len(result["loads"]) >= 2  # multiple loads really applied
    assert result["classification"]["unknowns"] == unknowns
    assert result["classification"]["rank"] == unknowns
    assert result["classification"]["equations"] == unknowns
    assert result["unique"] is True
    assert result["verification"]["verified"] is True
    assert result["verification"]["equilibrium"]["passed"] is True

    # Sum of decomposed load components equals global equilibrium reaction resultants
    fx_loads = sum(load["fx"] for load in result["loads"])
    fy_loads = sum(load["fy"] for load in result["loads"])
    rx = sum(r["value"] for r in result["reactions"] if r["component"] == "x")
    ry = sum(r["value"] for r in result["reactions"] if r["component"] == "y")
    assert rx + fx_loads == pytest.approx(0.0, abs=1e-9)
    assert ry + fy_loads == pytest.approx(0.0, abs=1e-9)


def test_warren_bridge_global_statistics(templates):
    structure = structure_payload(templates["warren-bridge"])
    result = analyze_structure(structure)
    reactions = {r["symbol"]: r["value"] for r in result["reactions"]}
    # Two 20 kN loads at x = 4 m and x = 8 m on a 12 m span: R_B3y = (20·4 + 20·8)/12 = 20 kN
    assert reactions["R4y"] == pytest.approx(20.0, abs=1e-9)
    assert reactions["R1y"] == pytest.approx(20.0, abs=1e-9)
    assert reactions["R1x"] == pytest.approx(0.0, abs=1e-9)
    # Member lengths: bottom chord 4 m, diagonals √(2² + 3²) = √13
    members = {m["id"]: m for m in result["members"]}
    assert members[1]["length"] == pytest.approx(4.0)
    assert members[6]["length"] == pytest.approx(SQRT13)
    # Independent solve
    A = np.array(result["A"])
    b = np.array(result["b"])
    assert np.linalg.solve(A, b) == pytest.approx(result["solution"], abs=1e-8)


def test_superposition_of_multiple_loads(templates):
    """For a linear system, the response to F1 + F2 equals the sum of the responses to F1 and F2."""
    warren = structure_payload(templates["warren-bridge"])
    assert len(warren["loads"]) == 2

    combined = analyze_structure(warren)
    first = copy.deepcopy(warren)
    first["loads"] = [warren["loads"][0]]
    second = copy.deepcopy(warren)
    second["loads"] = [warren["loads"][1]]
    r1 = analyze_structure(first)
    r2 = analyze_structure(second)

    assert r1["status"] == r2["status"] == "determinate"
    assert r1["verification"]["verified"] and r2["verification"]["verified"]
    sum_vector = np.array(r1["solution"]) + np.array(r2["solution"])
    assert sum_vector == pytest.approx(combined["solution"], abs=1e-8)
    # Also: B is linear in the applied loads
    assert (np.array(r1["b"]) + np.array(r2["b"])) == pytest.approx(combined["b"], abs=1e-8)


def test_pratt_horizontal_wind_load_goes_to_pin_only(templates):
    structure = structure_payload(templates["pratt-truss"])
    result = analyze_structure(structure)
    reactions = {r["symbol"]: r for r in result["reactions"]}
    wind = [load for load in result["loads"] if load["angle_deg"] == 0][0]
    assert wind["fx"] == pytest.approx(10.0)
    # 10 kN → at T1: horizontal reaction must be −10 kN at the pin, roller has no x component
    assert reactions["R1x"]["value"] == pytest.approx(-10.0, abs=1e-9)
    assert "R5x" not in reactions
    assert result["verification"]["verified"] is True


# --------------------------------------------------------------------------------------
# Stability classification
# --------------------------------------------------------------------------------------
def test_indeterminate_braced_square_reports_non_unique_min_norm_solution(templates):
    structure = structure_payload(templates["braced-square"])
    result = analyze_structure(structure)
    assert result["status"] == "indeterminate"
    assert result["stable"] is True
    assert result["consistent"] is True
    assert result["unique"] is False
    assert result["classification"]["degree_of_indeterminacy"] == 1
    assert result["classification"]["self_stress_dimension"] == 1
    assert result["classification"]["mechanism_count"] == 0
    assert result["classification"]["nullity"] == 1
    assert result["classification"]["rank"] == 8
    assert result["verification"]["verified"] is True
    assert "pseudo-inverse" in result["verification"]["linear_system"]["method"]
    assert result["verification"]["linear_system"]["residual"]["accepted"] is True
    # Equilibrium holds: residual zero and global equilibrium passed
    assert result["verification"]["residual_inf"] < 1e-9
    assert result["verification"]["equilibrium"]["passed"] is True
    assert any("not unique" in warning.lower() for warning in result["warnings"])

    # The minimum-norm representative is orthogonal to the null space (self-stress state)
    A = np.array(result["A"])
    b = np.array(result["b"])
    x = np.array(result["solution"])
    assert A.shape == (8, 9)
    assert A @ x == pytest.approx(b, abs=1e-9)
    # Pin reaction at A of a symmetric square panel with vertical load at C is zero by symmetry of A⁺B
    reactions = {r["symbol"]: r["value"] for r in result["reactions"]}
    assert reactions["R2y"] == pytest.approx(12.0, abs=1e-9)

    # Adding a self-stress state z ∈ null(A) changes member forces but not equilibrium
    _, _, vt = np.linalg.svd(A)
    z = vt[-1]
    assert np.max(np.abs(A @ z)) < 1e-9
    assert np.max(np.abs(z)) > 1e-3
    assert A @ (x + 5.0 * z) == pytest.approx(b, abs=1e-9)
    assert not np.allclose(x + 5.0 * z, x)


def test_four_bar_panel_is_an_unstable_mechanism(templates):
    structure = structure_payload(templates["four-bar-mechanism"])
    result = analyze_structure(structure)
    assert result["status"] == "unstable"
    assert result["stable"] is False
    assert result["classification"]["mechanism_count"] == 1
    assert result["classification"]["rank"] == 7
    assert result["classification"]["equations"] == 8
    assert result["classification"]["unknowns"] == 7
    assert "unstable" in result["message"].lower()
    assert any("mechanism" in warning.lower() for warning in result["warnings"])
    # The vertical load at C does not excite the sway mode, so equilibrium is consistent
    assert result["consistent"] is True
    assert result["solution"] is not None
    assert result["verification"]["verified"] is True
    assert result["verification"]["residual_inf"] < 1e-9
    # Sanity: 10 kN down at C carried entirely by R2y = 10 kN and member BC in compression
    reactions = {r["symbol"]: r["value"] for r in result["reactions"]}
    assert reactions == pytest.approx({"R1x": 0.0, "R1y": 0.0, "R2y": 10.0}, abs=1e-9)
    forces = {m["id"]: m["force"] for m in result["member_forces"]}
    assert forces[2] == pytest.approx(-10.0, abs=1e-9)


def test_mechanism_excited_by_load_is_inconsistent(templates):
    structure = structure_payload(templates["four-bar-mechanism"])
    structure["loads"] = [{"id": 1, "node": 3, "magnitude": 10, "angle_deg": 0, "label": "10 kN → at C"}]
    result = analyze_structure(structure)
    assert result["ok"] is True
    assert result["status"] == "inconsistent"
    assert result["consistent"] is False
    assert result["stable"] is False
    assert result["solution"] is None
    assert result["member_forces"] == []
    assert result["reactions"] == []
    assert result["verification"] is None
    assert result["classification"]["augmented_rank"] > result["classification"]["rank"]
    assert "no equilibrium solution" in result["message"].lower()


def test_stiffness_matrix_of_mechanism_has_zero_eigenvalue(templates):
    tri = structure_payload(templates["triangle"])
    stable = assemble_stiffness(tri)
    K = np.array(stable["K_ff"])
    # 6 DOF − 3 constrained (pin at node 1: ux, uy; roller at node 2: uy) = 3 free DOF
    assert stable["num_free_dofs"] == 3 and stable["num_constrained_dofs"] == 3
    assert K.shape == (3, 3)
    assert stable["free_dof_labels"] == ["N2·u_x", "N3·u_x", "N3·u_y"]
    eigenvalues = np.linalg.eigvalsh(K)
    assert np.min(eigenvalues) > 1e-6
    assert K[0, 0] > 0 and np.allclose(K, K.T)
    # Hand-derived global stiffness (EA = 20 000 kN, L = 4 m and √13 m):
    # member 1 (1–2): k = EA/L = 5000 kN/m, direction (1, 0).
    # members 2, 3: k = 20000/√13, c = ±2/√13, s = 3/√13 → a = k·c² = 80000/(13√13), cs·k = 1.5a.
    a = 80000.0 / (13.0 * SQRT13)
    expected_K = np.array(
        [
            [5000.0 + a, -a, 1.5 * a],
            [-a, 2.0 * a, 0.0],
            [1.5 * a, 0.0, 4.5 * a],
        ]
    )
    assert K == pytest.approx(expected_K, rel=1e-10, abs=1e-9)

    mech = structure_payload(templates["four-bar-mechanism"])
    stiffness = assemble_stiffness(mech)
    K_mech = np.array(stiffness["K_ff"])
    # 8 DOF − 3 constrained = 5 free DOF; exactly one zero eigenvalue (the sway mechanism)
    assert stiffness["num_free_dofs"] == 5 and stiffness["num_constrained_dofs"] == 3
    assert K_mech.shape == (5, 5)
    eig = np.linalg.eigvalsh(K_mech)
    assert abs(eig[0]) < 1e-6
    assert np.all(eig[1:] > 1e-3)
    null_vector = np.linalg.eigh(K_mech)[1][:, 0]
    assert np.max(np.abs(K_mech @ null_vector)) < 1e-6


# --------------------------------------------------------------------------------------
# Validation of invalid structures
# --------------------------------------------------------------------------------------
def _base() -> dict:
    return {
        "id": "t",
        "name": "Test",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}, {"id": 3, "x": 2, "y": 3}],
        "members": [{"id": 1, "nodes": [1, 2]}, {"id": 2, "nodes": [1, 3]}, {"id": 3, "nodes": [2, 3]}],
        "supports": [{"id": 1, "node": 1, "type": "pin"}, {"id": 2, "node": 2, "type": "roller", "axis": "y"}],
        "loads": [{"id": 1, "node": 3, "magnitude": 10, "angle_deg": -90}],
    }


def _codes(structure: dict) -> set[str]:
    validation = validate_structure(structure)
    return {issue["code"] for issue in validation["errors"]}


def test_base_structure_is_valid():
    validation = validate_structure(_base())
    assert validation["valid"] is True
    assert validation["errors"] == []
    assert validation["counts"]["unknowns"] == 6
    assert validation["counts"]["equations"] == 6


@pytest.mark.parametrize(
    "mutate,expected_code",
    [
        (lambda s: s["members"][0].update(nodes=[1, 99]), "MEMBER_INVALID_NODE"),
        (lambda s: s["members"][0].update(nodes=[1, 1]), "MEMBER_SELF_LOOP"),
        (lambda s: s["nodes"][1].update(x=0, y=0), "MEMBER_ZERO_LENGTH"),
        (lambda s: s["members"].append({"id": 4, "nodes": [2, 1]}), "DUPLICATE_MEMBER"),
        (lambda s: s["members"].append({"id": 1, "nodes": [1, 3]}), "DUPLICATE_MEMBER_ID"),
        (lambda s: s["nodes"].append({"id": 1, "x": 9, "y": 9}), "DUPLICATE_NODE_ID"),
        (lambda s: s["supports"].append({"id": 3, "node": 42, "type": "pin"}), "SUPPORT_INVALID_NODE"),
        (lambda s: s["supports"][1].update(type="fixed"), "INVALID_SUPPORT_TYPE"),
        (lambda s: s["supports"][1].update(axis="z"), "INVALID_ROLLER_AXIS"),
        (lambda s: s["loads"][0].update(node=77), "LOAD_INVALID_NODE"),
        (lambda s: s["loads"][0].update(magnitude=-5), "NEGATIVE_LOAD_MAGNITUDE"),
        (lambda s: s.update(supports=[]), "NO_SUPPORTS"),
        (lambda s: s.update(members=[]), "NO_MEMBERS"),
        (lambda s: s["nodes"][0].update(x=float("nan")), "INVALID_NODE_COORDINATES"),
        (lambda s: s["members"][0].update(EA=-1), "INVALID_MEMBER_EA"),
    ],
)
def test_invalid_structures_are_detected(mutate, expected_code):
    structure = _base()
    mutate(structure)
    validation = validate_structure(structure)
    assert validation["valid"] is False
    assert expected_code in _codes(structure)
    result = analyze_structure(structure)
    assert result["ok"] is False
    assert result["status"] == "invalid"
    assert result["solution"] is None
    assert result["verification"] is None
    # The invalid branch returns early: no rank classification and no forces are fabricated.
    assert result.get("classification") is None
    assert result["member_forces"] == [] and result["reactions"] == []
    assert result["message"].startswith("The structure cannot be analysed")


def test_disconnected_structure_is_invalid():
    structure = _base()
    # Nodes 4 and 5 form a separate two-node component with no support and no connection to nodes 1–3.
    structure["nodes"].append({"id": 4, "x": 9, "y": 9})
    structure["nodes"].append({"id": 5, "x": 11, "y": 9})
    structure["members"].append({"id": 4, "nodes": [4, 5]})
    validation = validate_structure(structure)
    assert validation["valid"] is False
    assert "DISCONNECTED_STRUCTURE" in {e["code"] for e in validation["errors"]}
    assert validation["counts"]["disconnected_parts"] == 2


def test_too_few_nodes_and_coincident_warning():
    few = _base()
    few["nodes"] = [{"id": 1, "x": 0, "y": 0}]
    few["members"] = [{"id": 1, "nodes": [1, 1]}]
    assert "TOO_FEW_NODES" in _codes(few)

    warning_structure = _base()
    warning_structure["nodes"].append({"id": 4, "x": 0, "y": 0})  # coincides with node 1
    warning_structure["members"].append({"id": 4, "nodes": [3, 4]})  # keeps graph connected
    validation = validate_structure(warning_structure)
    assert validation["valid"] is True
    assert "COINCIDENT_NODES" in {w["code"] for w in validation["warnings"]}


def test_zero_load_is_a_warning_not_an_error():
    structure = _base()
    structure["loads"][0]["magnitude"] = 0
    validation = validate_structure(structure)
    assert validation["valid"] is True
    assert "ZERO_LOAD" in {w["code"] for w in validation["warnings"]}
    result = analyze_structure(structure)
    assert result["status"] == "determinate"
    assert result["solution"] == pytest.approx([0, 0, 0, 0, 0, 0], abs=1e-12)
    assert result["verification"]["verified"] is True


def test_build_system_raises_for_invalid_structure():
    structure = _base()
    structure["supports"] = []
    with pytest.raises(MathError) as info:
        build_system(structure)
    assert info.value.code == "INVALID_STRUCTURE"
    assert info.value.details["issues"][0]["code"] == "NO_SUPPORTS"


def test_horizontal_load_reactions_go_to_pin_and_roller_vertical(templates):
    structure = structure_payload(templates["triangle"])
    structure["loads"] = [{"id": 1, "node": 3, "magnitude": 10, "angle_deg": 0, "label": "10 kN → at apex"}]
    result = analyze_structure(structure)
    assert result["status"] == "determinate"
    assert result["verification"]["verified"] is True
    reactions = {r["symbol"]: r["value"] for r in result["reactions"]}
    # ΣFx: R1x + 10 = 0 → R1x = −10 kN.  ΣM about node 1: R2y·4 − 10·3 = 0 → R2y = 7.5 kN.
    # ΣFy: R1y + R2y = 0 → R1y = −7.5 kN.  The roller at node 2 has no horizontal component.
    assert reactions == pytest.approx({"R1x": -10.0, "R1y": -7.5, "R2y": 7.5}, abs=1e-9)
    assert "R2x" not in reactions


def test_horizontal_roller_axis_makes_the_triangle_a_mechanism(templates):
    """A roller that restrains x (axis='x') at one base node leaves the triangle free to rotate about the other pin."""
    structure = structure_payload(templates["triangle"])
    structure["supports"] = [
        {"id": 1, "node": 1, "type": "roller", "axis": "x"},
        {"id": 2, "node": 2, "type": "pin"},
    ]
    result = analyze_structure(structure)
    assert result["ok"] is True
    assert result["classification"]["rank"] == 5
    assert result["classification"]["mechanism_count"] == 1
    assert result["stable"] is False
    assert result["consistent"] is False  # the vertical load excites the rotation mechanism
    assert result["solution"] is None
    assert result["verification"] is None
    assert [u["symbol"] for u in result["unknowns"]][-3:] == ["R1x", "R2x", "R2y"]
