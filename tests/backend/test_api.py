"""System endpoints, template analyses, project persistence, verification and error envelopes.

This module ties the 14 required test areas together at the HTTP boundary:
every template is analysed through ``POST /api/analyze``, every claim of success
is backed by ``verification.verified = True``, and invalid input never produces
a 500 or a false "verified".
"""

from __future__ import annotations

import json

import numpy as np
import pytest

from app.services.store import StructureStore
from conftest import structure_payload

TEMPLATE_EXPECTATIONS = {
    "triangle": {"status": "determinate", "stable": True, "verified": True, "unique": True},
    "warren-bridge": {"status": "determinate", "stable": True, "verified": True, "unique": True},
    "pratt-truss": {"status": "determinate", "stable": True, "verified": True, "unique": True},
    "braced-square": {"status": "indeterminate", "stable": True, "verified": True, "unique": False},
    "four-bar-mechanism": {"status": "unstable", "stable": False, "verified": True, "unique": True},
}


# --------------------------------------------------------------------------------------
# Health, overview and metadata
# --------------------------------------------------------------------------------------
def test_health_endpoint(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "STRUCTURA API"
    assert data["modules_loaded"] == 10
    assert data["docs"] == "/docs"
    assert data["version"]


def test_root_redirects_to_docs_and_openapi_is_served(client):
    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["docs"] == "/docs"
    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    paths = schema.json()["paths"]
    for path in (
        "/api/health",
        "/api/structures",
        "/api/forces",
        "/api/analyze",
        "/api/solve/gaussian",
        "/api/solve/gauss-jordan",
        "/api/solve/lu",
        "/api/solve/iterative",
        "/api/solve/compare",
        "/api/matrix/analyze",
        "/api/transform",
        "/api/eigen",
        "/api/svd",
        "/api/verify",
        "/api/polynomial/analyze",
        "/api/reciprocal/solve",
        "/api/reciprocal/closure",
    ):
        assert path in paths, f"missing endpoint {path}"


def test_overview_endpoint_lists_modules_templates_and_scope(client):
    response = client.get("/api/overview")
    assert response.status_code == 200
    data = response.json()
    assert data["summary"]["modules"] == 10
    assert data["summary"]["templates"] == 5
    assert len(data["modules"]) == 10
    assert [module["id"] for module in data["modules"]] == list(range(1, 11))
    for module in data["modules"]:
        assert module["title"] and module["summary"] and module["pages"] and module["endpoints"]
    ids = {template["id"] for template in data["templates"]}
    assert ids == set(TEMPLATE_EXPECTATIONS)
    assert "2D pin-jointed trusses" in data["scope"]["model"]
    assert data["scope"]["limitations"]


def test_cors_headers_are_present_for_the_dev_frontend(client):
    response = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_origin_parsing_with_env_var(monkeypatch):
    """Test _parse_cors_origins with CORS_ORIGINS env var set."""
    from backend.app.main import _parse_cors_origins
    # Test with no env var (defaults to dev origins)
    result = _parse_cors_origins(None)
    assert "http://localhost:5173" in result
    assert "http://127.0.0.1:8000" in result
    # Test with custom comma-separated origins
    result = _parse_cors_origins("https://example.com,https://app.example.com")
    assert "https://example.com" in result
    assert "https://app.example.com" in result
    # Test with whitespace stripping
    result = _parse_cors_origins("  https://a.com ,  https://b.com  ")
    assert "https://a.com" in result
    assert "https://b.com" in result


def test_cors_origin_parsing_without_env_var(monkeypatch):
    """Test _parse_cors_origins falls back to defaults when env var is empty."""
    from backend.app.main import _parse_cors_origins
    # Empty string should default
    result = _parse_cors_origins("")
    assert "http://localhost:5173" in result
    # None should default
    result = _parse_cors_origins(None)
    assert "http://localhost:5173" in result


def test_cors_origin_trailing_slash_normalization(monkeypatch):
    """Test that trailing slashes are stripped from origins."""
    from backend.app.main import _parse_cors_origins
    result = _parse_cors_origins("http://example.com/")
    assert "http://example.com" in result
    assert "http://example.com/" not in result


def test_cors_origin_parsing_with_production_origins(monkeypatch):
    """Test that production origins are accepted when CORS_ORIGINS is set."""
    from backend.app.main import _parse_cors_origins
    result = _parse_cors_origins("https://your-frontend.onrender.com")
    assert "https://your-frontend.onrender.com" in result


def test_cors_dev_defaults_when_not_set(monkeypatch):
    """Test that development defaults are used when CORS_ORIGINS is not set."""
    from backend.app.main import _parse_cors_origins
    result = _parse_cors_origins(None)
    assert len(result) == 3
    assert all(o.startswith("http://localhost") or o.startswith("http://127.0.0.1") for o in result)


# --------------------------------------------------------------------------------------
# Templates through the public API
# --------------------------------------------------------------------------------------
def test_templates_endpoint(client):
    response = client.get("/api/templates")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 5
    assert [template["id"] for template in data["templates"]] == list(TEMPLATE_EXPECTATIONS)
    for template in data["templates"]:
        assert template["name"] and template["description"] and template["category"]
        assert len(template["nodes"]) >= 3
        assert template["teaching_notes"]

    single = client.get("/api/templates/triangle")
    assert single.status_code == 200
    assert single.json()["id"] == "triangle"
    # Returned templates are copies: mutating them cannot corrupt server state
    data["templates"][0]["name"] = "Hacked"
    assert client.get("/api/templates/triangle").json()["name"] == "Triangle truss"

    missing = client.get("/api/templates/does-not-exist")
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "TEMPLATE_NOT_FOUND"


@pytest.mark.parametrize("template_id", list(TEMPLATE_EXPECTATIONS))
def test_every_template_analyses_to_its_documented_classification(client, templates, template_id):
    expectation = TEMPLATE_EXPECTATIONS[template_id]
    payload = {"structure": structure_payload(templates[template_id])}
    response = client.post("/api/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["ok"] is True
    assert data["status"] == expectation["status"]
    assert data["stable"] is expectation["stable"]
    assert data["unique"] is expectation["unique"]
    assert data["classification"]["status"] == expectation["status"]
    assert data["verification"]["verified"] is expectation["verified"]
    assert data["verification"]["status"] == "verified"
    # The linear system returned always satisfies A x = b to working precision
    A = np.array(data["A"], dtype=float)
    b = np.array(data["b"], dtype=float)
    x = np.array(data["solution"], dtype=float)
    assert A @ x == pytest.approx(b, abs=1e-8)
    assert data["verification"]["residual_inf"] < 1e-8
    assert all(check["passed"] for check in data["verification"]["checks"])


def test_template_analyses_meet_the_expected_engineering_numbers(client, templates):
    # Triangle: T₂₃ apex members in compression, bottom chord in tension
    tri = client.post("/api/analyze", json={"structure": structure_payload(templates["triangle"])}).json()
    forces = {member["id"]: member["force"] for member in tri["member_forces"]}
    assert forces[1] == pytest.approx(10.0 / 3.0, abs=1e-9)
    assert forces[2] == pytest.approx(-6.0092521258, abs=1e-8)
    assert forces[3] == pytest.approx(-6.0092521258, abs=1e-8)
    by_id = {member["id"]: member for member in tri["member_forces"]}
    assert by_id[1]["classification"] == "tension"
    assert by_id[2]["classification"] == "compression"
    assert by_id[3]["classification"] == "compression"
    assert by_id[1]["force"] == pytest.approx(by_id[1]["abs_force"], abs=1e-9)
    assert by_id[2]["force"] == pytest.approx(-by_id[2]["abs_force"], abs=1e-9)

    # Braced square: stable but indeterminate; minimum-norm representative; not unique
    braced = client.post("/api/analyze", json={"structure": structure_payload(templates["braced-square"])}).json()
    assert braced["classification"]["degree_of_indeterminacy"] == 1
    assert braced["classification"]["mechanism_count"] == 0
    assert braced["classification"]["self_stress_dimension"] == 1
    assert braced["unique"] is False
    assert any("not unique" in warning.lower() for warning in braced["warnings"])
    assert braced["reactions"][2]["symbol"] == "R2y"
    assert braced["reactions"][2]["value"] == pytest.approx(12.0, abs=1e-9)

    # Mechanism: stable flag False, one mechanism; vertical load at C is still carried by equilibrium
    mech = client.post("/api/analyze", json={"structure": structure_payload(templates["four-bar-mechanism"])}).json()
    assert mech["classification"]["mechanism_count"] == 1
    assert mech["classification"]["rank"] == mech["classification"]["equations"] - 1
    assert mech["consistent"] is True
    assert mech["verification"]["verified"] is True
    assert any("unstable" in warning.lower() for warning in mech["warnings"])

    # Warren bridge: symmetric 2 × 20 kN loads → 20 kN at each support
    warren = client.post("/api/analyze", json={"structure": structure_payload(templates["warren-bridge"])}).json()
    reactions = {r["symbol"]: r["value"] for r in warren["reactions"]}
    assert reactions["R4y"] == pytest.approx(20.0, abs=1e-9)
    assert reactions["R1y"] == pytest.approx(20.0, abs=1e-9)


def test_mechanism_with_exciting_load_is_reported_inconsistent_not_verified(client, templates):
    structure = structure_payload(templates["four-bar-mechanism"])
    # Replace the vertical load with a horizontal one: the sway mode makes equilibrium impossible.
    structure["loads"] = [{"id": 1, "node": 3, "magnitude": 10, "angle_deg": 0, "label": "10 kN → at C"}]
    data = client.post("/api/analyze", json={"structure": structure}).json()
    assert data["ok"] is True
    assert data["status"] == "inconsistent"
    assert data["consistent"] is False
    assert data["solution"] is None
    assert data["member_forces"] == []
    assert data["reactions"] == []
    # No verification object exists because there is nothing to verify — never a false success.
    assert data["verification"] is None
    assert data["classification"]["augmented_rank"] > data["classification"]["rank"]
    assert data["classification"]["mechanism_count"] == 1

    # Independent verification endpoint agrees that this is not a verified result.
    report = client.post("/api/verify", json={"kind": "structure", "structure": structure}).json()
    assert report["verified"] is False
    assert report["structural_status"] == "inconsistent"


# --------------------------------------------------------------------------------------
# Invalid structures
# --------------------------------------------------------------------------------------
def test_invalid_structure_analysis_returns_structured_failure_not_500(client):
    bad = {
        "name": "Broken truss",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}],
        "members": [{"id": 1, "nodes": [1, 99]}],
        "supports": [{"id": 1, "node": 1, "type": "pin"}],
        "loads": [],
    }
    response = client.post("/api/analyze", json={"structure": bad})
    assert response.status_code == 200
    data = response.json()
    assert data["ok"] is False
    assert data["status"] == "invalid"
    assert data["solution"] is None
    assert data["verification"] is None
    assert data["validation"]["valid"] is False
    codes = {issue["code"] for issue in data["validation"]["errors"]}
    assert "MEMBER_INVALID_NODE" in codes
    assert data["counts"]["members"] == 0  # the only member was invalid, so no valid member remains
    assert isinstance(data["message"], str) and data["message"].startswith("The structure cannot be analysed")

    # /api/validate reports the same issues without solving
    validation = client.post("/api/validate", json={"structure": bad}).json()
    assert validation["valid"] is False
    assert {issue["code"] for issue in validation["errors"]} >= {"MEMBER_INVALID_NODE"}

    # Independent verification refuses to verify an invalid structure
    report = client.post("/api/verify", json={"kind": "structure", "structure": bad}).json()
    assert report["verified"] is False
    assert report["status"] == "invalid"
    assert report["checks"] == []


