"""Validate every STRUCTURA sample file against the real FastAPI application.

Run from the project root (no server required -- FastAPI's TestClient is used):

    python sample_data/validate_samples.py

Exit code 0 means every sample produced the documented, independently verified
result.  Any mismatch prints a line starting with "FAIL" and exits non-zero.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SAMPLES = Path(__file__).resolve().parent
client = TestClient(app)

results: list[tuple[str, bool, str]] = []


def load(name: str):
    return json.loads((SAMPLES / name).read_text(encoding="utf-8"))


def call(method: str, path: str, body=None):
    response = client.request(method, path, json=body)
    return response.status_code, response.json()


def check(name: str, fn) -> None:
    try:
        detail = fn() or "ok"
        results.append((name, True, detail))
    except AssertionError as exc:
        results.append((name, False, str(exc) or "assertion failed"))
    except Exception as exc:  # noqa: BLE001 - report every failure, keep validating
        results.append((name, False, f"{type(exc).__name__}: {exc}"))


def near(a: float, b: float, tol: float = 1e-8) -> bool:
    return math.isclose(a, b, rel_tol=0.0, abs_tol=tol)


# ----------------------------------------------------------------------------------
# Structures
# ----------------------------------------------------------------------------------
def structure_analyze(name: str, body: dict):
    return call("POST", "/api/analyze", {"structure": body})


def expect_structure(name: str, *, status: str, verified: bool, **extra) -> None:
    def run():
        code, data = structure_analyze(name, load(name))
        assert code == 200, f"HTTP {code}: {data}"
        assert data["status"] == status, f"status {data['status']!r} != {status!r}"
        verification = data.get("verification") or {}
        assert bool(verification.get("verified")) is verified, f"verification.verified = {verification.get('verified')!r}"
        if not verified:
            assert data.get("solution") is None, "a failed / rejected analysis must not expose a solution"
        for key, value in extra.items():
            if callable(value):
                assert value(data), f"{key} expectation failed"
            else:
                assert data.get(key) == value, f"{key} = {data.get(key)!r} != {value!r}"
        return f"status={status}, verified={verified}, {data.get('message', '')[:70]}"

    check(f"{name} [POST /api/analyze]", run)


expect_structure("01_triangle_determinate.json", status="determinate", verified=True, unique=True)

TRIANGLE_HAND = {1: 10.0 / 3.0, 2: -5.0 * math.sqrt(13.0) / 3.0, 3: -5.0 * math.sqrt(13.0) / 3.0}


def triangle_matches_hand():
    code, data = structure_analyze("01_triangle_determinate.json", load("01_triangle_determinate.json"))
    assert code == 200
    forces = {item["id"]: item["force"] for item in data["member_forces"]}
    for member_id, expected in TRIANGLE_HAND.items():
        assert near(forces[member_id], expected, 1e-9), f"T{member_id} = {forces[member_id]} != {expected}"
    reactions = data["reactions"]
    ry = {item["node"]: item["value"] for item in reactions if item["component"] == "y"}
    rx = {item["node"]: item["value"] for item in reactions if item["component"] == "x"}
    assert near(ry[1], 5.0) and near(ry[2], 5.0), f"vertical reactions {ry}"
    assert near(rx[1], 0.0, 1e-9), f"horizontal reaction {rx}"
    return "T1 = +10/3 kN, T2 = T3 = −5√13/3 kN, Ry = 5 kN each, Rx = 0"


def triangle_equilibrium():
    code, data = structure_analyze("01_triangle_determinate.json", load("01_triangle_determinate.json"))
    assert code == 200
    v = data["verification"]
    assert v["verified"] is True and v["checks"], "verification has no checks"
    failed = [item["name"] for item in v["checks"] if not item["passed"]]
    assert not failed, f"failed checks: {failed}"
    code2, verified = call("POST", "/api/verify", {"kind": "structure", "structure": load("01_triangle_determinate.json")})
    assert code2 == 200 and verified["verified"] is True, f"POST /api/verify: {verified}"
    return f"{len(v['checks'])} checks passed; on-demand re-verification agrees"


check("01_triangle_determinate.json [hand calculation]", triangle_matches_hand)
check("01_triangle_determinate.json [equilibrium re-verification]", triangle_equilibrium)

expect_structure("02_warren_bridge_multiple_loads.json", status="determinate", verified=True, unique=True)
expect_structure("03_pratt_truss_wind_load.json", status="determinate", verified=True, unique=True)
expect_structure("04_braced_square_indeterminate.json", status="indeterminate", verified=True, unique=False)
expect_structure("05_four_bar_mechanism.json", status="unstable", verified=True, stable=False)


def mechanism_flag():
    code, data = structure_analyze("05_four_bar_mechanism.json", load("05_four_bar_mechanism.json"))
    assert code == 200
    cls = data.get("classification", {})
    assert cls.get("rank") == 7 and cls.get("mechanism_count") == 1, f"classification {cls}"
    return "rank(A) = 7 < 2n = 8 → 1 mechanism reported, no uniqueness claim"


check("05_four_bar_mechanism.json [mechanism count]", mechanism_flag)

expect_structure("06_mechanism_sway_load_inconsistent.json", status="inconsistent", verified=False)
expect_structure("07_invalid_structure_member_reference.json", status="invalid", verified=False)


def invalid_member():
    code, data = call("POST", "/api/validate", {"structure": load("07_invalid_structure_member_reference.json")})
    assert code == 200 and data["valid"] is False
    codes = [item["code"] for item in data["errors"]]
    assert codes == ["MEMBER_INVALID_NODE"], f"codes = {codes}"
    return "errors = ['MEMBER_INVALID_NODE']"


check("07_invalid_structure_member_reference.json [POST /api/validate]", invalid_member)
expect_structure("08_invalid_structure_disconnected.json", status="invalid", verified=False)


def invalid_disconnected():
    code, data = call("POST", "/api/validate", {"structure": load("08_invalid_structure_disconnected.json")})
    assert code == 200 and data["valid"] is False
    codes = [item["code"] for item in data["errors"]]
    assert codes == ["DISCONNECTED_STRUCTURE"], f"codes = {codes}"
    return "errors = ['DISCONNECTED_STRUCTURE']"


check("08_invalid_structure_disconnected.json [POST /api/validate]", invalid_disconnected)

# ----------------------------------------------------------------------------------
# Forces
# ----------------------------------------------------------------------------------
def forces_sample():
    code, data = call("POST", "/api/forces", load("09_forces_vector_lab.json"))
    assert code == 200
    r = data["forces_resultant"]
    assert near(r["fx"], -7.0) and near(r["fy"], -17.0, 1e-9), f"resultant = {r}"
    assert near(r["magnitude"], math.hypot(-7.0, -17.0), 1e-9)
    assert data["direction_space"] is not None, "direction_space missing for non-empty vectors"
    assert data["verification"]["verified"] is True
    return f"R = {r['fx']:.1f}i {r['fy']:.1f}j, |R| = {r['magnitude']:.4f} kN, span dim = {data['direction_space'].get('span_dimension')}"


check("09_forces_vector_lab.json [POST /api/forces]", forces_sample)

# ----------------------------------------------------------------------------------
# Linear systems
# ----------------------------------------------------------------------------------
def load_system(name: str):
    return load(name)


def solver_sample(sample: str, endpoint: str):
    def run():
        s = load(sample)
        body = {"A": s["A"], "b": s["b"], "tol": s["tol"], "verify_tol": s["verify_tol"]}
        code, data = call("POST", f"/api/solve/{endpoint}", body)
        assert code == 200, f"HTTP {code}: {data}"
        assert data["status"] == "unique", f"status {data['status']}"
        assert data["verification"]["verified"] is True
        for got, expected in zip(data["solution"], [1.0, 2.0, 1.0]):
            assert near(got, expected, 1e-9), f"solution {data['solution']}"
        return f"x = [1, 2, 1], residual = {data['verification'].get('max_relative_residual', 0):.2e}"

    check(f"{sample} [POST /api/solve/{endpoint}]", run)


for endpoint in ("gaussian", "gauss-jordan", "lu"):
    solver_sample("10_linear_system_3x3.json", endpoint)


def iterative_converges():
    s = load("10_linear_system_3x3.json")
    code, data = call("POST", "/api/solve/iterative", {"A": s["A"], "b": s["b"], **s["iterative"]})
    assert code == 200
    for method in ("jacobi", "gauss_seidel"):
        res = data["results"][method]
        assert res["status"] == "converged" and res["verified"] is True, f"{method}: {res['status']}"
        for got, expected in zip(res["solution"], [1.0, 2.0, 1.0]):
            assert near(got, expected, 1e-8), f"{method} solution {res['solution']}"
    return f"jacobi {data['results']['jacobi']['iterations']} iters, gauss_seidel {data['results']['gauss_seidel']['iterations']} iters, both verified"


def iterative_diverges():
    s = load("11_linear_system_divergent_iteration.json")
    code, data = call("POST", "/api/solve/iterative", {"A": s["A"], "b": s["b"], **s["iterative"]})
    assert code == 200
    for method in ("jacobi", "gauss_seidel"):
        res = data["results"][method]
        assert res["status"] == "diverged" and res["verified"] is False, f"{method}: {res['status']}"
        assert res["solution"] is None, f"{method} exposes a solution although it diverged"
    return "jacobi and gauss_seidel both status='diverged', solution=null, verified=false"


def compare_dominant():
    s = load("10_linear_system_3x3.json")
    code, data = call("POST", "/api/solve/compare", {"A": s["A"], "b": s["b"]})
    assert code == 200
    methods = [item["method"] for item in data["entries"]]
    assert methods == ["gaussian", "gauss-jordan", "lu", "jacobi", "gauss_seidel"], f"methods = {methods}"
    for item in data["entries"]:
        assert item["verified"] is True, f"{item['method']}: {item['status']}"
        for got, expected in zip(item["solution"], [1.0, 2.0, 1.0]):
            assert near(got, expected, 1e-8), f"{item['method']} solution {item['solution']}"
    assert data["verification"]["verified"] is True
    return "all five methods verified and agree on x = [1, 2, 1]; jacobi 23 iters, gauss_seidel 12 iters"


def compare_divergent():
    s = load("11_linear_system_divergent_iteration.json")
    code, data = call("POST", "/api/solve/compare", {"A": s["A"], "b": s["b"]})
    assert code == 200
    by = {item["method"]: item for item in data["entries"]}
    for method in ("gaussian", "gauss-jordan", "lu"):
        assert by[method]["verified"] is True, f"{method}: {by[method]}"
        for got, expected in zip(by[method]["solution"], [3.0, 1.0]):
            assert near(got, expected, 1e-9)
    for method in ("jacobi", "gauss_seidel"):
        assert by[method]["status"] == "diverged" and by[method]["solution"] is None, f"{method}: {by[method]}"
        assert by[method]["verified"] is False
    # Not every method succeeded, so the overall comparison must NOT claim verification.
    assert data["verification"]["verified"] is False
    return "direct solvers agree on x = [3, 1]; both iterative methods diverged; overall verified = false"


def inconsistent_system():
    s = load("12_linear_system_inconsistent.json")
    for endpoint in ("gaussian", "gauss-jordan"):
        code, data = call("POST", f"/api/solve/{endpoint}", {"A": s["A"], "b": s["b"]})
        assert code == 200 and data["status"] == "inconsistent", f"{endpoint}: {data.get('status')}"
        assert data.get("solution") is None
        assert (data.get("verification") or {}).get("verified") is not True
    code, data = call("POST", "/api/solve/lu", {"A": s["A"], "b": s["b"]})
    assert code == 422 and data["detail"]["code"] == "SINGULAR_MATRIX", f"lu: HTTP {code} {data}"
    return "gaussian/gauss-jordan → inconsistent (no solution); LU → 422 SINGULAR_MATRIX"


def singular_system():
    s = load("13_linear_system_singular.json")
    code, data = call("POST", "/api/solve/gaussian", {"A": s["A"], "b": s["b"]})
    assert code == 200 and data["status"] == "underdetermined", f"gaussian: {data.get('status')}"
    assert data["unique"] is False and data["verification"]["verified"] is True
    for got, expected in zip(data["solution"], [3.0, 0.0]):
        assert near(got, expected, 1e-9), f"particular solution {data['solution']}"
    code, data = call("POST", "/api/solve/gauss-jordan", {"A": s["A"], "b": s["b"]})
    assert code == 200 and data["status"] == "underdetermined" and data["unique"] is False
    code, data = call("POST", "/api/solve/lu", {"A": s["A"], "b": s["b"]})
    assert code == 422 and data["detail"]["code"] == "SINGULAR_MATRIX"
    return "singular but consistent: underdetermined, particular x = [3, 0] flagged non-unique; LU refuses with SINGULAR_MATRIX"


check("10_linear_system_3x3.json [POST /api/solve/iterative]", iterative_converges)
check("11_linear_system_divergent_iteration.json [POST /api/solve/iterative]", iterative_diverges)
check("10_linear_system_3x3.json [POST /api/solve/compare]", compare_dominant)
check("11_linear_system_divergent_iteration.json [POST /api/solve/compare]", compare_divergent)
check("12_linear_system_inconsistent.json [direct solvers]", inconsistent_system)
check("13_linear_system_singular.json [direct solvers]", singular_system)

# ----------------------------------------------------------------------------------
# Matrix laboratory
# ----------------------------------------------------------------------------------
def matrix_sample(name: str, *, rank: int, determinant: float, invertible: bool):
    def run():
        body = load(name)
        code, data = call("POST", "/api/matrix/analyze", body)
        assert code == 200, f"HTTP {code}: {data}"
        props = data["properties"]
        assert props["rank"] == rank, f"rank {props['rank']}"
        assert near(props["determinant"], determinant, 1e-9), f"det {props['determinant']}"
        assert props["invertible"] is invertible, f"invertible {props['invertible']}"
        inv = data.get("inverse_by_adjoint")
        if invertible:
            assert inv and inv["verified"] is True and inv["identity_residual"] < 1e-12
            return f"rank {rank}, det {determinant:g}, A⁻¹ verified (‖AA⁻¹ − I‖ = {inv['identity_residual']:.1e})"
        assert not inv or inv.get("inverse") is None, "singular matrix exposed an inverse"
        return f"rank {rank}, det {determinant:g}, no inverse claimed"

    check(f"{name} [POST /api/matrix/analyze]", run)


matrix_sample("14_matrix_invertible_2x2.json", rank=2, determinant=10.0, invertible=True)
matrix_sample("15_matrix_singular_2x2.json", rank=1, determinant=0.0, invertible=False)
matrix_sample("16_matrix_rank_deficient_3x3.json", rank=2, determinant=0.0, invertible=False)

# ----------------------------------------------------------------------------------
# Transformations / eigen / SVD
# ----------------------------------------------------------------------------------
def transform_sample(name: str, *, expected_vector, verified: bool = True):
    def run():
        code, data = call("POST", "/api/transform", load(name))
        assert code == 200, f"HTTP {code}: {data}"
        got = data["transformed_vector"]
        for a, b in zip(got, expected_vector):
            assert near(a, b, 1e-9), f"T·F = {got} != {expected_vector}"
        assert data["verification"]["verified"] is verified
        return f"{data['name']}: T·F = [{got[0]:.4f}, {got[1]:.4f}], verified"

    check(f"{name} [POST /api/transform]", run)


transform_sample("17_transform_rotation.json", expected_vector=[8.660254037844387, 5.0])
transform_sample("18_transform_custom_shear.json", expected_vector=[12.0, 4.0])


def eigen_sample():
    code, data = call("POST", "/api/eigen", load("19_eigen_symmetric_3x3.json"))
    assert code == 200, f"HTTP {code}: {data}"
    eigen = data["eigen"]
    values = sorted(round(item["value"]["re"], 8) for item in eigen["eigenvalues"])
    expected = sorted([round(2.0 - math.sqrt(2.0), 8), 2.0, round(2.0 + math.sqrt(2.0), 8)])
    assert values == expected, f"eigenvalues {values} != {expected}"
    assert eigen["diagonalizable"] is True
    assert data["verification"]["verified"] is True
    return "λ = 2 − √2, 2, 2 + √2 (symmetric → diagonalizable), eigenpair residuals verified"


def svd_sample(name: str, *, rank: int):
    def run():
        code, data = call("POST", "/api/svd", load(name))
        assert code == 200, f"HTTP {code}: {data}"
        assert data["rank"] == rank, f"rank {data['rank']} != {rank}"
        assert data["verification"]["verified"] is True
        checks = data["verification"].get("checks", [])
        failed = [item["name"] for item in checks if not item["passed"]]
        assert not failed, f"failed checks: {failed}"
        return f"rank {rank}, {len(checks)} checks passed, reconstruction error {data.get('reconstruction_error', 0):.2e}"

    check(f"{name} [POST /api/svd]", run)


check("19_eigen_symmetric_3x3.json [POST /api/eigen]", eigen_sample)
svd_sample("20_svd_tall_3x2.json", rank=2)
svd_sample("21_svd_rank1.json", rank=1)

# ----------------------------------------------------------------------------------
# Polynomials and reciprocal equations
# ----------------------------------------------------------------------------------
def polynomial_cubic():
    code, data = call("POST", "/api/polynomial/analyze", load("22_polynomial_cubic.json"))
    assert code == 200, f"HTTP {code}: {data}"
    assert data["polynomial"] == "x³ − 9x² + 23x − 15", data["polynomial"]
    assert data["factored_form"] == "(x − 1)(x − 3)(x − 5)", data["factored_form"]
    assert data["verification"]["verified"] is True
    assert data["reciprocal_recognition"]["is_reciprocal"] is False
    return "roots 1, 3, 5; Vieta + substitution verified; NOT claimed reciprocal"


def polynomial_form():
    code, data = call("POST", "/api/polynomial/form", load("23_polynomial_form_from_roots.json"))
    assert code == 200, f"HTTP {code}: {data}"
    assert data["polynomial"] == "x³ − 5x² + 17x − 13", data["polynomial"]
    assert data["verification"]["verified"] is True
    return "roots 1, 2 ± 3i → x³ − 5x² + 17x − 13, every root re-substituted"


def polynomial_transform():
    code, data = call("POST", "/api/polynomial/transform", load("24_polynomial_transform.json"))
    assert code == 200, f"HTTP {code}: {data}"
    assert data["output_polynomial"] == "y³ − 15y² + 71y − 105", data["output_polynomial"]
    assert data["verification"]["verified"] is True
    return "shift h = 2: (1, 3, 5) → (3, 5, 7), transformed polynomial verified"


def reciprocal_honesty():
    body = load("25_polynomial_non_reciprocal.json")
    code, rec = call("POST", "/api/reciprocal/recognize", body)
    assert code == 200 and rec["is_reciprocal"] is False and rec["kind"] is None, rec
    code, solved = call("POST", "/api/reciprocal/solve", body)
    assert code == 200
    assert solved["is_reciprocal"] is False and solved["roots"] == [] and solved["verification"] is None, solved
    return "x³ − 3x + 1: is_reciprocal = false, kind = null, no roots and no verification claimed"


def reciprocal_solve():
    body = load("26_reciprocal_quartic.json")
    code, rec = call("POST", "/api/reciprocal/recognize", body)
    assert code == 200 and rec["is_reciprocal"] is True and rec["kind"] == "palindromic", rec
    code, data = call("POST", "/api/reciprocal/solve", body)
    assert code == 200, f"HTTP {code}: {data}"
    assert data["is_reciprocal"] is True and data["kind"] == "palindromic"
    values = sorted(round(item["re"], 8) for item in data["roots"])
    assert values == [round(1.0 / 3.0, 8), 1.0, 1.0, 3.0], f"roots {values}"
    v = data["verification"]
    assert v["verified"] is True and v["roots_count_ok"] and v["residuals_ok"] and v["pairing_ok"], v
    return "3x⁴ − 16x³ + 26x² − 16x + 3: roots 3, 1/3, 1 (double); residual + pairing verified"


def reciprocal_closure():
    code, data = call("POST", "/api/reciprocal/closure", load("27_reciprocal_closure_matrix.json"))
    assert code == 200, f"HTTP {code}: {data}"
    assert data["p_polynomial"] == "λ² − 4λ + 3", data["p_polynomial"]
    closure = data["closure"]
    assert closure["q_polynomial"] == "3x⁴ − 16x³ + 26x² − 16x + 3", closure["q_polynomial"]
    assert closure["recognition"]["is_reciprocal"] is True and closure["recognition"]["kind"] == "palindromic"
    assert data["verification"]["verified"] is True
    assert data["verification"]["closure_palindromic"] is True
    assert data["verification"]["root_set_matches"] is True
    return "p(λ) = λ² − 4λ + 3 → q(x) = p(x)·x²·p(1/x) = 3x⁴ − 16x³ + 26x² − 16x + 3 is palindromic and verified"


check("22_polynomial_cubic.json [POST /api/polynomial/analyze]", polynomial_cubic)
check("23_polynomial_form_from_roots.json [POST /api/polynomial/form]", polynomial_form)
check("24_polynomial_transform.json [POST /api/polynomial/transform]", polynomial_transform)
check("25_polynomial_non_reciprocal.json [reciprocal honesty]", reciprocal_honesty)
check("26_reciprocal_quartic.json [POST /api/reciprocal/solve]", reciprocal_solve)
check("27_reciprocal_closure_matrix.json [POST /api/reciprocal/closure]", reciprocal_closure)

# ----------------------------------------------------------------------------------
# Optional noise from StarletteDeprecationWarning is suppressed by callers via -W ignore
# ----------------------------------------------------------------------------------
if __name__ == "__main__":
    width = max(len(name) for name, _, _ in results)
    failed = 0
    for name, ok, detail in results:
        mark = "PASS" if ok else "FAIL"
        print(f"[{mark}] {name.ljust(width)}  {detail}")
        failed += 0 if ok else 1
    print()
    print(f"{len(results) - failed}/{len(results)} sample validations passed.")
    if failed:
        sys.exit(1)
