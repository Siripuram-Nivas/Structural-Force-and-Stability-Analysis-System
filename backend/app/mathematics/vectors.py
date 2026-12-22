"""Module 1 & 2 support — scalars, force vectors and direction spaces.

A planar force is represented as a vector ``F = (Fx, Fy)`` in kN.  The canonical
input representation used by STRUCTURA is polar::

    Fx = F cos(theta)          Fy = F sin(theta)

where ``theta`` is measured counter-clockwise from the global +x axis (degrees).
Components can always be converted back with ``atan2``.

All functions are pure, validate their inputs and raise :class:`MathError`
rather than returning meaningless values (for example for a NaN magnitude).
"""

from __future__ import annotations

import math
from typing import Any, Iterable, Sequence

import numpy as np

from .exceptions import MathError

__all__ = [
    "force_components",
    "components_to_polar",
    "normalize_angle",
    "describe_direction",
    "decompose_load",
    "decompose_loads",
    "loads_resultant",
    "vector_add",
    "vector_scale",
    "magnitude",
    "dot",
    "unit_vector",
    "angle_between_deg",
    "direction_space",
]

COMPONENT_ZERO_TOL = 1e-12

_DIRECTION_ARROWS: dict[str, str] = {
    "right": "→",
    "left": "←",
    "up": "↑",
    "down": "↓",
    "up-right": "↗",
    "up-left": "↖",
    "down-right": "↘",
    "down-left": "↙",
    "zero": "·",
}

_DIRECTION_QUADRANTS: dict[str, str] = {
    "right": "+x axis",
    "left": "−x axis",
    "up": "+y axis",
    "down": "−y axis",
    "up-right": "Quadrant I",
    "up-left": "Quadrant II",
    "down-left": "Quadrant III",
    "down-right": "Quadrant IV",
    "zero": "no direction",
}


# --------------------------------------------------------------------------------------
# Scalar helpers
# --------------------------------------------------------------------------------------
def _finite(value: Any, name: str) -> float:
    """Convert ``value`` to a finite float or raise ``MathError``."""
    if isinstance(value, bool):
        raise MathError(f"{name} must be a real number (received a boolean).", "INVALID_NUMBER")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise MathError(f"{name} must be a real number (received {value!r}).", "INVALID_NUMBER") from None
    if not math.isfinite(number):
        raise MathError(f"{name} must be finite (received {value!r}).", "NON_FINITE_NUMBER")
    return number


def normalize_angle(angle_deg: float) -> float:
    """Map an angle in degrees to the half-open interval ``[0, 360)``."""
    angle = _finite(angle_deg, "Angle") % 360.0
    if abs(angle - 360.0) < 1e-12 or abs(angle) < 1e-12:
        return 0.0
    return angle


# --------------------------------------------------------------------------------------
# Force vector decomposition — Module 1
# --------------------------------------------------------------------------------------
def force_components(magnitude: float, angle_deg: float) -> dict[str, float]:
    """Resolve a polar force into horizontal and vertical components.

    ``Fx = F cos(theta)`` and ``Fy = F sin(theta)`` with ``theta`` in degrees,
    measured counter-clockwise from +x.

    Raises
    ------
    MathError
        ``INVALID_MAGNITUDE`` when ``magnitude < 0`` or ``NON_FINITE_NUMBER`` when a
        value is NaN/inf.
    """
    mag = _finite(magnitude, "Force magnitude")
    if mag < 0:
        raise MathError(
            "Force magnitude cannot be negative. Use the angle to express direction "
            "(for example 270° or −90° for a downward force).",
            "INVALID_MAGNITUDE",
        )
    angle = _finite(angle_deg, "Force angle")
    theta = math.radians(angle)
    fx = mag * math.cos(theta)
    fy = mag * math.sin(theta)
    # Kill tiny trigonometric noise so that 10 kN at 90° is exactly (0, 10).
    scale = max(mag, 1.0)
    if abs(fx) < 1e-12 * scale:
        fx = 0.0
    if abs(fy) < 1e-12 * scale:
        fy = 0.0
    return {"fx": fx, "fy": fy}