def test_invalid_structure_cases_via_api_never_claim_success(client):
    base = structure_payload_from_dict()
    cases = []
    # Load on a non-existent node
    case = json.loads(json.dumps(base))
    case["loads"][0]["node"] = 42
    cases.append((case, "LOAD_INVALID_NODE"))
    # Negative load magnitude
    case = json.loads(json.dumps(base))
    case["loads"][0]["magnitude"] = -5
    cases.append((case, "NEGATIVE_LOAD_MAGNITUDE"))
    # No supports
    case = json.loads(json.dumps(base))
    case["supports"] = []
    cases.append((case, "NO_SUPPORTS"))
    # Zero-length member (node 2 coincides with node 1)
    case = json.loads(json.dumps(base))
    case["nodes"][1]["x"], case["nodes"][1]["y"] = 0, 0
    cases.append((case, "MEMBER_ZERO_LENGTH"))

    for structure, expected_code in cases:
        data = client.post("/api/analyze", json={"structure": structure}).json()
        assert data["status"] == "invalid"
        assert data["ok"] is False
        assert data["verification"] is None
        assert data["solution"] is None
        codes = {issue["code"] for issue in data["validation"]["errors"]}
        assert expected_code in codes


def structure_payload_from_dict() -> dict:
    return {
        "id": "t",
        "name": "Test",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}, {"id": 3, "x": 2, "y": 3}],
        "members": [{"id": 1, "nodes": [1, 2]}, {"id": 2, "nodes": [1, 3]}, {"id": 3, "nodes": [2, 3]}],
        "supports": [{"id": 1, "node": 1, "type": "pin"}, {"id": 2, "node": 2, "type": "roller", "axis": "y"}],
        "loads": [{"id": 1, "node": 3, "magnitude": 10, "angle_deg": -90}],
    }


