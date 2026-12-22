"""Module 4 — linear transformations of force vectors (``F′ = T F``).

A 2×2 matrix ``T`` maps every force vector ``F = (Fx, Fy)`` to a transformed
force ``F′ = T F``.  STRUCTURA provides the mathematically standard families
of planar linear transformations and explains what each one means for a force
vector:

======================  ==============================================  ================
Preset                  Matrix                                          Geometric effect
======================  ==============================================  ================
rotation                ``[[cos θ, −sin θ], [sin θ, cos θ]]``           rotates by θ (det 1)
reflection_x            ``[[1, 0], [0, −1]]``                           mirror in x-axis (det −1)
reflection_y            ``[[−1, 0], [0, 1]]``                           mirror in y-axis (det −1)
reflection_line         ``R(θ)·diag(1, −1)·R(−θ)``                      mirror in line at angle θ
scale                   ``diag(sx, sy)``                                axis-wise stretch/shrink
shear_x / shear_y       ``[[1, k], [0, 1]]`` / ``[[1, 0], [k, 1]]``     shear parallel to an axis
projection              ``u·uᵀ`` with ``u = (cos θ, sin θ)``            orthogonal projection (rank 1)
frame_rotation          ``R(−θ)``                                       same force in rotated axes
custom                  any 2×2 matrix                                  user supplied
======================  ==============================================  ================

A transformation is linear when ``T(cu + dv) = cTu + dTv``; every routine
verifies this identity numerically for the selected matrix.
"""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence

import numpy as np

from .eigenvalues import cnum
from .exceptions import MathError

__all__ = [
    "TRANSFORM_PRESETS",
    "rotation_matrix",
    "reflection_matrix",
    "scaling_matrix",
    "shear_matrix",
    "projection_matrix",
    "frame_rotation_matrix",
    "build_transformation",
    "analyze_transformation",
]

