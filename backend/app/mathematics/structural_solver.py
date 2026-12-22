"""Structural modelling — 2D pin-jointed truss, method of joints, stability analysis.

Static equilibrium model
------------------------
Every joint must satisfy::

    Σ Fx = 0        Σ Fy = 0

Unknowns (vector ``X``):

1. axial force ``T_k`` of every member ``k`` (kN), **tension positive**,
2. one reaction component per constrained degree of freedom, in global
   +x / +y direction (force of the support **on** the structure).

Sign convention: a member in tension *pulls* each of its end joints towards
the other end.  With ``e = (c, s)`` the unit vector from node ``a`` to node
``b`` and ``L = |b − a|``, member ``k`` contributes ``+T_k·e`` at joint ``a``
and ``−T_k·e`` at joint ``b``.  External loads ``F_ext`` are moved to the
right-hand side: ``A X = B`` with ``B = −F_ext``.  Columns of ``A`` are
therefore the joint-equilibrium coefficients of the unknowns, and

* a **pin** support adds two columns (``+1`` in the x and y row of its node),
* a **roller** support adds one column in its reaction direction
  (``axis = "y"`` → vertical reaction, ``axis = "x"`` → horizontal reaction).

Classification (rank based, after ``rank(A)`` and ``rank([A | b])``):

======================================  =====================================================
``rank(A) = rank([A|b])`` and m + r = 2n  statically determinate & stable → unique solution
``rank(A) = 2n`` and m + r > 2n          statically indeterminate (degree m + r − 2n)
``rank(A) < 2n``                         unstable: ``2n − rank(A)`` independent mechanisms
``rank(A) < rank([A|b])``                inconsistent: no equilibrium solution for these loads
======================================  =====================================================

For indeterminate but consistent systems the equilibrium equations have
infinitely many solutions; STRUCTURA reports the minimum-norm representative
``X = A⁺B`` and says explicitly that it is not unique (self-stress states
span the null space; member stiffness/compatibility is needed for uniqueness).

The **stiffness matrix** used in the eigenvalue laboratory is assembled
separately (:func:`assemble_stiffness`) and is *not* used for the static
solution.  It assumes linear elastic axial-only members and small
displacements, with ``EA`` per member taken from the member property.
"""

from __future__ import annotations

import math
from typing import Any, Mapping, Sequence

import numpy as np

from .exceptions import MathError
from .gaussian import gaussian_elimination
from .lu_decomposition import lu_solve
from .matrices import matrix_rank
from .vectors import COMPONENT_ZERO_TOL, decompose_load, loads_resultant
from .verification import DEFAULT_VERIFY_TOL, global_equilibrium, verify_linear_solution

__all__ = [
    "SIGN_CONVENTION",
    "validate_structure",
    "require_valid_structure",
    "build_system",
    "analyze_structure",
    "assemble_stiffness",
    "connected_components",
]

SIGN_CONVENTION = (
    "Tension is positive: a member in tension pulls each end joint towards the other end "
    "(force T·(unit vector along the member)); compression is negative. Support reactions are "
    "forces exerted by the support on the structure, positive in the global +x / +y directions."
)

_UNKNOWN_KINDS = ("member", "reaction")


# --------------------------------------------------------------------------------------
# Small validation helpers
# --------------------------------------------------------------------------------------
def _is_int(value: Any) -> bool:
    return isinstance(value, (int, np.integer)) and not isinstance(value, bool)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float, np.integer, np.floating)) and not isinstance(value, bool)


def _issues(
    severity: str, code: str, message: str, entity: str | None = None, entity_id: Any = None
) -> dict[str, Any]:
    issue: dict[str, Any] = {"severity": severity, "code": code, "message": message}
    if entity is not None:
        issue["entity"] = entity
    if entity_id is not None:
        issue["entity_id"] = entity_id
    return issue


def _get_list(structure: Any, key: str) -> list[Any]:
    if isinstance(structure, Mapping):
        value = structure.get(key, [])
    else:
        value = getattr(structure, key, [])
    return list(value) if isinstance(value, (list, tuple)) else []