def test_pydantic_validation_errors_use_the_same_envelope(client):
    # x coordinate is a string → request validation error
    bad = {"structure": {"nodes": [{"id": 1, "x": "abc", "y": 0}]}}
    response = client.post("/api/analyze", json=bad)
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "VALIDATION_ERROR"
    assert detail["message"].startswith("Request validation failed")
    assert detail["details"]["errors"]
    first = detail["details"]["errors"][0]
    assert "x" in first["field"]
    assert first["loc"][:2] == ["body", "structure"]

    # Missing required member field
    missing = client.post("/api/analyze", json={"structure": {"nodes": [], "members": [{"id": 1}]}})
    assert missing.status_code == 422
    assert missing.json()["detail"]["code"] == "VALIDATION_ERROR"

    # Unknown support type
    unknown_support = client.post(
        "/api/analyze",
        json={"structure": {"nodes": [], "supports": [{"node": 1, "type": "fixed"}]}},
    )
    assert unknown_support.status_code == 422
    assert unknown_support.json()["detail"]["code"] == "VALIDATION_ERROR"

    # Tolerance out of range
    bad_tol = client.post("/api/analyze", json={"structure": structure_payload_from_dict(), "tol": 2})
    assert bad_tol.status_code == 422
    assert bad_tol.json()["detail"]["code"] == "VALIDATION_ERROR"


