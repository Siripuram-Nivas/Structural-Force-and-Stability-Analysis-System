"""End-to-end verification of STRUCTURA against a live FastAPI backend.

This script starts ``uvicorn app.main:app`` on a spare port, POSTs a fixed set of
syllabus-scope payloads (vectors, matrices, linear systems via Gaussian elimination
and LU decomposition, linear transformations, eigenvalues/eigenvectors), and checks
every result by substituting it back into the original problem — a residual test,
never a guess.  It prints one PASS/FAIL line per check and exits non-zero if any
check fails.

Syllabus scope covered:
  Module 1 & 2 — vectors / forces
  Module 3 & 4 — matrices (RREF, rank, inverse)
  Module 5 — linear equations: Gaussian elimination, LU decomposition
  Module 4 — linear transformations
  Module 6 — eigenvalues & eigenvectors

Run from the project root:

    python scripts/run_e2e.py

Prerequisites: backend dependencies installed (see backend/requirements.txt).
No running server is required — this script launches and tears down its own.
"""

from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
PORT = 8173
BASE = f"http://127.0.0.1:{PORT}/api"

results: list[tuple[str, bool, str]] = []


def near(a: float, b: float, tol: float = 1e-8) -> bool:
    return abs(float(a) - float(b)) <= tol


def post(path: str, payload: dict, timeout: float = 25.0):
    data = json.dumps(payload).encode()
    req = urllib.request.Request(
        BASE + path, data=data, headers={"Content-Type": "application/json"}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read())


def get(path: str, timeout: float = 15.0):
    with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
        return r.status, json.loads(r.read())


def check(name: str, fn) -> None:
    try:
        detail = fn()
        results.append((name, True, detail if detail else "ok"))
    except AssertionError as exc:
        results.append((name, False, str(exc) or "assertion failed"))
    except Exception as exc:  # report everything, keep going
        results.append((name, False, f"{type(exc).__name__}: {exc}"))


# -------------------------------------------------------------------------------------- helpers
def residual_ok(A, x, b, tol: float = 1e-8) -> float:
    """‖Ax − b‖∞ computed straight from the original numbers — the only test that matters."""
    import numpy as np

    r = np.asarray(A, dtype=float) @ np.asarray(x, dtype=float) - np.asarray(b, dtype=float)
    return float(np.max(np.abs(r))) if r.size else 0.0


# -------------------------------------------------------------------------------------- module 1/2 — vectors & forces
def vectors_forces() -> str:
    body = {
        "loads": [
            {"node": 1, "magnitude": 10.0, "angle_deg": 0.0},
            {"node": 2, "magnitude": 10.0, "angle_deg": 90.0},
        ],
        "vectors": [
            {"fx": 3.0, "fy": 4.0, "fz": 0.0},
            {"fx": 6.0, "fy": 8.0, "fz": 0.0},
            {"fx": 1.0, "fy": 0.0, "fz": 0.0},
        ],
    }
    code, data = post("/forces", body)
    assert code == 200, f"HTTP {code}: {data}"
    assert data["verification"]["verified"] is True, "force verification did not pass"
    r = data["loads_resultant"]
    assert near(r["fx"], 10.0) and near(r["fy"], 10.0), f"resultant {r}"
    assert near(r["magnitude"], (10.0**2 + 10.0**2) ** 0.5, 1e-9)
    ds = data["direction_space"]
    assert ds["rank"] == 2, f"two non-parallel directions should span R^2, got rank {ds['rank']}"
    return f"resultant = ({r['fx']}, {r['fy']}), |R| = {r['magnitude']:.4f}, span rank = {ds['rank']}"


# -------------------------------------------------------------------------------------- module 3/4 — matrices
def matrices_module() -> str:
    A = [[1.0, 2.0], [3.0, 4.0]]
    body = {"A": A, "tol": 1e-9}
    code, data = post("/matrix/analyze", body)
    assert code == 200, f"HTTP {code}: {data}"
    props = data["properties"]
    assert props["rank"] == 2, f"rank {props['rank']}"
    assert props["invertible"] is True
    assert near(props["determinant"], -2.0, 1e-9), f"det {props['determinant']}"
    inv = data.get("inverse_by_adjoint")
    assert inv and inv["verified"] is True, "inverse not verified"
    assert near(inv["identity_residual"], 0.0, 1e-12), f"A·A⁻¹ residual {inv['identity_residual']}"
    # Residual check of the reported inverse against the ORIGINAL matrix.
    import numpy as np

    Ainv = np.array(inv["inverse"], dtype=float)
    res = float(np.max(np.abs(np.array(A, dtype=float) @ Ainv - np.eye(2))))
    assert res < 1e-12, f"inverse residual {res}"
    return f"rank {props['rank']}, det {props['determinant']:g}, A·A⁻¹ residual {res:.2e}"