# --------------------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------------------
def validate_structure(structure: Any) -> dict[str, Any]:
    """Check a structure definition and report errors / warnings.

    Returns ``{"valid", "errors", "warnings", "counts"}``.  This function
    never raises for malformed user input: every problem becomes an issue
    with a stable ``code`` so the client can display it.
    """
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    if not isinstance(structure, Mapping):
        errors.append(_issues("error", "INVALID_STRUCTURE", "Structure definition must be an object."))
        return {"valid": False, "errors": errors, "warnings": warnings, "counts": _counts(0, 0, 0, 0, 0)}

    nodes = _get_list(structure, "nodes")
    members = _get_list(structure, "members")
    supports = _get_list(structure, "supports")
    loads = _get_list(structure, "loads")

    # ---- Nodes -------------------------------------------------------------------------
    node_ids: set[int] = set()
    coordinates: dict[int, tuple[float, float]] = {}
    for index, node in enumerate(nodes):
        label = f"node[{index}]"
        if not isinstance(node, Mapping):
            errors.append(_issues("error", "INVALID_NODE", f"{label} must be an object with id, x and y.", "node", index))
            continue
        node_id = node.get("id")
        if not _is_int(node_id):
            errors.append(_issues("error", "INVALID_NODE_ID", f"{label} has a non-integer id ({node_id!r}).", "node", index))
            continue
        node_id = int(node_id)
        if node_id in node_ids:
            errors.append(_issues("error", "DUPLICATE_NODE_ID", f"Node id {node_id} is used more than once.", "node", node_id))
            continue
        x, y = node.get("x"), node.get("y")
        if not (_is_number(x) and _is_number(y) and math.isfinite(float(x)) and math.isfinite(float(y))):
            errors.append(
                _issues("error", "INVALID_NODE_COORDINATES", f"Node {node_id} must have finite numeric coordinates (x, y).", "node", node_id)
            )
            continue
        node_ids.add(node_id)
        coordinates[node_id] = (float(x), float(y))

    if len(nodes) < 2:
        errors.append(_issues("error", "TOO_FEW_NODES", "A truss needs at least two nodes.", "structure"))
    if len(nodes) > 80:
        errors.append(_issues("error", "TOO_MANY_NODES", "STRUCTURA is an educational tool limited to 80 nodes per structure.", "structure"))
    coincident_seen: set[tuple[int, int]] = set()
    id_list = sorted(node_ids)
    for i in range(len(id_list)):
        for j in range(i + 1, len(id_list)):
            a, b = id_list[i], id_list[j]
            if math.hypot(coordinates[a][0] - coordinates[b][0], coordinates[a][1] - coordinates[b][1]) <= 1e-9 and (a, b) not in coincident_seen:
                warnings.append(
                    _issues(
                        "warning",
                        "COINCIDENT_NODES",
                        f"Nodes {a} and {b} occupy the same coordinates; members between them would have zero length.",
                        "node",
                        b,
                    )
                )
                coincident_seen.add((a, b))

    # ---- Members ------------------------------------------------------------------------
    member_ids: set[int] = set()
    member_pairs: dict[tuple[int, int], int] = {}
    graph: dict[int, set[int]] = {node_id: set() for node_id in node_ids}
    members_ok_for_graph = True
    for index, member in enumerate(members):
        label = f"member[{index}]"
        if not isinstance(member, Mapping):
            errors.append(_issues("error", "INVALID_MEMBER", f"{label} must be an object with id and nodes [a, b].", "member", index))
            members_ok_for_graph = False
            continue
        member_id = member.get("id", index + 1)
        if not _is_int(member_id):
            errors.append(_issues("error", "INVALID_MEMBER_ID", f"{label} has a non-integer id ({member_id!r}).", "member", index))
            members_ok_for_graph = False
            continue
        member_id = int(member_id)
        if member_id in member_ids:
            errors.append(_issues("error", "DUPLICATE_MEMBER_ID", f"Member id {member_id} is used more than once.", "member", member_id))
            continue
        member_ids.add(member_id)
        pair = member.get("nodes")
        if not isinstance(pair, (list, tuple)) or len(pair) != 2 or not all(_is_int(v) for v in pair):
            errors.append(
                _issues("error", "INVALID_MEMBER_NODES", f"Member {member_id} must reference exactly two node ids: nodes = [a, b].", "member", member_id)
            )
            members_ok_for_graph = False
            continue
        a, b = int(pair[0]), int(pair[1])
        if a == b:
            errors.append(_issues("error", "MEMBER_SELF_LOOP", f"Member {member_id} connects node {a} to itself.", "member", member_id))
            continue
        missing = [n for n in (a, b) if n not in node_ids]
        if missing:
            errors.append(
                _issues(
                    "error",
                    "MEMBER_INVALID_NODE",
                    f"Member {member_id} references node {missing[0]}, which does not exist.",
                    "member",
                    member_id,
                )
            )
            members_ok_for_graph = False
            continue
        length = math.hypot(coordinates[b][0] - coordinates[a][0], coordinates[b][1] - coordinates[a][1])
        if length <= 1e-9:
            errors.append(
                _issues("error", "MEMBER_ZERO_LENGTH", f"Member {member_id} (nodes {a}–{b}) has zero length.", "member", member_id)
            )
            continue
        key = (min(a, b), max(a, b))
        if key in member_pairs:
            errors.append(
                _issues(
                    "error",
                    "DUPLICATE_MEMBER",
                    f"Member {member_id} duplicates member {member_pairs[key]} between nodes {a} and {b}.",
                    "member",
                    member_id,
                )
            )
            continue
        member_pairs[key] = member_id
        ea = member.get("EA", 20000.0)
        if not (_is_number(ea) and math.isfinite(float(ea)) and float(ea) > 0):
            errors.append(
                _issues("error", "INVALID_MEMBER_EA", f"Member {member_id} must have a positive axial rigidity EA (kN).", "member", member_id)
            )
        graph[a].add(b)
        graph[b].add(a)

    if len(members) == 0:
        errors.append(_issues("error", "NO_MEMBERS", "The structure has no members. Connect nodes with at least one member.", "structure"))

    # ---- Supports -----------------------------------------------------------------------
    reaction_components = 0
    support_nodes: dict[int, int] = {}
    for index, support in enumerate(supports):
        if not isinstance(support, Mapping):
            errors.append(_issues("error", "INVALID_SUPPORT", f"support[{index}] must be an object with node and type.", "support", index))
            continue
        node_id = support.get("node")
        if not _is_int(node_id) or int(node_id) not in node_ids:
            errors.append(
                _issues("error", "SUPPORT_INVALID_NODE", f"Support references node {node_id!r}, which does not exist.", "support", index)
            )
            continue
        node_id = int(node_id)
        kind = support.get("type")
        if kind not in ("pin", "roller"):
            errors.append(
                _issues("error", "INVALID_SUPPORT_TYPE", f"Support at node {node_id} has type {kind!r}; use 'pin' or 'roller'.", "support", index)
            )
            continue
        axis = support.get("axis", "y") if kind == "roller" else None
        if kind == "roller" and axis not in ("x", "y"):
            errors.append(
                _issues("error", "INVALID_ROLLER_AXIS", f"Roller support at node {node_id} has axis {axis!r}; use 'y' (vertical reaction) or 'x' (horizontal reaction).", "support", index)
            )
            continue
        if node_id in support_nodes:
            warnings.append(
                _issues(
                    "warning",
                    "MULTIPLE_SUPPORTS_AT_NODE",
                    f"Node {node_id} has more than one support; the extra constraint may be redundant.",
                    "support",
                    node_id,
                )
            )
        support_nodes[node_id] = support_nodes.get(node_id, 0) + 1
        reaction_components += 2 if kind == "pin" else 1

    if len(supports) == 0:
        errors.append(_issues("error", "NO_SUPPORTS", "The structure has no supports. Add at least one pin or roller support.", "structure"))

    # ---- Loads ----------------------------------------------------------------------------
    load_count = 0
    for index, load in enumerate(loads):
        if not isinstance(load, Mapping):
            errors.append(_issues("error", "INVALID_LOAD", f"load[{index}] must be an object with node, magnitude and angle_deg.", "load", index))
            continue
        load_id = load.get("id", index + 1)
        node_id = load.get("node")
        if not _is_int(node_id) or int(node_id) not in node_ids:
            errors.append(
                _issues("error", "LOAD_INVALID_NODE", f"Load {load_id} references node {node_id!r}, which does not exist.", "load", load_id)
            )
            continue
        magnitude = load.get("magnitude")
        angle = load.get("angle_deg")
        if not (_is_number(magnitude) and math.isfinite(float(magnitude))):
            errors.append(_issues("error", "INVALID_LOAD_MAGNITUDE", f"Load {load_id} magnitude must be a finite number (kN).", "load", load_id))
            continue
        if float(magnitude) < 0:
            errors.append(
                _issues("error", "NEGATIVE_LOAD_MAGNITUDE", f"Load {load_id} has negative magnitude {magnitude}; use the angle to set the direction.", "load", load_id)
            )
            continue
        if not (_is_number(angle) and math.isfinite(float(angle))):
            errors.append(_issues("error", "INVALID_LOAD_ANGLE", f"Load {load_id} angle must be a finite number (degrees).", "load", load_id))
            continue
        if float(magnitude) == 0:
            warnings.append(
                _issues("warning", "ZERO_LOAD", f"Load {load_id} has zero magnitude and does not affect the analysis.", "load", load_id)
            )
        else:
            load_count += 1

    # ---- Connectivity -----------------------------------------------------------------------
    components: list[list[int]] = []
    if members_ok_for_graph and node_ids:
        components = connected_components(node_ids, graph)
        if len(components) > 1 and len(members) > 0:
            described = "; ".join("{" + ", ".join(str(n) for n in comp) + "}" for comp in components)
            errors.append(
                _issues(
                    "error",
                    "DISCONNECTED_STRUCTURE",
                    f"The structure has {len(components)} disconnected parts: {described}. Every node must belong to one connected framework.",
                    "structure",
                )
            )

    counts = _counts(len(node_ids), len(member_pairs), len(supports), load_count, reaction_components)
    counts["disconnected_parts"] = max(1, len(components)) if node_ids else 0
    if errors:
        counts["unknowns"] = 0
        counts["equations"] = 0
    return {"valid": len(errors) == 0, "errors": errors, "warnings": warnings, "counts": counts}