# --------------------------------------------------------------------------------------
# Project persistence — POST / GET / PUT / DELETE /api/structures
# --------------------------------------------------------------------------------------
def _saved_payload(name: str = "Saved triangle") -> dict:
    payload = structure_payload_from_dict()
    payload.pop("id")
    payload["name"] = name
    payload["category"] = "User project"
    payload["description"] = "Round-trip test"
    return payload


def test_structure_crud_round_trip(client, store):
    # Create with an explicit id
    create = _saved_payload()
    create["id"] = "my-truss"
    response = client.post("/api/structures", json=create)
    assert response.status_code == 201
    record = response.json()
    assert record["id"] == "my-truss"
    assert record["name"] == "Saved triangle"
    assert record["createdAt"] and record["updatedAt"]
    assert len(record["members"]) == 3

    # Duplicate id → 409
    duplicate = client.post("/api/structures", json=create)
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"]["code"] == "STRUCTURE_EXISTS"

    # List returns summaries, newest first
    listing = client.get("/api/structures")
    assert listing.status_code == 200
    data = listing.json()
    assert data["count"] == 1
    summary = data["structures"][0]
    assert summary["id"] == "my-truss"
    assert summary["node_count"] == 3 and summary["member_count"] == 3
    assert summary["support_count"] == 2 and summary["load_count"] == 1
    assert "nodes" not in summary  # summaries stay compact

    # Read the full record
    fetched = client.get("/api/structures/my-truss")
    assert fetched.status_code == 200
    assert fetched.json()["nodes"] == record["nodes"]

    # Update keeps createdAt and changes updatedAt
    update = _saved_payload("Renamed triangle")
    update["loads"][0]["magnitude"] = 20
    updated = client.put("/api/structures/my-truss", json=update)
    assert updated.status_code == 200
    updated_record = updated.json()
    assert updated_record["id"] == "my-truss"
    assert updated_record["name"] == "Renamed triangle"
    assert updated_record["createdAt"] == record["createdAt"]
    assert updated_record["updatedAt"] >= record["updatedAt"]
    assert updated_record["loads"][0]["magnitude"] == 20

    # Analyse directly from the store (query tolerances validated)
    analysed = client.post("/api/structures/my-truss/analyze")
    assert analysed.status_code == 200
    analysis = analysed.json()
    assert analysis["status"] == "determinate"
    assert analysis["verification"]["verified"] is True
    # Doubling the apex load doubles the reactions and member forces (linearity)
    assert {r["symbol"]: r["value"] for r in analysis["reactions"]} == pytest.approx({"R1x": 0.0, "R1y": 10.0, "R2y": 10.0}, abs=1e-9)
    bad_tol = client.post("/api/structures/my-truss/analyze", params={"tol": 0})
    assert bad_tol.status_code == 422
    assert bad_tol.json()["detail"]["code"] == "INVALID_TOLERANCE"

    # Delete, then confirm 404 on every access path
    deleted = client.delete("/api/structures/my-truss")
    assert deleted.status_code == 200
    assert deleted.json() == {"deleted": True, "id": "my-truss"}
    for method, path in (("get", "/api/structures/my-truss"), ("delete", "/api/structures/my-truss"), ("post", "/api/structures/my-truss/analyze")):
        missing = getattr(client, method)(path)
        assert missing.status_code == 404
        assert missing.json()["detail"]["code"] == "STRUCTURE_NOT_FOUND"
    missing_put = client.put("/api/structures/my-truss", json=_saved_payload())
    assert missing_put.status_code == 404
    assert missing_put.json()["detail"]["code"] == "STRUCTURE_NOT_FOUND"
    assert client.get("/api/structures").json()["count"] == 0