def describe_direction(fx: float, fy: float) -> dict[str, str]:
    """Describe a planar vector's direction (label, quadrant and arrow glyph)."""
    x = _finite(fx, "Fx")
    y = _finite(fy, "Fy")
    scale = math.hypot(x, y)
    if scale < COMPONENT_ZERO_TOL:
        return {"label": "zero", "quadrant": _DIRECTION_QUADRANTS["zero"], "arrow": _DIRECTION_ARROWS["zero"]}
    eps = 1e-9 * scale
    xs = "" if abs(x) <= eps else ("+" if x > 0 else "−")
    ys = "" if abs(y) <= eps else ("+" if y > 0 else "−")
    if xs and ys:
        label = "up" if y > 0 else "down"
        label += "-right" if x > 0 else "-left"
    elif xs:
        label = "right" if x > 0 else "left"
    else:
        label = "up" if y > 0 else "down"
    return {"label": label, "quadrant": _DIRECTION_QUADRANTS[label], "arrow": _DIRECTION_ARROWS[label]}


def components_to_polar(fx: float, fy: float) -> dict[str, Any]:
    """Convert ``(Fx, Fy)`` back to magnitude, angle and a direction description."""
    x = _finite(fx, "Fx")
    y = _finite(fy, "Fy")
    mag = math.hypot(x, y)
    if mag < COMPONENT_ZERO_TOL:
        angle = 0.0
    else:
        angle = normalize_angle(math.degrees(math.atan2(y, x)))
    direction = describe_direction(x, y)
    return {
        "fx": 0.0 if x == 0 else x,
        "fy": 0.0 if y == 0 else y,
        "magnitude": mag,
        "angle_deg": angle,
        **direction,
    }


def decompose_load(load: dict[str, Any]) -> dict[str, Any]:
    """Return the full vector description of one external load dictionary.

    The load must contain ``node``, ``magnitude`` (kN) and ``angle_deg``.
    """
    if not isinstance(load, dict):
        raise MathError("A load must be an object with node, magnitude and angle_deg.", "INVALID_LOAD")
    node = load.get("node")
    if isinstance(node, bool) or not isinstance(node, (int, np.integer)):
        raise MathError(f"Load node reference must be an integer (received {node!r}).", "INVALID_LOAD_NODE")
    comp = force_components(load.get("magnitude"), load.get("angle_deg"))
    polar = components_to_polar(comp["fx"], comp["fy"])
    return {
        "id": load.get("id"),
        "node": int(node),
        "magnitude": float(_finite(load.get("magnitude"), "Force magnitude")),
        "angle_deg": _finite(load.get("angle_deg"), "Force angle"),
        "fx": comp["fx"],
        "fy": comp["fy"],
        "direction": polar["label"],
        "quadrant": polar["quadrant"],
        "arrow": polar["arrow"],
        "unit": [round(comp["fx"] / polar["magnitude"], 12), round(comp["fy"] / polar["magnitude"], 12)]
        if polar["magnitude"] > COMPONENT_ZERO_TOL
        else [0.0, 0.0],
    }


def decompose_loads(loads: Sequence[dict[str, Any]] | None) -> list[dict[str, Any]]:
    """Decompose every load in ``loads`` (order preserved)."""
    return [decompose_load(load) for load in (loads or [])]


def loads_resultant(decomposed: Sequence[dict[str, Any]]) -> dict[str, Any]:
    """Vector sum of all decomposed loads."""
    fx = float(sum(item["fx"] for item in decomposed))
    fy = float(sum(item["fy"] for item in decomposed))
    return components_to_polar(fx, fy)


# --------------------------------------------------------------------------------------
# Generic vector operations (Module 1 / 2)
# --------------------------------------------------------------------------------------
def _as_vec(v: Iterable[float], name: str) -> tuple[float, float]:
    values = list(v)
    if len(values) != 2:
        raise MathError(f"{name} must be a 2D vector (received {len(values)} components).", "INVALID_VECTOR")
    return _finite(values[0], f"{name}[0]"), _finite(values[1], f"{name}[1]")


