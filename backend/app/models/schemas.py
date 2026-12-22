"""Request / response schemas for the STRUCTURA API.

Pydantic is used for *shape and type* validation (required fields, numeric
types, literals).  All mathematical validation — singular nodes, zero-length
members, dimension mismatches, tolerances outside their valid range — is
performed by the engine modules, which raise :class:`MathError` with a stable
machine-readable ``code``.  Both kinds of error are mapped by the API to the
same envelope::

    HTTP 422
    {"detail": {"code": "...", "message": "...", "details": {...}}}
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

__all__ = [
    "Tolerance",
    "VerifyTolerance",
    "NodeModel",
    "MemberModel",
    "SupportModel",
    "LoadModel",
    "StructureInput",
    "StructureUpdate",
    "StructureSummary",
    "StructureRecord",
    "ValidateRequest",
    "AnalyzeRequest",
    "Vector2",
    "Vector3",
    "PolarForce",
    "ForceRequest",
    "GaussianRequest",
    "GaussJordanRequest",
    "LURequest",
    "IterativeRequest",
    "CompareRequest",
    "MatrixRequest",
    "TransformRequest",
    "EigenRequest",
    "SvdRequest",
    "ComplexNumber",
    "VerifyRequest",
    "PolynomialRequest",
    "FormPolynomialRequest",
    "TransformPolynomialRequest",
    "ReciprocalRequest",
    "ReciprocalClosureRequest",
    "HealthResponse",
]

Tolerance = Annotated[FiniteFloat, Field(gt=0, le=1, description="Working tolerance for pivots / ranks (0 < tol ≤ 1).")]
VerifyTolerance = Annotated[FiniteFloat, Field(gt=0, le=1, description="Acceptance tolerance for verification checks.")]


# --------------------------------------------------------------------------------------
# Structure models
# --------------------------------------------------------------------------------------
class NodeModel(BaseModel):
    """A joint of the truss in global coordinates (metres)."""

    model_config = ConfigDict(extra="allow")
    id: int = Field(description="Unique integer node id.")
    x: FiniteFloat = Field(description="Global x coordinate (m).")
    y: FiniteFloat = Field(description="Global y coordinate (m).")
    label: str | None = None


class MemberModel(BaseModel):
    """A pin-jointed axial member connecting two nodes."""

    model_config = ConfigDict(extra="allow")
    id: int | None = Field(default=None, description="Member id; assigned automatically when omitted.")
    nodes: list[int] = Field(description="Exactly two node ids [a, b].")
    EA: FiniteFloat = Field(default=20000.0, description="Axial rigidity EA (kN) used only for the stiffness matrix.")
    label: str | None = None


class SupportModel(BaseModel):
    """A pin (2 reactions) or roller (1 reaction) support."""

    model_config = ConfigDict(extra="allow")
    id: int | None = None
    node: int = Field(description="Node id carrying the support.")
    type: Literal["pin", "roller"]
    axis: Literal["x", "y"] | None = Field(
        default="y",
        description="For rollers: 'y' → vertical reaction, 'x' → horizontal reaction. Ignored for pins.",
    )


class LoadModel(BaseModel):
    """A concentrated force applied at a joint (magnitude in kN, angle in degrees CCW from +x)."""

    model_config = ConfigDict(extra="allow")
    id: int | None = None
    node: int = Field(description="Node id where the force acts.")
    magnitude: FiniteFloat = Field(description="Force magnitude (kN), must be ≥ 0.")
    angle_deg: FiniteFloat = Field(description="Direction angle in degrees, counter-clockwise from +x.")
    label: str | None = None


class StructureInput(BaseModel):
    """A complete 2D pin-jointed truss definition."""

    model_config = ConfigDict(extra="allow")
    id: str | None = None
    name: str = "Untitled structure"
    description: str = ""
    category: str | None = None
    nodes: list[NodeModel] = Field(default_factory=list)
    members: list[MemberModel] = Field(default_factory=list)
    supports: list[SupportModel] = Field(default_factory=list)
    loads: list[LoadModel] = Field(default_factory=list)


class StructureUpdate(StructureInput):
    """Payload for replacing a stored structure (PUT)."""


class StructureSummary(BaseModel):
    id: str
    name: str
    description: str = ""
    category: str | None = None
    node_count: int = 0
    member_count: int = 0
    support_count: int = 0
    load_count: int = 0
    createdAt: str | None = None
    updatedAt: str | None = None


class StructureRecord(StructureInput):
    id: str
    createdAt: str | None = None
    updatedAt: str | None = None


class ValidateRequest(BaseModel):
    structure: StructureInput


class AnalyzeRequest(BaseModel):
    structure: StructureInput
    tol: Tolerance = 1e-9
    verify_tol: VerifyTolerance = 1e-8


# --------------------------------------------------------------------------------------
# Vectors / forces (Module 1 & 2)
# --------------------------------------------------------------------------------------
class Vector2(BaseModel):
    fx: FiniteFloat = 0.0
    fy: FiniteFloat = 0.0


class Vector3(BaseModel):
    fx: FiniteFloat = 0.0
    fy: FiniteFloat = 0.0
    fz: FiniteFloat = 0.0


class PolarForce(BaseModel):
    magnitude: FiniteFloat
    angle_deg: FiniteFloat
    label: str | None = None


class ForceRequest(BaseModel):
    """Decompose forces / loads, compute resultants and describe direction spaces."""

    loads: list[LoadModel] = Field(default_factory=list)
    forces: list[PolarForce] = Field(default_factory=list)
    vectors: list[Vector3] = Field(default_factory=list, description="Component vectors used for the direction-space analysis.")


# --------------------------------------------------------------------------------------
# Linear systems (Module 5)
# --------------------------------------------------------------------------------------
class GaussianRequest(BaseModel):
    A: list[list[FiniteFloat]]
    b: list[FiniteFloat]
    tol: Tolerance = 1e-9
    verify_tol: VerifyTolerance = 1e-8


class GaussJordanRequest(GaussianRequest):
    pass


class LURequest(GaussianRequest):
    pass


class IterativeRequest(GaussianRequest):
    method: Literal["jacobi", "gauss-seidel", "both"] = "both"
    tol: Tolerance = 1e-10
    max_iter: int = Field(default=500, ge=1, le=50_000)
    x0: list[FiniteFloat] | None = None
    normal_equations: bool = Field(
        default=False,
        description="Solve the normal-equations system AᵀA x = Aᵀb (useful for rectangular / non-square A).",
    )


class CompareRequest(BaseModel):
    A: list[list[FiniteFloat]]
    b: list[FiniteFloat]
    tol: Tolerance = 1e-9
    verify_tol: VerifyTolerance = 1e-8
    iterative_tol: Tolerance = 1e-10
    max_iter: int = Field(default=500, ge=1, le=50_000)


# --------------------------------------------------------------------------------------
# Matrix laboratory, transformations, eigenvalues, SVD
# --------------------------------------------------------------------------------------
class MatrixRequest(BaseModel):
    A: list[list[FiniteFloat]]
    tol: Tolerance = 1e-9


class TransformRequest(BaseModel):
    preset: str = "rotation"
    params: dict[str, FiniteFloat] = Field(default_factory=dict)
    matrix: list[list[FiniteFloat]] | None = Field(default=None, description="Required when preset = 'custom'.")
    force: Vector2 = Field(default_factory=lambda: Vector2(fx=0.0, fy=0.0))


class EigenRequest(BaseModel):
    matrix: list[list[FiniteFloat]] | None = None
    source: Literal["auto", "A", "gram", "stiffness"] = "auto"
    structure: StructureInput | None = None
    tol: Tolerance = 1e-9
    verify_tol: VerifyTolerance = 1e-8
    include_diagonalization: bool = True
    with_power_iteration: bool = True


class SvdRequest(BaseModel):
    matrix: list[list[FiniteFloat]]
    run_jacobi: bool = True
    verify_tol: VerifyTolerance = 1e-8


class ComplexNumber(BaseModel):
    re: FiniteFloat = 0.0
    im: FiniteFloat = 0.0


class VerifyRequest(BaseModel):
    """Independent re-verification of any result kind."""

    kind: Literal["solution", "eigen", "eigenpair", "structure", "svd"] = "solution"
    A: list[list[FiniteFloat]] | None = None
    b: list[FiniteFloat] | None = None
    x: list[FiniteFloat] | None = None
    unique: bool = True
    matrix: list[list[FiniteFloat]] | None = None
    structure: StructureInput | None = None
    eigenvalue: ComplexNumber | None = None
    vector: list[ComplexNumber | FiniteFloat] | None = None
    tol: VerifyTolerance = 1e-8


# --------------------------------------------------------------------------------------
# Polynomials and reciprocal equations (Modules 7, 8, 9)
# --------------------------------------------------------------------------------------
class PolynomialRequest(BaseModel):
    """Coefficients in descending powers: ``[aₙ, aₙ₋₁, …, a₁, a₀]``."""

    coeffs: list[FiniteFloat]
    variable: str = "x"
    tol: Tolerance = 1e-9


class FormPolynomialRequest(BaseModel):
    roots: list[ComplexNumber | FiniteFloat]


class TransformPolynomialRequest(BaseModel):
    coeffs: list[FiniteFloat]
    operation: Literal["shift", "scale", "negate", "reciprocal"]
    value: FiniteFloat = 0.0


class ReciprocalRequest(BaseModel):
    coeffs: list[FiniteFloat]


class ReciprocalClosureRequest(BaseModel):
    """Build ``q(x) = p(x)·xⁿp(1/x)`` from explicit coefficients or a 2×2 matrix."""

    coeffs: list[FiniteFloat] | None = None
    matrix: list[list[FiniteFloat]] | None = Field(
        default=None,
        description="Optional 2×2 transformation matrix T; p(λ) = det(λI − T) is used as the characteristic polynomial.",
    )


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    time: str
    modules_loaded: int


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)