def test_generated_structure_ids_and_defaults_are_filled_in(client, store):
    # No id, no member/support/load ids, no EA, no roller axis
    payload = {
        "name": "Auto ids",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}, {"id": 3, "x": 2, "y": 3}],
        "members": [{"nodes": [1, 2]}, {"nodes": [1, 3]}, {"nodes": [2, 3]}],
        "supports": [{"node": 1, "type": "pin"}, {"node": 2, "type": "roller"}],
        "loads": [{"node": 3, "magnitude": 10, "angle_deg": -90}],
    }
    response = client.post("/api/structures", json=payload)
    assert response.status_code == 201
    record = response.json()
    assert len(record["id"]) == 12 and record["id"].isalnum()
    assert [m["id"] for m in record["members"]] == [1, 2, 3]
    assert all(m["EA"] == 20000.0 for m in record["members"])
    assert [s["id"] for s in record["supports"]] == [1, 2]
    assert record["supports"][1]["axis"] == "y"
    assert [l["id"] for l in record["loads"]] == [1]

    # The normalised record analyses without any further processing
    analysed = client.post(f"/api/structures/{record['id']}/analyze").json()
    assert analysed["status"] == "determinate"
    assert analysed["verification"]["verified"] is True

    # It survives a fresh store instance reading the same JSON file (on-disk persistence)
    reloaded = StructureStore(store.path)
    assert reloaded.count() == 1
    assert reloaded.get(record["id"])["name"] == "Auto ids"
    on_disk = json.loads(store.path.read_text(encoding="utf-8"))
    assert on_disk["version"] == 1
    assert on_disk["structures"][0]["id"] == record["id"]


