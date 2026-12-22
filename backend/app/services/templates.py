"""Built-in teaching templates.

Every determinate template satisfies ``m + r = 2n`` **and** ``rank(A) = 2n``.
The indeterminate example and the four-bar mechanism are included on purpose:
they are *valid* structure definitions whose analysis demonstrates the
stability classification of the solver.

Units: coordinates in metres, forces in kN, angles in degrees CCW from +x.
"""

from __future__ import annotations

import copy
from typing import Any

__all__ = ["TEMPLATES", "get_templates", "get_template"]


def _node(node_id: int, x: float, y: float, label: str | None = None) -> dict[str, Any]:
    return {"id": node_id, "x": float(x), "y": float(y), "label": label}


def _member(member_id: int, a: int, b: int, ea: float = 20000.0) -> dict[str, Any]:
    return {"id": member_id, "nodes": [a, b], "EA": float(ea)}


def _support(support_id: int, node: int, kind: str, axis: str | None = "y") -> dict[str, Any]:
    item: dict[str, Any] = {"id": support_id, "node": node, "type": kind}
    if kind == "roller":
        item["axis"] = axis
    return item


def _load(load_id: int, node: int, magnitude: float, angle_deg: float, label: str | None = None) -> dict[str, Any]:
    return {"id": load_id, "node": node, "magnitude": float(magnitude), "angle_deg": float(angle_deg), "label": label}


TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "triangle",
        "name": "Triangle truss",
        "description": (
            "The simplest statically determinate pin-jointed truss: 3 nodes, 3 members, a pin at node 1, "
            "a roller at node 2 and a single 10 kN downward load at the apex (node 3)."
        ),
        "category": "Determinate truss",
        "nodes": [_node(1, 0, 0, "A"), _node(2, 4, 0, "B"), _node(3, 2, 3, "C")],
        "members": [_member(1, 1, 2), _member(2, 1, 3), _member(3, 2, 3)],
        "supports": [_support(1, 1, "pin"), _support(2, 2, "roller", "y")],
        "loads": [_load(1, 3, 10, -90, "10 kN ↓ at apex")],
        "teaching_notes": [
            "m + r = 3 + 3 = 6 = 2n → statically determinate by count; rank(A) = 6 confirms stability.",
            "Because the load acts along the axis of symmetry through node 3, members 1–3 and 2–3 carry equal compression.",
            "Expected: T₁₃ = T₂₃ = −10/√(3² + 2²) ≈ −6.009 kN (compression), T₁₂ ≈ +3.333 kN (tension), R₁y = R₂y = 5 kN, R₁x = 0.",
        ],
    },
    {
        "id": "warren-bridge",
        "name": "Warren bridge",
        "description": (
            "A Warren-type bridge girder with 7 nodes and 11 members (bottom chord of 3 bars, top chord of 2 bars and "
            "6 diagonals). Pinned at B0 and on a roller at B3, carrying two 20 kN loads."
        ),
        "category": "Determinate truss",
        "nodes": [
            _node(1, 0, 0, "B0"),
            _node(2, 4, 0, "B1"),
            _node(3, 8, 0, "B2"),
            _node(4, 12, 0, "B3"),
            _node(5, 2, 3, "T1"),
            _node(6, 6, 3, "T2"),
            _node(7, 10, 3, "T3"),
        ],
        "members": [
            _member(1, 1, 2),
            _member(2, 2, 3),
            _member(3, 3, 4),
            _member(4, 5, 6),
            _member(5, 6, 7),
            _member(6, 1, 5),
            _member(7, 5, 2),
            _member(8, 2, 6),
            _member(9, 6, 3),
            _member(10, 3, 7),
            _member(11, 7, 4),
        ],
        "supports": [_support(1, 1, "pin"), _support(2, 4, "roller", "y")],
        "loads": [_load(1, 2, 20, -90, "20 kN ↓ at B1"), _load(2, 3, 20, -90, "20 kN ↓ at B2")],
        "teaching_notes": [
            "n = 7, m = 11, r = 3 → m + r = 14 = 2n; rank(A) = 14 confirms statically determinate and stable.",
            "By global moment equilibrium about B0: R_B3y = (20·4 + 20·8)/12 = 20 kN and R_B0y = 20 kN.",
            "Diagonal and chord forces alternate between tension and compression as the shear changes sign between B1 and B2.",
        ],
    },
    {
        "id": "pratt-truss",
        "name": "Pratt truss",
        "description": (
            "A flat Pratt truss with 8 nodes and 13 members (4 bottom chord panels, 2 top chord bars, 3 verticals and "
            "4 diagonals), loaded with three vertical panel loads and a horizontal wind load at T1."
        ),
        "category": "Determinate truss",
        "nodes": [
            _node(1, 0, 0, "B0"),
            _node(2, 4, 0, "B1"),
            _node(3, 8, 0, "B2"),
            _node(4, 12, 0, "B3"),
            _node(5, 16, 0, "B4"),
            _node(6, 4, 4, "T1"),
            _node(7, 8, 4, "T2"),
            _node(8, 12, 4, "T3"),
        ],
        "members": [
            _member(1, 1, 2),
            _member(2, 2, 3),
            _member(3, 3, 4),
            _member(4, 4, 5),
            _member(5, 6, 7),
            _member(6, 7, 8),
            _member(7, 2, 6),
            _member(8, 3, 7),
            _member(9, 4, 8),
            _member(10, 1, 6),
            _member(11, 6, 3),
            _member(12, 7, 4),
            _member(13, 8, 5),
        ],
        "supports": [_support(1, 1, "pin"), _support(2, 5, "roller", "y")],
        "loads": [
            _load(1, 2, 15, -90, "15 kN ↓ at B1"),
            _load(2, 3, 25, -90, "25 kN ↓ at B2"),
            _load(3, 4, 15, -90, "15 kN ↓ at B3"),
            _load(4, 6, 10, 0, "10 kN → wind at T1"),
        ],
        "teaching_notes": [
            "n = 8, m = 13, r = 3 → m + r = 16 = 2n; rank(A) = 16 confirms statically determinate and stable.",
            "The horizontal wind load produces a horizontal reaction at the pin B0 only (the roller at B4 is free to slide horizontally).",
            "Member B0–T1 and the verticals B1–T1, B2–T2, B3–T3 carry the load path towards the supports; the top chord is in compression.",
        ],
    },
    {
        "id": "braced-square",
        "name": "Braced square (indeterminate)",
        "description": (
            "A square panel with both diagonals: 4 nodes, 6 members and 3 reaction components → m + r = 9 > 2n = 8. "
            "One redundant member makes the structure statically indeterminate to degree 1."
        ),
        "category": "Indeterminate truss",
        "nodes": [_node(1, 0, 0, "A"), _node(2, 4, 0, "B"), _node(3, 4, 3, "C"), _node(4, 0, 3, "D")],
        "members": [
            _member(1, 1, 2),
            _member(2, 2, 3),
            _member(3, 3, 4),
            _member(4, 4, 1),
            _member(5, 1, 3),
            _member(6, 2, 4),
        ],
        "supports": [_support(1, 1, "pin"), _support(2, 2, "roller", "y")],
        "loads": [_load(1, 3, 12, -90, "12 kN ↓ at C")],
        "teaching_notes": [
            "rank(A) = 2n = 8, so the structure is stable, but there are 9 unknowns for 8 equations: degree of indeterminacy = 1.",
            "Equilibrium alone cannot separate the force in member 1–3 from member 2–4; a self-stress state exists in the null space of A.",
            "STRUCTURA reports the minimum-norm representative X = A⁺B and flags clearly that it is not unique. Compatible member stiffness (EA) would be needed for the true force distribution.",
        ],
    },
    {
        "id": "four-bar-mechanism",
        "name": "Four-bar panel (mechanism)",
        "description": (
            "A rectangular four-bar linkage: 4 nodes, 4 members (no diagonal), pin at A and roller at B → "
            "m + r = 7 < 2n = 8. The panel can sway sideways — it is a mechanism, not a truss."
        ),
        "category": "Mechanism",
        "nodes": [_node(1, 0, 0, "A"), _node(2, 4, 0, "B"), _node(3, 4, 3, "C"), _node(4, 0, 3, "D")],
        "members": [_member(1, 1, 2), _member(2, 2, 3), _member(3, 3, 4), _member(4, 4, 1)],
        "supports": [_support(1, 1, "pin"), _support(2, 2, "roller", "y")],
        "loads": [_load(1, 3, 10, -90, "10 kN ↓ at C")],
        "teaching_notes": [
            "A rectangle without a diagonal is a four-bar linkage: joints C and D can sway horizontally together while every member keeps its length.",
            "rank(A) = 7 < 2n = 8, so there is one mechanism (rows − rank = 1) and the reduced stiffness matrix K_ff has one zero eigenvalue.",
            "The vertical load at C does no work on the sway mode, so equilibrium happens to be consistent and the forces are still found — but the configuration is unstable. A horizontal load at C would excite the mechanism and make the system inconsistent.",
        ],
    },
]


def get_templates() -> list[dict[str, Any]]:
    """Return deep copies of every template (safe to mutate)."""
    return copy.deepcopy(TEMPLATES)


def get_template(template_id: str) -> dict[str, Any] | None:
    for template in TEMPLATES:
        if template["id"] == template_id:
            return copy.deepcopy(template)
    return None