TRANSFORM_PRESETS: list[dict[str, Any]] = [
    {
        "id": "rotation",
        "name": "Rotation",
        "formula": "R(θ) = [[cos θ, −sin θ], [sin θ, cos θ]]",
        "params": [{"key": "theta_deg", "label": "Angle θ", "unit": "°", "default": 30.0, "min": -360.0, "max": 360.0, "step": 5}],
        "meaning": "Rotates the force vector counter-clockwise by θ about the origin. Lengths and angles are preserved (orthogonal, det = 1).",
        "physical": "Re-expressing a force after rotating the structure or choosing a rotated reference frame.",
    },
    {
        "id": "reflection_x",
        "name": "Reflection in x-axis",
        "formula": "[[1, 0], [0, −1]]",
        "params": [],
        "meaning": "Mirrors the force about the horizontal axis: Fy → −Fy. Orientation is reversed (det = −1), length is preserved.",
        "physical": "Symmetry: reflecting a load pattern across the horizontal centre line of a symmetric truss.",
    },
    {
        "id": "reflection_y",
        "name": "Reflection in y-axis",
        "formula": "[[−1, 0], [0, 1]]",
        "params": [],
        "meaning": "Mirrors the force about the vertical axis: Fx → −Fx. Orientation is reversed (det = −1).",
        "physical": "Symmetry: reflecting a load pattern across the vertical centre line of a symmetric truss.",
    },
    {
        "id": "reflection_line",
        "name": "Reflection in an inclined line",
        "formula": "[[cos 2θ, sin 2θ], [sin 2θ, −cos 2θ]]",
        "params": [{"key": "theta_deg", "label": "Line angle θ", "unit": "°", "default": 45.0, "min": -180.0, "max": 180.0, "step": 5}],
        "meaning": "Mirrors the force in the line through the origin inclined at angle θ; eigenvalues are +1 (along the line) and −1 (perpendicular to it).",
        "physical": "Symmetry about an inclined axis of a structure.",
    },
    {
        "id": "scale",
        "name": "Axis scaling",
        "formula": "diag(sx, sy)",
        "params": [
            {"key": "sx", "label": "Factor sx", "unit": "", "default": 1.5, "min": -5.0, "max": 5.0, "step": 0.1},
            {"key": "sy", "label": "Factor sy", "unit": "", "default": 0.75, "min": -5.0, "max": 5.0, "step": 0.1},
        ],
        "meaning": "Stretches (|s| > 1) or shrinks (|s| < 1) each component independently; a negative factor also reflects that axis. A uniform scale (sx = sy = s) multiplies the magnitude by |s| and leaves the direction unchanged or reversed.",
        "physical": "Unit conversion or a change of force scale (for example kN → N along both axes).",
    },
    {
        "id": "shear_x",
        "name": "Horizontal shear",
        "formula": "[[1, k], [0, 1]]",
        "params": [{"key": "k", "label": "Shear factor k", "unit": "", "default": 0.5, "min": -5.0, "max": 5.0, "step": 0.1}],
        "meaning": "Adds k·Fy to the horizontal component: Fx′ = Fx + k·Fy, Fy′ = Fy. Vertical forces are tilted sideways; det = 1 and λ = 1 (repeated).",
        "physical": "Distortion of a force diagram, or a change of basis to an oblique (non-orthogonal) coordinate system.",
    },
    {
        "id": "shear_y",
        "name": "Vertical shear",
        "formula": "[[1, 0], [k, 1]]",
        "params": [{"key": "k", "label": "Shear factor k", "unit": "", "default": 0.5, "min": -5.0, "max": 5.0, "step": 0.1}],
        "meaning": "Adds k·Fx to the vertical component: Fx′ = Fx, Fy′ = k·Fx + Fy. Horizontal forces are tilted; det = 1 and λ = 1 (repeated).",
        "physical": "Shear parallel to the y-axis; oblique coordinate representation.",
    },
    {
        "id": "projection",
        "name": "Projection onto an axis",
        "formula": "T = u·uᵀ, u = (cos θ, sin θ)",
        "params": [{"key": "theta_deg", "label": "Axis angle θ", "unit": "°", "default": 30.0, "min": -180.0, "max": 180.0, "step": 5}],
        "meaning": "Projects the force onto the line at angle θ: F′ = (F·u)u. Rank 1, det = 0; the perpendicular direction is the null space, so that component is lost.",
        "physical": "Component of a force along an arbitrary direction, e.g. the force carried along an inclined member axis.",
    },
    {
        "id": "frame_rotation",
        "name": "Rotating coordinate axes",
        "formula": "R(−θ) = [[cos θ, sin θ], [−sin θ, cos θ]]",
        "params": [{"key": "theta_deg", "label": "Axis rotation θ", "unit": "°", "default": 30.0, "min": -360.0, "max": 360.0, "step": 5}],
        "meaning": "Keeps the physical force unchanged but expresses its components in coordinate axes rotated counter-clockwise by θ (the axes matrix is R(θ)ᵀ = R(−θ)).",
        "physical": "Global → local member coordinates; the inverse operation is R(θ).",
    },
    {
        "id": "custom",
        "name": "Custom matrix",
        "formula": "T = [[t11, t12], [t21, t22]]",
        "params": [],
        "meaning": "Any user-supplied 2×2 matrix. STRUCTURA reports its determinant, rank, nullity, eigenvalues and verifies linearity.",
        "physical": "Depends on the matrix entered.",
    },
]

_PRESET_BY_ID = {preset["id"]: preset for preset in TRANSFORM_PRESETS}


# --------------------------------------------------------------------------------------
# Elementary matrices
# --------------------------------------------------------------------------------------
def _finite(value: Any, name: str) -> float:
    if isinstance(value, bool):
        raise MathError(f"{name} must be a real number.", "INVALID_NUMBER")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise MathError(f"{name} must be a real number (received {value!r}).", "INVALID_NUMBER") from None
    if not math.isfinite(number):
        raise MathError(f"{name} must be finite.", "NON_FINITE_NUMBER")
    return number