def vector_add(u: Sequence[float], v: Sequence[float]) -> tuple[float, float]:
    ux, uy = _as_vec(u, "u")
    vx, vy = _as_vec(v, "v")
    return ux + vx, uy + vy


def vector_scale(k: float, u: Sequence[float]) -> tuple[float, float]:
    scalar = _finite(k, "Scalar")
    ux, uy = _as_vec(u, "u")
    return scalar * ux, scalar * uy


def magnitude(v: Sequence[float]) -> float:
    vx, vy = _as_vec(v, "v")
    return math.hypot(vx, vy)


def dot(u: Sequence[float], v: Sequence[float]) -> float:
    ux, uy = _as_vec(u, "u")
    vx, vy = _as_vec(v, "v")
    return ux * vx + uy * vy


def unit_vector(v: Sequence[float]) -> tuple[float, float]:
    vx, vy = _as_vec(v, "v")
    norm = math.hypot(vx, vy)
    if norm < COMPONENT_ZERO_TOL:
        raise MathError("The zero vector has no direction; a unit vector is undefined.", "ZERO_VECTOR")
    return vx / norm, vy / norm


def angle_between_deg(u: Sequence[float], v: Sequence[float]) -> float:
    """Smallest angle between two non-zero vectors in degrees (0 … 180)."""
    norm_u = magnitude(u)
    norm_v = magnitude(v)
    if norm_u < COMPONENT_ZERO_TOL or norm_v < COMPONENT_ZERO_TOL:
        raise MathError("The angle between vectors is undefined if one of them is the zero vector.", "ZERO_VECTOR")
    cosine = dot(u, v) / (norm_u * norm_v)
    cosine = max(-1.0, min(1.0, cosine))
    return math.degrees(math.acos(cosine))


def direction_space(vectors: Sequence[Sequence[float]], tol: float = 1e-9) -> dict[str, Any]:
    """Linear independence / span / basis of a set of direction vectors (Module 2).

    Every non-zero vector is normalised to a unit direction first (force
    *direction* representation).  The rank is computed with an SVD, which is
    the numerically robust definition of dimension.
    """
    unit_dirs: list[list[float]] = []
    skipped = 0
    for raw in vectors:
        vx, vy = _as_vec(raw, "direction vector")
        norm = math.hypot(vx, vy)
        if norm < COMPONENT_ZERO_TOL:
            skipped += 1
            continue
        unit_dirs.append([vx / norm, vy / norm])

    if not unit_dirs:
        return {
            "vectors": [],
            "skipped_zero_vectors": skipped,
            "rank": 0,
            "span_dimension": 0,
            "independent": True,
            "basis": [],
            "note": "No non-zero load directions: the span is the trivial subspace {0} of dimension 0.",
        }

    matrix = np.array(unit_dirs, dtype=float).T  # 2 x k
    sv = np.linalg.svd(matrix, compute_uv=False)
    rank = int(np.sum(sv > tol * max(1.0, float(sv[0]))))

    # Greedy basis: first vector, then the first vector not parallel to it.
    basis: list[list[float]] = [unit_dirs[0]]
    for vec in unit_dirs[1:]:
        cross = abs(basis[0][0] * vec[1] - basis[0][1] * vec[0])
        if cross > tol:
            basis.append(vec)
            break

    if rank == 0:
        note = "No non-zero load directions."
    elif rank == 1:
        note = (
            f"All {len(unit_dirs)} non-zero load direction(s) are parallel "
            "(linearly dependent): the span is a 1-dimensional line through the origin in ℝ²."
        )
    else:
        note = (
            f"{len(unit_dirs)} non-zero load direction(s) span all of ℝ² (dimension 2): "
            "two non-parallel directions already form a basis."
        )
    return {
        "vectors": unit_dirs,
        "skipped_zero_vectors": skipped,
        "rank": rank,
        "span_dimension": rank,
        "independent": rank == len(unit_dirs),
        "basis": basis,
        "note": note,
    }