def _counts(nodes: int, members: int, supports: int, loads: int, reactions: int) -> dict[str, int]:
    unknowns = members + reactions
    equations = 2 * nodes
    return {
        "nodes": nodes,
        "members": members,
        "supports": supports,
        "loads": loads,
        "reaction_components": reactions,
        "unknowns": unknowns,
        "equations": equations,
        "indeterminacy_by_count": unknowns - equations,
    }


def require_valid_structure(structure: Any) -> dict[str, Any]:
    """Validate and raise ``MathError(INVALID_STRUCTURE)`` when errors exist."""
    validation = validate_structure(structure)
    if not validation["valid"]:
        first = validation["errors"][0]
        raise MathError(
            "The structure is invalid: " + first["message"],
            "INVALID_STRUCTURE",
            {"issues": validation["errors"], "warnings": validation["warnings"], "counts": validation["counts"]},
        )
    return validation


def connected_components(node_ids: Sequence[int] | set[int], graph: Mapping[int, set[int]]) -> list[list[int]]:
    """Connected components of the member graph (deterministic order)."""
    visited: set[int] = set()
    components: list[list[int]] = []
    for start in sorted(node_ids):
        if start in visited:
            continue
        stack = [start]
        visited.add(start)
        component: list[int] = []
        while stack:
            current = stack.pop()
            component.append(current)
            for neighbour in sorted(graph.get(current, set()), reverse=True):
                if neighbour not in visited:
                    visited.add(neighbour)
                    stack.append(neighbour)
        components.append(sorted(component))
    return components