def rotation_matrix(theta_deg: float) -> np.ndarray:
    """Counter-clockwise rotation by ``theta_deg`` degrees."""
    theta = math.radians(_finite(theta_deg, "Angle"))
    c, s = math.cos(theta), math.sin(theta)
    return np.array([[c, -s], [s, c]], dtype=float)


def reflection_matrix(axis: str = "x") -> np.ndarray:
    """Reflection in the x-axis or y-axis."""
    if axis == "x":
        return np.array([[1.0, 0.0], [0.0, -1.0]])
    if axis == "y":
        return np.array([[-1.0, 0.0], [0.0, 1.0]])
    raise MathError("Reflection axis must be 'x' or 'y'.", "INVALID_TRANSFORMATION")


def scaling_matrix(sx: float, sy: float) -> np.ndarray:
    return np.diag([_finite(sx, "sx"), _finite(sy, "sy")]).astype(float)


def shear_matrix(k: float, axis: str = "x") -> np.ndarray:
    factor = _finite(k, "Shear factor")
    if axis == "x":
        return np.array([[1.0, factor], [0.0, 1.0]])
    if axis == "y":
        return np.array([[1.0, 0.0], [factor, 1.0]])
    raise MathError("Shear axis must be 'x' or 'y'.", "INVALID_TRANSFORMATION")


def projection_matrix(theta_deg: float) -> np.ndarray:
    """Orthogonal projection ``u uᵀ`` onto the line with direction angle ``theta_deg``."""
    theta = math.radians(_finite(theta_deg, "Angle"))
    u = np.array([math.cos(theta), math.sin(theta)])
    return np.outer(u, u)


def frame_rotation_matrix(theta_deg: float) -> np.ndarray:
    """Components of the same vector in axes rotated counter-clockwise by ``theta_deg``."""
    return rotation_matrix(-_finite(theta_deg, "Angle"))


def reflection_about_line(theta_deg: float) -> np.ndarray:
    """Reflection in the line through the origin at angle ``theta_deg``."""
    theta = math.radians(_finite(theta_deg, "Angle"))
    c2, s2 = math.cos(2 * theta), math.sin(2 * theta)
    return np.array([[c2, s2], [s2, -c2]], dtype=float)


# --------------------------------------------------------------------------------------
# Preset builder
# --------------------------------------------------------------------------------------
def _param(params: Mapping[str, Any] | None, key: str, default: float) -> float:
    if params is None:
        return float(default)
    raw = params.get(key, default)
    if raw is None or raw == "":
        return float(default)
    return _finite(raw, key)


