"""Shared fixtures for the backend test-suite.

The tests exercise the real FastAPI application (through ``TestClient``) and
the mathematical engine directly.  Every test gets an isolated temporary
project store so that no file in ``backend/data`` is touched.
"""

from __future__ import annotations

import copy
import sys
import warnings
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

warnings.filterwarnings("ignore", message=".*httpx.*", category=DeprecationWarning)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.services.store import StructureStore  # noqa: E402


@pytest.fixture()
def store(tmp_path: Path) -> StructureStore:
    return StructureStore(tmp_path / "data" / "structures.json")


@pytest.fixture()
def client(store: StructureStore) -> TestClient:
    app = create_app(store)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def templates(client: TestClient) -> dict[str, dict]:
    """All built-in templates keyed by id (with ``teaching_notes`` removed for API payloads)."""
    response = client.get("/api/templates")
    assert response.status_code == 200
    result: dict[str, dict] = {}
    for template in response.json()["templates"]:
        result[template["id"]] = template
    return result


def structure_payload(template: dict) -> dict:
    """Strip UI-only template fields so that the payload validates as a structure."""
    return copy.deepcopy({key: value for key, value in template.items() if key in {"id", "name", "description", "category", "nodes", "members", "supports", "loads"}})
