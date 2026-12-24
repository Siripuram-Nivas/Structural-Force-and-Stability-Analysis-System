"""STRUCTURA — FastAPI application entry point.

Run from the ``backend`` directory::

    uvicorn app.main:app --reload --port 8000

Interactive API documentation: http://127.0.0.1:8000/docs
"""

from __future__ import annotations

from typing import Any

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .api.routes import router
from .services.store import StructureStore
from .utils.errors import register_exception_handlers


def _parse_cors_origins(raw: str | None = None) -> list[str]:
    """Parse a comma-separated CORS_ORIGINS env var into a list of origins.

    - Strips surrounding whitespace from each origin.
    - Strips trailing slashes from each origin.
    - Removes any empty entries.
    - If raw is None or empty, returns a default set of development origins.
    """
    if not raw:
        return [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:8000",
        ]
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    if not origins:
        return [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:8000",
        ]
    return origins


DESCRIPTION = """
**STRUCTURA** — Structural Force and Stability Analysis System.

A linear-algebra engineering workbench for 2D pin-jointed trusses:

* model a truss (nodes, members, supports, loads) and solve the joint-equilibrium system ``A X = B``,
* classify it as determinate, indeterminate, unstable, inconsistent or invalid using the rank of ``A`` and ``[A | b]``,
* verify every numerical result against independent residual and NumPy checks, and
* explore all ten syllabus modules: vectors, matrices, RREF, transformations, linear systems (Gaussian, Gauss–Jordan,
  LU, Jacobi, Gauss–Seidel), eigenvalues, polynomial roots & Vieta, equation formation/transformation, reciprocal
  equations and the SVD.

All errors are returned as ``{"detail": {"code", "message", "details"}}`` with HTTP 422 (or 404 / 409 for projects).
"""


def create_app(store: StructureStore | None = None) -> FastAPI:
    """Application factory (tests inject a temporary ``StructureStore``)."""
    app = FastAPI(
        title="STRUCTURA API",
        version=__version__,
        description=DESCRIPTION,
        contact={"name": "STRUCTURA — Linear Algebra Essentials"},
        license_info={"name": "MIT"},
    )
    app.state.store = store if store is not None else StructureStore()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_parse_cors_origins(os.environ.get("CORS_ORIGINS")),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(router, prefix="/api")

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, Any]:
        return {
            "service": "STRUCTURA API",
            "version": __version__,
            "docs": "/docs",
            "health": "/api/health",
            "openapi": "/openapi.json",
        }

    return app


app = create_app()