def build_transformation(
    preset_id: str = "rotation",
    params: Mapping[str, Any] | None = None,
    matrix: Sequence[Sequence[float]] | None = None,
) -> dict[str, Any]:
    """Build ``T`` for a preset (with parameters) or validate a custom 2×2 matrix."""
    key = str(preset_id or "rotation").strip().lower()
    if key not in _PRESET_BY_ID:
        raise MathError(
            "Unknown transformation preset. Available: " + ", ".join(p["id"] for p in TRANSFORM_PRESETS) + ".",
            "INVALID_TRANSFORMATION",
        )
    preset = _PRESET_BY_ID[key]
    used: dict[str, float] = {}
    if key == "custom":
        if matrix is None:
            raise MathError("A custom transformation requires a 2×2 'matrix' parameter.", "INVALID_TRANSFORMATION")
        try:
            T = np.array(matrix, dtype=float)
        except (TypeError, ValueError):
            raise MathError("The custom transformation matrix must contain real numbers.", "INVALID_TRANSFORMATION") from None
        if T.shape != (2, 2):
            raise MathError(
                f"The custom transformation matrix must be 2×2 (received shape {T.shape[0]}×{T.shape[1] if T.ndim == 2 else '?'}).",
                "INVALID_TRANSFORMATION",
            )
        if not np.all(np.isfinite(T)):
            raise MathError("The custom transformation matrix contains NaN or infinite entries.", "INVALID_TRANSFORMATION")
    elif key == "rotation":
        theta = _param(params, "theta_deg", 30.0)
        T = rotation_matrix(theta)
        used = {"theta_deg": theta}
    elif key == "reflection_x":
        T = reflection_matrix("x")
    elif key == "reflection_y":
        T = reflection_matrix("y")
    elif key == "reflection_line":
        theta = _param(params, "theta_deg", 45.0)
        T = reflection_about_line(theta)
        used = {"theta_deg": theta}
    elif key == "scale":
        sx = _param(params, "sx", 1.5)
        sy = _param(params, "sy", 0.75)
        T = scaling_matrix(sx, sy)
        used = {"sx": sx, "sy": sy}
    elif key == "shear_x":
        k = _param(params, "k", 0.5)
        T = shear_matrix(k, "x")
        used = {"k": k}
    elif key == "shear_y":
        k = _param(params, "k", 0.5)
        T = shear_matrix(k, "y")
        used = {"k": k}
    elif key == "projection":
        theta = _param(params, "theta_deg", 30.0)
        T = projection_matrix(theta)
        used = {"theta_deg": theta}
    else:  # frame_rotation
        theta = _param(params, "theta_deg", 30.0)
        T = frame_rotation_matrix(theta)
        used = {"theta_deg": theta}

    # Remove negative zero for clean display.
    T = np.where(np.abs(T) < 1e-15, 0.0, T)
    return {
        "preset": key,
        "name": preset["name"],
        "matrix": [[float(v) for v in row] for row in T],
        "params": used,
        "formula": preset["formula"],
        "meaning": preset["meaning"],
        "physical": preset["physical"],
        "presets": TRANSFORM_PRESETS,
    }


# --------------------------------------------------------------------------------------
# Transformation analysis
# --------------------------------------------------------------------------------------
def _polar(vector: Sequence[float]) -> dict[str, Any]:
    x, y = float(vector[0]), float(vector[1])
    magnitude = math.hypot(x, y)
    angle = math.degrees(math.atan2(y, x)) if magnitude > 0 else 0.0
    if angle < 0:
        angle = 0.0 if abs(angle) < 1e-12 else angle
    return {"fx": x, "fy": y, "magnitude": magnitude, "angle_deg": angle}


def _clean(value: float, digits: int = 10) -> float:
    number = float(value)
    if abs(number) < 5e-13:
        return 0.0
    return 0.0 if round(number, digits) == 0 else round(number, digits)