def test_store_rejects_path_hostile_ids_and_recovers_from_corrupt_file(client, store):
    payload = _saved_payload("Bad id")
    for bad_id in ("has/slash", "back\\slash", "line\nbreak", "x" * 65):
        payload["id"] = bad_id
        response = client.post("/api/structures", json=payload)
        assert response.status_code == 422
        assert response.json()["detail"]["code"] == "INVALID_STRUCTURE_ID"

    # A corrupt JSON file is moved aside, not silently overwritten; the store starts empty.
    store.path.parent.mkdir(parents=True, exist_ok=True)
    store.path.write_text("{ this is not json", encoding="utf-8")
    assert client.get("/api/structures").json()["count"] == 0
    assert store.path.with_suffix(store.path.suffix + ".corrupt").exists()
    created = client.post("/api/structures", json=_saved_payload("After corruption"))
    assert created.status_code == 201
    assert client.get("/api/structures").json()["count"] == 1


# --------------------------------------------------------------------------------------
# Independent verification endpoint
# --------------------------------------------------------------------------------------
A3 = [[2.0, 1.0, -1.0], [-3.0, -1.0, 2.0], [-2.0, 1.0, 2.0]]
B3 = [8.0, -11.0, -3.0]


def test_verify_solution_passes_for_correct_x_and_fails_for_wrong_x(client):
    good = client.post("/api/verify", json={"kind": "solution", "A": A3, "b": B3, "x": [2, 3, -1]})
    assert good.status_code == 200
    data = good.json()
    assert data["verified"] is True and data["status"] == "verified"
    assert data["residual_norm_inf"] < 1e-12
    assert all(check["passed"] for check in data["checks"])

    bad = client.post("/api/verify", json={"kind": "solution", "A": A3, "b": B3, "x": [2, 3, 0]})
    assert bad.status_code == 200
    data = bad.json()
    assert data["verified"] is False and data["status"] == "failed"
    assert data["residual_norm_inf"] == pytest.approx(2.0, abs=1e-9)  # third equation off by 2
    failed = [check["name"] for check in data["checks"] if not check["passed"]]
    assert "Residual ‖Ax − b‖∞" in failed
    assert "Agreement with NumPy solution" in failed
    assert "Verification FAILED" in data["message"]


def test_verify_solution_missing_fields_returns_structured_errors(client):
    missing = client.post("/api/verify", json={"kind": "solution", "A": A3, "b": B3})
    assert missing.status_code == 422
    assert missing.json()["detail"]["code"] == "MISSING_FIELD"
    assert missing.json()["detail"]["details"]["field"] == "x"

    bad_kind = client.post("/api/verify", json={"kind": "nonsense"})
    assert bad_kind.status_code == 422
    assert bad_kind.json()["detail"]["code"] == "VALIDATION_ERROR"