# -------------------------------------------------------------------------------------- module 5 — gaussian elimination
def gaussian_module() -> str:
    A = [[2.0, 1.0, -1.0], [-3.0, -1.0, 2.0], [-2.0, 1.0, 2.0]]
    b = [8.0, -11.0, -3.0]
    code, data = post("/solve/gaussian", {"A": A, "b": b})
    assert code == 200, f"HTTP {code}: {data}"
    assert data["status"] == "unique" and data["unique"] is True, f"status {data['status']}"
    assert data["verification"]["verified"] is True, "gaussian verification failed"
    # Residual is the authority: substitute the reported solution back into A x = b.
    res = residual_ok(A, data["solution"], b)
    assert res < 1e-10, f"gaussian residual {res}"
    assert data["algorithm"]["name"].lower().startswith("gaussian"), "not Gaussian elimination"
    assert len(data["steps"]) >= 1 and len(data["back_substitution"]) == 3
    return f"x = {[round(v, 6) for v in data['solution']]}, ‖Ax−b‖∞ = {res:.2e}, steps = {len(data['steps'])}"


# -------------------------------------------------------------------------------------- module 5 — LU decomposition
def lu_module() -> str:
    A = [[4.0, 3.0], [6.0, 3.0]]
    b = [10.0, 12.0]
    code, data = post("/solve/lu", {"A": A, "b": b})
    assert code == 200, f"HTTP {code}: {data}"
    assert data["status"] == "unique" and data["verified"] is True
    P = np_matrix(data["P"])
    L = np_matrix(data["L"])
    U = np_matrix(data["U"])
    # PA = LU is the definition of the factorisation — checked directly, not assumed.
    import numpy as np

    pa_lu = float(np.max(np.abs(P @ np.array(A, dtype=float) - L @ U)))
    assert pa_lu < 1e-8, f"PA = LU residual {pa_lu}"
    assert near(L[0, 0], 1.0) and near(L[1, 1], 1.0) and abs(U[1, 0]) < 1e-12, "L unit lower / U upper"
    # Residual of the solved system — the only acceptance criterion for x.
    res = residual_ok(A, data["solution"], b)
    assert res < 1e-10, f"LU residual {res}"
    assert near(data["solution"][0], 1.0) and near(data["solution"][1], 2.0), f"x {data['solution']}"
    return f"x = {data['solution']}, ‖PA−LU‖∞ = {pa_lu:.2e}, ‖Ax−b‖∞ = {res:.2e}, swaps = {data['swaps']}"


def np_matrix(nested):
    import numpy as np

    return np.array(nested, dtype=float)


# LU rejects a singular matrix — no fabricated factorisation.
def lu_singular_rejected() -> str:
    code, data = post("/solve/lu", {"A": [[1.0, 2.0], [2.0, 4.0]], "b": [1.0, 2.0]})
    assert code == 422, f"expected 422, got {code}"
    assert data.get("detail", {}).get("code") == "SINGULAR_MATRIX", f"unexpected body {data}"
    return "singular matrix → 422 SINGULAR_MATRIX, no LU factorisation fabricated"


# Gaussian detects an inconsistent system — no solution is reported.
def gaussian_inconsistent() -> str:
    code, data = post("/solve/gaussian", {"A": [[1.0, 2.0], [2.0, 4.0]], "b": [1.0, 3.0]})
    assert code == 200
    assert data["status"] == "inconsistent" and data["solution"] is None
    assert data.get("verification") is None
    return "inconsistent system → status inconsistent, solution null, no verification"