# --------------------------------------------------------------------------------------
# System assembly (joint equilibrium equations)
# --------------------------------------------------------------------------------------
def build_system(structure: Mapping[str, Any], tol: float = 1e-9) -> dict[str, Any]:
    """Assemble ``A X = B`` for the truss by joint equilibrium.

    The structure is validated first; an invalid structure raises
    ``MathError(INVALID_STRUCTURE)`` with the list of issues in ``details``.
    """
    validation = require_valid_structure(structure)
    nodes_in = _get_list(structure, "nodes")
    members_in = _get_list(structure, "members")
    supports_in = _get_list(structure, "supports")
    loads_in = _get_list(structure, "loads")

    nodes: list[dict[str, Any]] = []
    for index, node in enumerate(nodes_in):
        nodes.append({"id": int(node["id"]), "x": float(node["x"]), "y": float(node["y"]), "index": index})
    node_index = {node["id"]: node["index"] for node in nodes}
    coordinates = {node["id"]: (node["x"], node["y"]) for node in nodes}
    n = len(nodes)

    members: list[dict[str, Any]] = []
    for index, member in enumerate(members_in):
        a, b = int(member["nodes"][0]), int(member["nodes"][1])
        xa, ya = coordinates[a]
        xb, yb = coordinates[b]
        dx, dy = xb - xa, yb - ya
        length = math.hypot(dx, dy)
        c, s = dx / length, dy / length
        members.append(
            {
                "index": index,
                "id": int(member["id"]),
                "a": a,
                "b": b,
                "ia": node_index[a],
                "ib": node_index[b],
                "dx": dx,
                "dy": dy,
                "length": length,
                "c": c,
                "s": s,
                "angle_deg": math.degrees(math.atan2(dy, dx)),
                "EA": float(member.get("EA", 20000.0)),
                "symbol": f"T{int(member['id'])}",
            }
        )
    m = len(members)

    reactions: list[dict[str, Any]] = []
    for support in supports_in:
        node_id = int(support["node"])
        kind = support["type"]
        if kind == "pin":
            components = ("x", "y")
        else:
            components = (support.get("axis", "y"),)
        for component in components:
            reactions.append(
                {
                    "index": len(reactions),
                    "column": m + len(reactions),
                    "node": node_id,
                    "node_index": node_index[node_id],
                    "component": component,
                    "support_type": kind,
                    "symbol": f"R{node_id}{component}",
                }
            )
    r = len(reactions)
    cols = m + r
    rows = 2 * n
    A = np.zeros((rows, cols), dtype=float)
    b = np.zeros(rows, dtype=float)

    for member in members:
        col = member["index"]
        ia, ib, c, s = member["ia"], member["ib"], member["c"], member["s"]
        A[2 * ia, col] += c
        A[2 * ia + 1, col] += s
        A[2 * ib, col] -= c
        A[2 * ib + 1, col] -= s
    for reaction in reactions:
        row = 2 * reaction["node_index"] + (0 if reaction["component"] == "x" else 1)
        A[row, reaction["column"]] = 1.0

    decomposed_loads: list[dict[str, Any]] = []
    for load in loads_in:
        item = decompose_load(load)
        if item["node"] not in node_index:
            raise MathError(f"Load references unknown node {item['node']}.", "LOAD_INVALID_NODE")
        decomposed_loads.append(item)
        i = node_index[item["node"]]
        b[2 * i] -= item["fx"]
        b[2 * i + 1] -= item["fy"]

    # Remove negative zero noise in A / b.
    A[np.abs(A) < 1e-15] = 0.0
    b[np.abs(b) < 1e-15] = 0.0

    unknowns: list[dict[str, Any]] = []
    for member in members:
        unknowns.append(
            {
                "index": member["index"],
                "symbol": member["symbol"],
                "kind": "member",
                "ref_id": member["id"],
                "description": f"Axial force in member {member['id']} (nodes {member['a']}–{member['b']}); + tension, − compression",
                "unit": "kN",
            }
        )
    for reaction in reactions:
        unknowns.append(
            {
                "index": reaction["column"],
                "symbol": reaction["symbol"],
                "kind": "reaction",
                "node": reaction["node"],
                "component": reaction["component"],
                "support_type": reaction["support_type"],
                "description": (
                    f"{'Horizontal' if reaction['component'] == 'x' else 'Vertical'} reaction at node {reaction['node']} "
                    f"({'pin' if reaction['support_type'] == 'pin' else 'roller'} support); + global {reaction['component']} direction"
                ),
                "unit": "kN",
            }
        )

    equations: list[dict[str, Any]] = []
    for node in nodes:
        i = node["index"]
        equations.append({"row": 2 * i, "node": node["id"], "axis": "x", "label": f"ΣFx at node {node['id']} = 0"})
        equations.append({"row": 2 * i + 1, "node": node["id"], "axis": "y", "label": f"ΣFy at node {node['id']} = 0"})

    return {
        "A": A,
        "b": b,
        "nodes": nodes,
        "node_index": node_index,
        "coordinates": coordinates,
        "members": members,
        "reactions": reactions,
        "loads": decomposed_loads,
        "unknowns": unknowns,
        "equations": equations,
        "counts": {
            **validation["counts"],
            "unknowns": cols,
            "equations": rows,
            "reaction_components": r,
            "indeterminacy_by_count": cols - rows,
        },
        "shape": {"rows": rows, "cols": cols},
        "tolerance": tol,
    }


