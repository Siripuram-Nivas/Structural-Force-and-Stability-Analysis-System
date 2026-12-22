"""Normalisation of structure payloads before they reach the engine or store.

Pydantic validates types; this module fills the optional, human-friendly
defaults (member / support / load ids, roller axis, labels) so that the engine
can rely on every entity having a stable id.  Nothing mathematically relevant
is changed.
"""

from __future__ import annotations

from typing import Any, Mapping

__all__ = ["normalize_structure"]


def _next_id(used: set[int], start: int = 1) -> int:
    candidate = start
    while candidate in used:
        candidate += 1
    return candidate


def normalize_structure(structure: Mapping[str, Any] | Any) -> dict[str, Any]:
    """Return a plain ``dict`` with ids assigned to members, supports and loads."""
    if hasattr(structure, "model_dump"):
        data = structure.model_dump()
    elif isinstance(structure, Mapping):
        data = {key: value for key, value in structure.items()}
    else:
        raise TypeError("structure must be a mapping or a Pydantic model")

    result: dict[str, Any] = {
        "id": data.get("id"),
        "name": data.get("name") or "Untitled structure",
        "description": data.get("description") or "",
        "category": data.get("category"),
        "nodes": [dict(node) for node in (data.get("nodes") or [])],
        "members": [],
        "supports": [],
        "loads": [],
    }

    member_ids: set[int] = {int(m["id"]) for m in (data.get("members") or []) if isinstance(m, Mapping) and m.get("id") is not None}
    for member in data.get("members") or []:
        item = dict(member)
        if item.get("id") is None:
            new_id = _next_id(member_ids)
            member_ids.add(new_id)
            item["id"] = new_id
        if item.get("EA") is None:
            item["EA"] = 20000.0
        result["members"].append(item)

    for index, support in enumerate(data.get("supports") or []):
        item = dict(support)
        item["id"] = item.get("id") if item.get("id") is not None else index + 1
        if item.get("type") == "roller" and item.get("axis") not in ("x", "y"):
            item["axis"] = "y"
        result["supports"].append(item)

    load_ids: set[int] = {int(l["id"]) for l in (data.get("loads") or []) if isinstance(l, Mapping) and l.get("id") is not None}
    for load in data.get("loads") or []:
        item = dict(load)
        if item.get("id") is None:
            new_id = _next_id(load_ids)
            load_ids.add(new_id)
            item["id"] = new_id
        result["loads"].append(item)

    # Keep any extra top-level keys the caller supplied (forward compatibility).
    for key, value in data.items():
        if key not in result:
            result[key] = value
    return result
