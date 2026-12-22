"""Module 1 & 2 — force vectors, components, resultants and direction space.

Covers the required "force vectors" case: rectangular ↔ polar conversion,
vector addition, resultant of multiple loads and the span of load directions.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from app.mathematics.vectors import (
    components_to_polar,
    direction_space,
    dot,
    force_components,
    magnitude,
    unit_vector,
    vector_add,
    vector_scale,
)


def test_rectangular_components_of_standard_angles():
    assert force_components(10, 0) == pytest.approx({"fx": 10.0, "fy": 0.0}, abs=1e-12)
    assert force_components(10, 90) == pytest.approx({"fx": 0.0, "fy": 10.0}, abs=1e-12)
    assert force_components(10, 180) == pytest.approx({"fx": -10.0, "fy": 0.0}, abs=1e-12)
    assert force_components(10, -90) == pytest.approx({"fx": 0.0, "fy": -10.0}, abs=1e-12)
    # 30° below the +x axis: Fx = 10·cos(−30°) = 5√3, Fy = 10·sin(−30°) = −5
    lower = force_components(10, -30)
    assert lower["fx"] == pytest.approx(5.0 * math.sqrt(3.0), abs=1e-12)
    assert lower["fy"] == pytest.approx(-5.0, abs=1e-12)


def test_polar_from_components_uses_atan2_quadrant():
    polar = components_to_polar(-3, -4)
    assert polar["magnitude"] == pytest.approx(5.0, abs=1e-12)
    # atan2(−4, −3) = −126.87° → 233.13° in [0, 360)
    assert polar["angle_deg"] == pytest.approx(180.0 + math.degrees(math.atan2(4, 3)), abs=1e-10)
    assert polar["quadrant"] == "Quadrant III"
    assert polar["label"] == "down-left"
    # Opposite vector: magnitude 5, angle 53.13°, quadrant I
    opposite = components_to_polar(3, 4)
    assert opposite["magnitude"] == pytest.approx(5.0, abs=1e-12)
    assert opposite["angle_deg"] == pytest.approx(math.degrees(math.atan2(4, 3)), abs=1e-10)
    assert opposite["quadrant"] == "Quadrant I"
    # Axis-aligned directions must not be polluted by rounding noise
    assert components_to_polar(0, 10)["angle_deg"] == pytest.approx(90.0, abs=1e-12)
    assert components_to_polar(-10, 0)["angle_deg"] == pytest.approx(180.0, abs=1e-12)
    assert components_to_polar(10, 0)["angle_deg"] == pytest.approx(0.0, abs=1e-12)


def test_vector_algebra_basics():
    a, b = [3.0, 4.0], [1.0, -2.0]
    assert vector_add(a, b) == pytest.approx([4.0, 2.0])
    assert vector_scale(-2, a) == pytest.approx([-6.0, -8.0])
    assert magnitude(a) == pytest.approx(5.0)
    unit = unit_vector(a)
    assert unit == pytest.approx([0.6, 0.8])
    assert magnitude(unit) == pytest.approx(1.0)
    assert dot(a, b) == pytest.approx(3.0 - 8.0)
    # Perpendicular vectors have zero dot product
    assert dot([1.0, 0.0], [0.0, 1.0]) == pytest.approx(0.0)


def test_direction_space_parallel_vectors_form_a_line():
    space = direction_space([[1.0, 2.0], [2.0, 4.0]])
    assert space["rank"] == 1
    assert space["span_dimension"] == 1
    assert space["independent"] is False
    assert len(space["basis"]) == 1
    assert space["basis"][0] == pytest.approx([1 / math.sqrt(5), 2 / math.sqrt(5)])


def test_direction_space_two_non_parallel_vectors_span_r2():
    space = direction_space([[1.0, 0.0], [0.0, 1.0]])
    assert space["rank"] == 2
    assert space["span_dimension"] == 2
    assert space["independent"] is True
    assert len(space["basis"]) == 2


def test_direction_space_without_vectors_is_trivial():
    space = direction_space([])
    assert space["rank"] == 0
    assert space["span_dimension"] == 0
    assert space["basis"] == []


def test_forces_endpoint_decomposes_and_computes_resultant(client):
    payload = {
        "loads": [
            {"id": 1, "node": 3, "magnitude": 10, "angle_deg": -90},
            {"id": 2, "node": 2, "magnitude": 5, "angle_deg": 0},
        ],
        "vectors": [{"fx": 3, "fy": 4}, {"fx": 6, "fy": 8}],
    }
    response = client.post("/api/forces", json=payload)
    assert response.status_code == 200
    data = response.json()

    loads = {load["id"]: load for load in data["loads"]}
    assert loads[1]["fx"] == pytest.approx(0.0, abs=1e-12)
    assert loads[1]["fy"] == pytest.approx(-10.0, abs=1e-12)
    assert loads[2]["fx"] == pytest.approx(5.0, abs=1e-12)
    assert loads[2]["fy"] == pytest.approx(0.0, abs=1e-12)

    resultant = data["loads_resultant"]
    assert resultant["fx"] == pytest.approx(5.0, abs=1e-12)
    assert resultant["fy"] == pytest.approx(-10.0, abs=1e-12)
    assert resultant["magnitude"] == pytest.approx(math.sqrt(125.0), abs=1e-10)
    # atan2(−10, 5) = −63.435° → 296.565° in [0, 360)
    assert resultant["angle_deg"] == pytest.approx(360.0 - math.degrees(math.atan2(10, 5)), abs=1e-9)
    assert resultant["quadrant"] == "Quadrant IV"
    assert resultant["label"] == "down-right"

    # The two vectors (3,4) and (6,8) are parallel → span is 1-dimensional
    assert data["direction_space"]["rank"] == 1
    assert data["direction_space"]["span_dimension"] == 1
    assert data["vector_sum"]["magnitude"] == pytest.approx(15.0, abs=1e-10)
    assert data["verification"]["verified"] is True
    assert data["verification"]["applicable"] is True
    assert len(data["verification"]["checks"]) == 2
    assert all(check["passed"] for check in data["verification"]["checks"])


def test_forces_endpoint_non_parallel_loads_span_r2(client):
    response = client.post(
        "/api/forces",
        json={
            "loads": [
                {"node": 1, "magnitude": 10, "angle_deg": 0},
                {"node": 1, "magnitude": 10, "angle_deg": 90},
            ],
            # The direction space is built from explicit (fx, fy) vectors.
            "vectors": [{"fx": 10, "fy": 0}, {"fx": 0, "fy": 10}],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["direction_space"]["rank"] == 2
    assert data["direction_space"]["span_dimension"] == 2
    assert data["direction_space"]["independent"] is True
    assert data["loads_resultant"]["magnitude"] == pytest.approx(10.0 * math.sqrt(2.0), abs=1e-10)
    assert data["loads_resultant"]["angle_deg"] == pytest.approx(45.0, abs=1e-10)
    # The two unit directions are orthogonal: the basis matrix has determinant ±1
    basis = np.array(data["direction_space"]["basis"], dtype=float)
    assert abs(np.linalg.det(basis)) == pytest.approx(1.0, abs=1e-10)
    assert data["verification"]["verified"] is True


def test_forces_endpoint_polar_forces_list_decomposes_each_force(client):
    # Regression test: the `forces` input path (polar forces) must decompose, label and verify each force.
    response = client.post(
        "/api/forces",
        json={
            "forces": [
                {"magnitude": 10, "angle_deg": 0},
                {"magnitude": 5, "angle_deg": 90},
                {"magnitude": 20, "angle_deg": 180, "label": "wind"},
            ]
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data["forces"]) == 3
    first = data["forces"][0]
    assert first["fx"] == pytest.approx(10.0, abs=1e-12)
    assert first["fy"] == pytest.approx(0.0, abs=1e-12)
    assert first["direction"] == "right"
    assert first["quadrant"] == "+x axis"
    assert data["forces"][1]["direction"] == "up"
    assert data["forces"][2]["magnitude"] == pytest.approx(20.0)
    assert data["forces"][2]["label"] == "wind"
    # Resultant: (10, 0) + (0, 5) + (−20, 0) = (−10, 5) → magnitude √125 at 180 − atan(5/10) ≈ 153.435°
    resultant = data["forces_resultant"]
    assert resultant["fx"] == pytest.approx(-10.0, abs=1e-12)
    assert resultant["fy"] == pytest.approx(5.0, abs=1e-12)
    assert resultant["magnitude"] == pytest.approx(math.sqrt(125.0), abs=1e-10)
    assert resultant["angle_deg"] == pytest.approx(180.0 - math.degrees(math.atan2(5.0, 10.0)), abs=1e-9)
    assert data["verification"]["applicable"] is True
    assert data["verification"]["verified"] is True
    assert all(check["passed"] for check in data["verification"]["checks"])
    # With no `loads` supplied the load resultant is the zero vector
    assert data["loads"] == []
    assert data["loads_resultant"]["magnitude"] == 0.0


def test_forces_angles_must_be_finite(client):
    response = client.post("/api/forces", json={"loads": [{"magnitude": 10, "angle_deg": "north"}]})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "VALIDATION_ERROR"
    assert any("angle_deg" in error["field"] for error in detail["details"]["errors"])


def test_forces_endpoint_with_no_inputs_reports_no_false_verification(client):
    response = client.post("/api/forces", json={})
    assert response.status_code == 200
    data = response.json()
    assert data["loads"] == []
    assert data["loads_resultant"]["magnitude"] == 0.0
    assert data["direction_space"] is None
    # Nothing was supplied, so "applicable" is False; the UI must not claim a verified calculation.
    assert data["verification"]["applicable"] is False