def test_verify_eigenpair_and_zero_vector(client):
    good = client.post(
        "/api/verify",
        json={"kind": "eigenpair", "matrix": [[2, 1], [1, 2]], "eigenvalue": {"re": 3, "im": 0}, "vector": [1, 1]},
    )
    assert good.status_code == 200
    data = good.json()
    assert data["verified"] is True
    assert data["residual_norm_2"] < 1e-12
    assert data["checks"][0]["name"] == "Av = λv"

    wrong_value = client.post(
        "/api/verify",
        json={"kind": "eigenpair", "matrix": [[2, 1], [1, 2]], "eigenvalue": {"re": 4, "im": 0}, "vector": [1, 1]},
    ).json()
    assert wrong_value["verified"] is False
    assert wrong_value["status"] == "failed"

    wrong_vector = client.post(
        "/api/verify",
        json={"kind": "eigenpair", "matrix": [[2, 1], [1, 2]], "eigenvalue": {"re": 3, "im": 0}, "vector": [1, 0]},
    ).json()
    assert wrong_vector["verified"] is False

    zero = client.post(
        "/api/verify",
        json={"kind": "eigenpair", "matrix": [[2, 1], [1, 2]], "eigenvalue": {"re": 3, "im": 0}, "vector": [0, 0]},
    ).json()
    assert zero["verified"] is False
    assert "zero vector is not an eigenvector" in zero["message"]

    # Complex eigenpair of a rotation: λ = i, v = (−i, 1)
    complex_pair = client.post(
        "/api/verify",
        json={
            "kind": "eigenpair",
            "matrix": [[0, -1], [1, 0]],
            "eigenvalue": {"re": 0, "im": 1},
            "vector": [{"re": 0, "im": 1}, 1],  # A·(i, 1) = (−1, i) = i·(i, 1)
        },
    ).json()
    assert complex_pair["verified"] is True

    wrong_length = client.post(
        "/api/verify",
        json={"kind": "eigenpair", "matrix": [[2, 1], [1, 2]], "eigenvalue": {"re": 3, "im": 0}, "vector": [1, 1, 1]},
    )
    assert wrong_length.status_code == 422
    assert wrong_length.json()["detail"]["code"] == "DIMENSION_MISMATCH"


def test_verify_structure_endpoint_for_stable_unstable_and_indeterminate(client, templates):
    tri = structure_payload(templates["triangle"])
    ok = client.post("/api/verify", json={"kind": "structure", "structure": tri}).json()
    assert ok["verified"] is True
    assert ok["structural_status"] == "determinate"
    assert ok["unique"] is True
    assert ok["residual_inf"] < 1e-10
    assert ok["joint_residual_max"] < 1e-10

    mech = structure_payload(templates["four-bar-mechanism"])
    unstable = client.post("/api/verify", json={"kind": "structure", "structure": mech}).json()
    # Equilibrium checks pass, but the structural status is honestly reported as unstable.
    assert unstable["verified"] is True
    assert unstable["structural_status"] == "unstable"
    assert "unstable" in unstable["classification"]["status"]
    assert any("mechanism" in warning.lower() for warning in unstable["warnings"])

    braced = structure_payload(templates["braced-square"])
    indeterminate = client.post("/api/verify", json={"kind": "structure", "structure": braced}).json()
    assert indeterminate["verified"] is True
    assert indeterminate["structural_status"] == "indeterminate"
    assert indeterminate["unique"] is False

    missing = client.post("/api/verify", json={"kind": "structure"})
    assert missing.status_code == 422
    assert missing.json()["detail"]["code"] == "MISSING_FIELD"


def test_verify_eigen_and_svd_kinds(client):
    eigen = client.post("/api/verify", json={"kind": "eigen", "matrix": [[2, 1], [1, 2]]}).json()
    assert eigen["verified"] is True
    assert eigen["status"] == "verified"
    assert eigen["report"]["diagonalizable"] is True
    assert all(check["passed"] for check in eigen["checks"])

    defective = client.post("/api/verify", json={"kind": "eigen", "matrix": [[1, 2], [0, 1]]}).json()
    # Eigenpairs and invariants are verified; the report still states it is not diagonalizable.
    assert defective["report"]["diagonalizable"] is False
    assert defective["verified"] is True

    svd = client.post("/api/verify", json={"kind": "svd", "matrix": [[1, 2], [2, 4]]}).json()
    assert svd["verified"] is True
    assert svd["rank"] == 1
    assert svd["singular_values"] == pytest.approx([5.0, 0.0], abs=1e-9)

    missing = client.post("/api/verify", json={"kind": "svd"})
    assert missing.status_code == 422
    assert missing.json()["detail"]["code"] == "MISSING_FIELD"


def test_unknown_route_and_wrong_method_are_handled_by_fastapi(client):
    assert client.get("/api/does-not-exist").status_code == 404
    assert client.get("/api/analyze").status_code == 405