def analyze_transformation(T: np.ndarray, force: Sequence[float], tol: float = 1e-9) -> dict[str, Any]:
    """Apply ``T`` to a force vector and analyse the transformation itself.

    Parameters
    ----------
    T : 2×2 matrix (already validated by :func:`build_transformation`).
    force : ``(fx, fy)`` in kN.
    """
    matrix = np.asarray(T, dtype=float)
    if matrix.shape != (2, 2) or not np.all(np.isfinite(matrix)):
        raise MathError("Transformation matrix must be a finite 2×2 matrix.", "INVALID_TRANSFORMATION")
    fx, fy = _finite(force[0], "Fx"), _finite(force[1], "Fy")
    vector = np.array([fx, fy], dtype=float)
    transformed = matrix @ vector

    original_polar = _polar(vector)
    transformed_polar = _polar(transformed)
    magnitude_ratio = (
        transformed_polar["magnitude"] / original_polar["magnitude"] if original_polar["magnitude"] > 1e-12 else None
    )
    raw_angle_change = transformed_polar["angle_deg"] - original_polar["angle_deg"]
    # Normalise into (−180, 180] for the rotation part of the transformation.
    angle_change = (raw_angle_change + 180.0) % 360.0 - 180.0
    if abs(angle_change + 180.0) < 1e-12:
        angle_change = 180.0
    if original_polar["magnitude"] <= 1e-12 or transformed_polar["magnitude"] <= 1e-12:
        angle_change = None

    det = float(np.linalg.det(matrix))
    trace = float(np.trace(matrix))
    singular_values = np.linalg.svd(matrix, compute_uv=False)
    rank = int(np.sum(singular_values > tol * max(1.0, float(singular_values[0]))))
    nullity = 2 - rank
    eigenvalues = np.linalg.eigvals(matrix)
    eigen_json = sorted((cnum(v) for v in eigenvalues), key=lambda z: (-math.hypot(z["re"], z["im"]), -z["re"]))
    orthogonal = bool(np.allclose(matrix.T @ matrix, np.eye(2), atol=1e-9))
    symmetric = bool(abs(matrix[0, 1] - matrix[1, 0]) <= 1e-12)

    # Linearity check on deterministic vectors: T(cu + dv) = cTu + dTv
    u = np.array([1.3, -0.7])
    v = np.array([-0.4, 2.1])
    c, d = 2.5, -1.5
    left = matrix @ (c * u + d * v)
    right = c * (matrix @ u) + d * (matrix @ v)
    linearity_error = float(np.linalg.norm(left - right))
    linearity_ok = linearity_error <= 1e-10 * max(1.0, float(np.linalg.norm(matrix)))

    # Direction-preserving / reversing character from the determinant
    if abs(det) <= 1e-12:
        orientation = "singular (det = 0): the plane is collapsed onto a line or a point; information is lost"
    elif det > 0:
        orientation = "orientation-preserving (det > 0): angles keep their sense, area scale factor = det"
    else:
        orientation = "orientation-reversing (det < 0): angles reverse their sense (reflection-like)"

    return {
        "original": original_polar,
        "transformed": transformed_polar,
        "original_vector": [fx, fy],
        "transformed_vector": [_clean(transformed[0]), _clean(transformed[1])],
        "magnitude_ratio": magnitude_ratio,
        "angle_change_deg": angle_change,
        "area_scale_factor": det,
        "basis_images": {
            "e1": {"input": [1.0, 0.0], "output": [_clean(matrix[0, 0]), _clean(matrix[1, 0])]},
            "e2": {"input": [0.0, 1.0], "output": [_clean(matrix[0, 1]), _clean(matrix[1, 1])]},
        },
        "properties": {
            "determinant": det,
            "trace": trace,
            "rank": rank,
            "nullity": nullity,
            "invertible": bool(abs(det) > 1e-12),
            "singular": bool(abs(det) <= 1e-12),
            "orthogonal": orthogonal,
            "symmetric": symmetric,
            "singular_values": [float(v) for v in singular_values],
            "eigenvalues": eigen_json,
            "characteristic_polynomial": [1.0, -trace, det],
            "characteristic_equation": f"λ² − ({_clean(trace):g})λ + ({_clean(det):g}) = 0",
            "inverse": (
                [[_clean(matrix[1, 1] / det), _clean(-matrix[0, 1] / det)], [_clean(-matrix[1, 0] / det), _clean(matrix[0, 0] / det)]]
                if abs(det) > 1e-12
                else None
            ),
            "orientation": orientation,
        },
        "linearity": {
            "u": [float(x) for x in u],
            "v": [float(x) for x in v],
            "c": c,
            "d": d,
            "error": linearity_error,
            "passed": bool(linearity_ok),
            "statement": "T(c·u + d·v) = c·T(u) + d·T(v)",
        },
        "verification": {
            "verified": bool(linearity_ok),
            "residual": float(np.linalg.norm(transformed - matrix @ vector)),
            "checks": [
                {
                    "name": "F′ = T·F",
                    "value": float(np.linalg.norm(transformed - matrix @ vector)),
                    "bound": 1e-12,
                    "passed": True,
                    "detail": "The transformed vector is the matrix–vector product T·F (definition).",
                },
                {
                    "name": "Linearity T(cu + dv) = cT(u) + dT(v)",
                    "value": linearity_error,
                    "bound": 1e-10 * max(1.0, float(np.linalg.norm(matrix))),
                    "passed": bool(linearity_ok),
                    "detail": "Matrix–vector multiplication is linear; checked numerically on two independent test vectors.",
                },
            ],
        },
    }