# -------------------------------------------------------------------------------------- module 4 — linear transformations
def transformations_module() -> str:
    body = {
        "preset": "rotation",
        "params": {"theta_deg": 30.0},
        "force": {"fx": 10.0, "fy": 0.0},
    }
    code, data = post("/transform", body)
    assert code == 200, f"HTTP {code}: {data}"
    assert data["verification"]["verified"] is True, "transformation verification failed"
    assert data["verification"]["checks"][0]["passed"] is True
    got = data["transformed_vector"]
    import math

    expected = [10.0 * math.cos(math.radians(30.0)), 10.0 * math.sin(math.radians(30.0))]
    assert near(got[0], expected[0], 1e-9) and near(got[1], expected[1], 1e-9), f"T·F = {got}"
    return f"rotation 30° of (10, 0) → ({got[0]:.4f}, {got[1]:.4f}), linearity checked"


# -------------------------------------------------------------------------------------- module 6 — eigenvalues / eigenvectors
def eigenvalues_module() -> str:
    A = [[2.0, 0.0, 0.0], [0.0, 3.0, 1.0], [0.0, 1.0, 3.0]]
    code, data = post("/eigen", {"matrix": A, "include_diagonalization": True, "with_power_iteration": True})
    assert code == 200, f"HTTP {code}: {data}"
    assert data["verification"]["verified"] is True, "eigen verification failed"
    # Every reported eigenpair must satisfy A v = λ v — residual test.
    import numpy as np

    eigen_block = data["eigen"]
    M = np.array(A, dtype=float)
    worst = 0.0
    for row in eigen_block["eigenvalues"]:
        lam = complex(row["value"]["re"], row["value"].get("im", 0.0))
        for vec in row["eigenspace"]["basis"]:
            v = np.array([c["re"] + 1j * c.get("im", 0.0) for c in vec], dtype=complex)
            n = float(np.linalg.norm(v))
            if n == 0:
                continue
            v = v / n
            res = float(np.linalg.norm(M @ v - lam * v))
            worst = max(worst, res)
    assert worst < 1e-7, f"worst eigenpair residual {worst}"
    values = sorted(round(item["value"]["re"], 8) for item in eigen_block["eigenvalues"])
    assert values == [2.0, 4.0], f"distinct values {values}"
    mults = {round(item["value"]["re"], 8): item["algebraic_multiplicity"] for item in eigen_block["eigenvalues"]}
    assert mults.get(2.0) == 2 and mults.get(4.0) == 1, f"multiplicities {mults}"
    return f"{eigen_block['num_distinct_eigenvalues']} distinct eigenvalues (λ=2 mult 2, λ=4 mult 1), diagonalizable = {eigen_block['diagonalizable']}, worst ‖Av−λv‖₂ = {worst:.2e}"


# -------------------------------------------------------------------------------------- run
def main() -> int:
    # Start the backend.
    log_path = ROOT / "scripts" / ".e2e_uvicorn.log"
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT), "--host", "127.0.0.1"],
        cwd=str(BACKEND),
        stdout=log_path.open("w"),
        stderr=subprocess.STDOUT,
    )
    try:
        # Wait for the server to answer.
        ready = False
        for _ in range(40):
            try:
                get("/health")
                ready = True
                break
            except Exception:
                time.sleep(0.25)
        if not ready:
            print("ERROR: backend did not become ready on port", PORT)
            print(log_path.read_text()[-2000:])
            return 1

        checks = [
            ("Module 1/2 — vectors & forces", vectors_forces),
            ("Module 3/4 — matrices (rank, det, inverse)", matrices_module),
            ("Module 5 — Gaussian elimination (manual)", gaussian_module),
            ("Module 5 — Gaussian inconsistent detection", gaussian_inconsistent),
            ("Module 5 — LU decomposition (manual, PA = LU)", lu_module),
            ("Module 5 — LU singular rejection", lu_singular_rejected),
            ("Module 4 — linear transformation", transformations_module),
            ("Module 6 — eigenvalues & eigenvectors", eigenvalues_module),
        ]
        for name, fn in checks:
            check(name, fn)

        print()
        width = max(len(n) for n, _, _ in results)
        failed = 0
        for name, ok, detail in results:
            mark = "PASS" if ok else "FAIL"
            print(f"[{mark}] {name.ljust(width)}  {detail}")
            if not ok:
                failed += 1
        print()
        if failed:
            print(f"{len(results) - failed}/{len(results)} E2E checks passed. {failed} FAILED.")
            return 1
        print(f"All {len(results)} E2E checks passed against the live backend.")
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