# --------------------------------------------------------------------------------------
# Static analysis
# --------------------------------------------------------------------------------------
def _clean(value: float, digits: int = 10) -> float:
    number = float(value)
    if not math.isfinite(number):
        return number
    if abs(number) < 1e-11:
        return 0.0
    rounded = round(number, digits)
    return 0.0 if rounded == 0 else rounded


def _matrix_list(matrix: np.ndarray, tol: float = 1e-12) -> list[list[float]]:
    """JSON-friendly copy of a matrix with numerical zeros cleaned."""
    scale = max(1.0, float(np.max(np.abs(matrix))) if matrix.size else 1.0)
    cleaned = np.where(np.abs(matrix) <= tol * scale, 0.0, matrix)
    return [[float(_clean(v, 12)) for v in row] for row in cleaned]


def _vector_list(vector: np.ndarray, tol: float = 1e-12) -> list[float]:
    scale = max(1.0, float(np.max(np.abs(vector))) if vector.size else 1.0)
    return [float(_clean(v, 12)) if abs(v) > tol * scale else 0.0 for v in vector]


def analyze_structure(structure: Mapping[str, Any], tol: float = 1e-9, verify_tol: float = DEFAULT_VERIFY_TOL) -> dict[str, Any]:
    """Complete static analysis of a 2D pin-jointed truss (see module docstring).

    The result is always a dictionary.  ``ok`` is ``True`` only for a valid
    structure, and ``solution`` is ``None`` whenever no solution exists.
    """
    validation = validate_structure(structure)
    name = structure.get("name", "Untitled structure") if isinstance(structure, Mapping) else "Untitled structure"
    base: dict[str, Any] = {
        "ok": False,
        "status": "invalid",
        "structure_name": name,
        "sign_convention": SIGN_CONVENTION,
        "validation": validation,
        "issues": validation["errors"] + validation["warnings"],
        "counts": validation["counts"],
        "warnings": [w["message"] for w in validation["warnings"]],
        "message": "",
        "solution": None,
        "unique": False,
        "stable": False,
        "consistent": False,
        "member_forces": [],
        "reactions": [],
        "verification": None,
    }
    if not validation["valid"]:
        base["message"] = "The structure cannot be analysed: " + validation["errors"][0]["message"]
        return base

    system = build_system(structure, tol=tol)
    A: np.ndarray = system["A"]
    b: np.ndarray = system["b"]
    rows, cols = A.shape
    n = len(system["nodes"])
    m = len(system["members"])
    r = len(system["reactions"])

    rank_A = matrix_rank(A, tol=tol)
    augmented = np.hstack([A, b.reshape(-1, 1)])
    rank_aug = matrix_rank(augmented, tol=tol)
    consistent = bool(rank_A == rank_aug)
    stable = bool(rank_A == rows)
    nullity = cols - rank_A
    mechanisms = rows - rank_A

    if stable:
        classification_kind = "determinate" if cols == rows else "indeterminate"
        indeterminacy = max(0, cols - rows)
        self_stress = max(0, cols - rows)
    else:
        classification_kind = "unstable"
        indeterminacy = 0
        self_stress = max(0, nullity - mechanisms)

    if not consistent:
        status = "inconsistent"
    elif not stable:
        status = "unstable"
    else:
        status = classification_kind

    classification = {
        "kind": classification_kind,
        "status": status,
        "stable": stable,
        "consistent": consistent,
        "degree_of_indeterminacy": int(indeterminacy),
        "mechanism_count": int(mechanisms),
        "self_stress_dimension": int(self_stress),
        "nullity": int(nullity),
        "rank": int(rank_A),
        "augmented_rank": int(rank_aug),
        "equations": int(rows),
        "unknowns": int(cols),
        "maxwell_count": {
            "members": m,
            "reactions": r,
            "unknowns": cols,
            "equations": rows,
            "difference": cols - rows,
            "statement": "m + r compared with 2n (necessary count condition, not sufficient for stability)",
        },
    }

    warnings: list[str] = [w["message"] for w in validation["warnings"]]
    if classification_kind == "determinate":
        verdict = (
            f"Statically determinate and stable: {cols} unknowns (m + r = {m} + {r}) equal {rows} equilibrium equations "
            f"and rank(A) = {rank_A} = 2n. The solution is unique."
        )
    elif classification_kind == "indeterminate":
        verdict = (
            f"Statically indeterminate to degree {indeterminacy}: rank(A) = {rank_A} = 2n (stable, no mechanisms) but "
            f"m + r = {cols} > 2n = {rows}. Self-stress states: {self_stress}. Member forces are not uniquely determined "
            "by equilibrium alone; a stiffness/compatibility analysis would be required. STRUCTURA reports the minimum-norm solution."
        )
        warnings.append(
            "Statically indeterminate structure: the equilibrium solution is not unique. The displayed forces form the "
            "minimum-norm representative A⁺B; self-stress states can be added without changing equilibrium."
        )
    else:
        verdict = (
            f"Unstable configuration: rank(A) = {rank_A} < 2n = {rows}, so {mechanisms} independent mechanism(s) / "
            "incompatible load pattern(s) exist. The truss cannot carry arbitrary loads in this configuration."
        )
        warnings.append(
            f"Unstable configuration: {mechanisms} mechanism(s). Check supports, member connectivity and geometry "
            "(a mechanism has a non-trivial displacement mode with no member extension)."
        )
    if not consistent:
        verdict = (
            "No equilibrium solution exists for the applied loads: the system is inconsistent "
            f"(rank(A) = {rank_A} < rank([A | b]) = {rank_aug}). The applied loads excite a mechanism / violate "
            "the compatibility of the supports."
        )
        warnings.append("Inconsistent system: the equations 0 = c (c ≠ 0) have no solution. No forces are reported.")

    result: dict[str, Any] = {
        **base,
        "ok": True,
        "status": status,
        "stable": stable,
        "consistent": consistent,
        "classification": classification,
        "verdict": verdict,
        "counts": system["counts"],
        "shape": {"rows": rows, "cols": cols},
        "A": _matrix_list(A),
        "b": _vector_list(b),
        "unknowns": system["unknowns"],
        "unknown_labels": [u["symbol"] for u in system["unknowns"]],
        "equations": system["equations"],
        "loads": [
            {
                "id": item["id"],
                "node": item["node"],
                "magnitude": item["magnitude"],
                "angle_deg": item["angle_deg"],
                "fx": _clean(item["fx"]),
                "fy": _clean(item["fy"]),
                "direction": item["direction"],
                "quadrant": item["quadrant"],
                "arrow": item["arrow"],
            }
            for item in system["loads"]
        ],
        "load_resultant": loads_resultant(system["loads"]),
        "members": [
            {
                "id": member["id"],
                "a": member["a"],
                "b": member["b"],
                "length": _clean(member["length"]),
                "angle_deg": _clean(member["angle_deg"]),
                "c": _clean(member["c"]),
                "s": _clean(member["s"]),
                "EA": member["EA"],
            }
            for member in system["members"]
        ],
        "warnings": warnings,
        "solver": {"method": None, "unique": False, "status": status},
        "solution": None,
        "solution_labeled": [],
        "member_forces": [],
        "reactions": [],
        "verification": None,
        "joint_equilibrium": [],
    }

    if not consistent:
        result["message"] = verdict
        return result

    # ---- Solve -----------------------------------------------------------------------------
    solution_verified = None
    if rank_A == cols:
        # Full column rank and consistent → unique solution.
        unique = True
        if cols == rows:
            lu_result = lu_solve(A, b, tol=tol, verify_tol=verify_tol)
            x = np.array(lu_result["solution"], dtype=float)
            method = "LU decomposition with partial pivoting (Doolittle, PA = LU)"
            solver_details = {
                "name": "LU decomposition (unique solution)",
                "determinant": lu_result.get("determinant"),
            }
        else:
            gauss = gaussian_elimination(A, b, tol=tol, verify_tol=verify_tol)
            if gauss["solution"] is None:
                raise MathError("Unexpected failure while solving a consistent full-column-rank system.", "SOLVER_FAILURE")
            x = np.array(gauss["solution"], dtype=float)
            method = "Gaussian elimination with partial pivoting (rectangular full-column-rank system)"
            solver_details = {"name": "Gaussian elimination (unique solution)"}
        del solution_verified
        solution_verified = verify_linear_solution(A, b, x, method, verify_tol, unique=True)
    else:
        unique = False
        method = "Minimum-norm least squares via SVD pseudo-inverse (X = A⁺B)"
        x = np.linalg.pinv(A) @ b
        solver_details = {
            "name": "Moore-Penrose pseudo-inverse solution",
            "note": "Non-unique: any X = X_min + z with z in null(A) also satisfies AX = B.",
            "null_space_dimension": int(nullity),
        }
        solution_verified = verify_linear_solution(A, b, x, method, verify_tol, unique=False)

    residual_vector = A @ x - b
    force_scale = max(1.0, float(np.max(np.abs(x[:m]))) if m else 1.0)
    zero_tol = max(1e-9, 1e-8 * force_scale)

    member_forces: list[dict[str, Any]] = []
    for member in system["members"]:
        force = float(x[member["index"]])
        if force > zero_tol:
            classification_text = "tension"
        elif force < -zero_tol:
            classification_text = "compression"
        else:
            classification_text = "zero-force"
            if abs(force) <= 1e-6:
                force = 0.0
        member_forces.append(
            {
                "id": member["id"],
                "symbol": member["symbol"],
                "a": member["a"],
                "b": member["b"],
                "length": _clean(member["length"]),
                "angle_deg": _clean(member["angle_deg"]),
                "EA": member["EA"],
                "force": _clean(force),
                "abs_force": _clean(abs(force)),
                "classification": classification_text,
                "label": ("T" if classification_text == "tension" else ("C" if classification_text == "compression" else "0")) + f" {abs(force):.3f} kN",
                "description": (
                    f"Member {member['a']}–{member['b']}: "
                    + (
                        f"tension {abs(force):.4g} kN"
                        if classification_text == "tension"
                        else (f"compression {abs(force):.4g} kN" if classification_text == "compression" else "zero force")
                    )
                ),
            }
        )

    reaction_rows: list[dict[str, Any]] = []
    for reaction in system["reactions"]:
        value = float(x[reaction["column"]])
        if abs(value) <= zero_tol:
            value = 0.0
        if reaction["component"] == "x":
            direction = "+x →" if value > 0 else ("−x ←" if value < 0 else "zero")
        else:
            direction = "+y ↑" if value > 0 else ("−y ↓" if value < 0 else "zero")
        reaction_rows.append(
            {
                "symbol": reaction["symbol"],
                "node": reaction["node"],
                "component": reaction["component"],
                "support_type": reaction["support_type"],
                "value": _clean(value),
                "abs_value": _clean(abs(value)),
                "direction": direction,
                "description": (
                    f"{reaction['symbol']} = {value:+.4g} kN acting on node {reaction['node']} in the "
                    f"{'+' if value >= 0 else '−'}{reaction['component']} direction ({reaction['support_type']} support)"
                ),
            }
        )

    coordinates = system["coordinates"]
    equilibrium = global_equilibrium(system["loads"], reaction_rows, coordinates, tol=verify_tol)

    joint_rows: list[dict[str, Any]] = []
    max_joint = 0.0
    for node in system["nodes"]:
        i = node["index"]
        residual_x, residual_y = float(residual_vector[2 * i]), float(residual_vector[2 * i + 1])
        magnitude = max(abs(residual_x), abs(residual_y))
        max_joint = max(max_joint, magnitude)
        joint_rows.append(
            {
                "node": node["id"],
                "residual_fx": _clean(residual_x, 12),
                "residual_fy": _clean(residual_y, 12),
                "residual_inf": _clean(magnitude, 12),
                "ok": bool(magnitude <= max(1e-12, verify_tol * max(1.0, float(np.linalg.norm(A, np.inf)) * float(np.linalg.norm(x, np.inf))))),
            }
        )
    joint_bound = max(1e-12, verify_tol * max(1.0, float(np.linalg.norm(A, np.inf)) * float(np.linalg.norm(x, np.inf)) + float(np.linalg.norm(b, np.inf))))

    checks: list[dict[str, Any]] = []
    for check in solution_verified["checks"]:
        checks.append(check)
    for check in equilibrium["checks"]:
        checks.append(
            {
                "name": f"Global equilibrium: {check['name']}",
                "value": check["value"],
                "bound": check["bound"],
                "passed": check["passed"],
                "detail": "Sum over all applied loads and all support reactions acting on the structure.",
            }
        )
    checks.append(
        {
            "name": "Joint equilibrium (max residual over all nodes)",
            "value": max_joint,
            "bound": joint_bound,
            "passed": bool(max_joint <= joint_bound),
            "detail": f"‖A·X − B‖∞ = {float(np.max(np.abs(residual_vector))):.3e}; every joint satisfies ΣFx = 0 and ΣFy = 0.",
        }
    )
    verified = bool(all(check["passed"] for check in checks))
    if not verified:
        warnings.append("Verification FAILED: the computed forces do not satisfy equilibrium within tolerance. Do not use this result.")

    result.update(
        ok=True,
        unique=bool(unique),
        solver={
            "method": method,
            "unique": bool(unique),
            **solver_details,
        },
        solution=[_clean(v) for v in x],
        solution_labeled=[
            {
                "index": unknown["index"],
                "symbol": unknown["symbol"],
                "value": _clean(float(x[unknown["index"]])),
                "kind": unknown["kind"],
                "unit": "kN",
            }
            for unknown in system["unknowns"]
        ],
        member_forces=member_forces,
        reactions=reaction_rows,
        verification={
            "verified": verified,
            "status": "verified" if verified else "failed",
            "checks": checks,
            "linear_system": solution_verified,
            "equilibrium": equilibrium,
            "joint_residual_max": _clean(max_joint, 12),
            "joint_residual_bound": joint_bound,
            "residual_inf": float(np.max(np.abs(residual_vector))),
            "residual_2": float(np.linalg.norm(residual_vector)),
            "tolerance": verify_tol,
            "message": (
                "All equilibrium checks passed: residual, independent NumPy solution and global equilibrium agree."
                if verified
                else "Verification FAILED — at least one equilibrium check did not pass."
            ),
        },
        joint_equilibrium=joint_rows,
        message=verdict,
    )
    return result


# --------------------------------------------------------------------------------------
# Stiffness matrix (used ONLY for eigenvalue / stability indicator analysis)
# --------------------------------------------------------------------------------------
def assemble_stiffness(structure: Mapping[str, Any], tol: float = 1e-9) -> dict[str, Any]:
    """Assemble the global 2D truss stiffness matrix and reduce constrained DOFs.

    Assumptions (documented for the eigenvalue laboratory):

    * pin-jointed (axial-only) linear elastic members, small displacements,
    * each member is a uniform bar with axial rigidity ``EA`` (kN) from its
      member property and length ``L`` (m), stiffness ``EA/L`` (kN/m),
    * degrees of freedom: ``u_x, u_y`` per node in global coordinates,
    * constrained DOFs (pin: both; roller: reaction direction only) are
      removed → ``K_ff`` is the stiffness matrix of the free DOFs.
    """
    validation = require_valid_structure(structure)
    del validation, tol
    n = len(_get_list(structure, "nodes"))
    node_ids = [int(node["id"]) for node in _get_list(structure, "nodes")]
    node_index = {node_id: i for i, node_id in enumerate(node_ids)}
    coords = {int(node["id"]): (float(node["x"]), float(node["y"])) for node in _get_list(structure, "nodes")}

    K = np.zeros((2 * n, 2 * n))
    lengths: dict[int, float] = {}
    for member in _get_list(structure, "members"):
        a, b = int(member["nodes"][0]), int(member["nodes"][1])
        xa, ya = coords[a]
        xb, yb = coords[b]
        dx, dy = xb - xa, yb - ya
        length = math.hypot(dx, dy)
        c, s = dx / length, dy / length
        ea = float(member.get("EA", 20000.0))
        k_axial = ea / length
        dofs = [2 * node_index[a], 2 * node_index[a] + 1, 2 * node_index[b], 2 * node_index[b] + 1]
        local = k_axial * np.array(
            [
                [c * c, c * s, -c * c, -c * s],
                [c * s, s * s, -c * s, -s * s],
                [-c * c, -c * s, c * c, c * s],
                [-c * s, -s * s, c * s, s * s],
            ]
        )
        K[np.ix_(dofs, dofs)] += local
        lengths[int(member["id"])] = length

    constrained: set[int] = set()
    for support in _get_list(structure, "supports"):
        i = node_index[int(support["node"])]
        if support["type"] == "pin":
            constrained.update({2 * i, 2 * i + 1})
        elif support.get("axis", "y") == "y":
            constrained.add(2 * i + 1)
        else:
            constrained.add(2 * i)
    free = [dof for dof in range(2 * n) if dof not in constrained]
    dof_labels = []
    for node_id in node_ids:
        dof_labels.extend([f"N{node_id}·u_x", f"N{node_id}·u_y"])
    K_ff = K[np.ix_(free, free)] if free else np.zeros((0, 0))

    return {
        "K": K,
        "K_ff": K_ff,
        "free_dofs": free,
        "constrained_dofs": sorted(constrained),
        "free_dof_labels": [dof_labels[d] for d in free],
        "all_dof_labels": dof_labels,
        "num_nodes": n,
        "num_free_dofs": len(free),
        "num_constrained_dofs": len(constrained),
        "member_lengths": lengths,
        "units": {
            "K": "kN/m",
            "EA": "kN",
            "length": "m",
            "eigenvalue": "kN/m (with unit lumped mass per free DOF: ω² in rad²/s²)",
        },
    }
