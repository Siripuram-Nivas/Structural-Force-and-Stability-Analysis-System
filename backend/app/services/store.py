"""File-backed project store for user-saved structures.

A tiny JSON document (``data/structures.json``) is used instead of an external
database so that the application is easy to run and inspect.  All access goes
through :class:`StructureStore`, which serialises writes with a lock and
performs atomic replaces (write to ``*.tmp`` then ``os.replace``).
"""

from __future__ import annotations

import copy
import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

from .normalize import normalize_structure

__all__ = [
    "StructureStore",
    "StructureStoreError",
    "StructureNotFound",
    "StructureExists",
    "default_store_path",
    "StructureSummary",
]

Record = dict[str, Any]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def default_store_path() -> Path:
    """Location of the JSON store (override with the ``STRUCTURA_DATA_FILE`` env variable)."""
    override = os.environ.get("STRUCTURA_DATA_FILE")
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[2] / "data" / "structures.json"


class StructureStoreError(Exception):
    """Base class for store errors."""


class StructureNotFound(StructureStoreError):
    def __init__(self, structure_id: str):
        super().__init__(f"Structure '{structure_id}' was not found.")
        self.structure_id = structure_id


class StructureExists(StructureStoreError):
    def __init__(self, structure_id: str):
        super().__init__(f"A structure with id '{structure_id}' already exists.")
        self.structure_id = structure_id


def summarize(record: Mapping[str, Any]) -> dict[str, Any]:
    """Compact representation for list endpoints."""
    return {
        "id": record.get("id"),
        "name": record.get("name", "Untitled structure"),
        "description": record.get("description", ""),
        "category": record.get("category"),
        "node_count": len(record.get("nodes") or []),
        "member_count": len(record.get("members") or []),
        "support_count": len(record.get("supports") or []),
        "load_count": len(record.get("loads") or []),
        "createdAt": record.get("createdAt"),
        "updatedAt": record.get("updatedAt"),
    }


# Backwards-friendly alias used in type hints of the API layer.
StructureSummary = dict[str, Any]


class StructureStore:
    """Thread-safe JSON persistence for structures."""

    def __init__(self, path: str | os.PathLike[str] | None = None):
        self.path = Path(path) if path is not None else default_store_path()
        self._lock = threading.RLock()

    # ----------------------------------------------------------------------------------
    # Low-level persistence
    # ----------------------------------------------------------------------------------
    def _load(self) -> dict[str, Record]:
        if not self.path.exists():
            return {}
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            # Corrupt or unreadable file: move it aside instead of overwriting data silently.
            backup = self.path.with_suffix(self.path.suffix + ".corrupt")
            try:
                os.replace(self.path, backup)
            except OSError:
                pass
            return {}
        records: dict[str, Record] = {}
        items = raw.get("structures", []) if isinstance(raw, dict) else raw if isinstance(raw, list) else []
        for item in items:
            if isinstance(item, Mapping) and isinstance(item.get("id"), str):
                records[item["id"]] = normalize_structure(item) | {
                    "id": item["id"],
                    "createdAt": item.get("createdAt"),
                    "updatedAt": item.get("updatedAt"),
                }
        return records

    def _save(self, records: dict[str, Record]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = {"version": 1, "updatedAt": _now(), "structures": list(records.values())}
        temporary = self.path.with_suffix(self.path.suffix + ".tmp")
        temporary.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(temporary, self.path)

    # ----------------------------------------------------------------------------------
    # Public API
    # ----------------------------------------------------------------------------------
    def list(self) -> list[dict[str, Any]]:
        """Summaries of all saved structures, most recently updated first."""
        with self._lock:
            records = self._load()
        summaries = [summarize(record) for record in records.values()]
        summaries.sort(key=lambda item: item.get("updatedAt") or "", reverse=True)
        return summaries

    def count(self) -> int:
        with self._lock:
            return len(self._load())

    def get(self, structure_id: str) -> Record:
        with self._lock:
            records = self._load()
        if structure_id not in records:
            raise StructureNotFound(structure_id)
        return copy.deepcopy(records[structure_id])

    def create(self, payload: Mapping[str, Any] | Any) -> Record:
        """Create and persist a structure.  Uses ``payload.id`` when supplied and free."""
        data = normalize_structure(payload)
        requested_id = data.get("id")
        structure_id = str(requested_id).strip() if isinstance(requested_id, str) and requested_id.strip() else None
        # Avoid path-hostile / ambiguous ids.
        if structure_id is not None and (len(structure_id) > 64 or any(ch in structure_id for ch in "/\\\n\r\t")):
            raise StructureStoreError("Structure id must be at most 64 characters and must not contain slashes or control characters.")
        with self._lock:
            records = self._load()
            if structure_id is None:
                structure_id = uuid.uuid4().hex[:12]
                while structure_id in records:
                    structure_id = uuid.uuid4().hex[:12]
            elif structure_id in records:
                raise StructureExists(structure_id)
            now = _now()
            record: Record = {**data, "id": structure_id, "createdAt": now, "updatedAt": now}
            records[structure_id] = record
            self._save(records)
            return copy.deepcopy(record)

    def update(self, structure_id: str, payload: Mapping[str, Any] | Any) -> Record:
        """Replace the content of an existing structure, keeping ``createdAt``."""
        data = normalize_structure(payload)
        with self._lock:
            records = self._load()
            if structure_id not in records:
                raise StructureNotFound(structure_id)
            now = _now()
            record: Record = {
                **data,
                "id": structure_id,
                "createdAt": records[structure_id].get("createdAt"),
                "updatedAt": now,
            }
            records[structure_id] = record
            self._save(records)
            return copy.deepcopy(record)

    def delete(self, structure_id: str) -> None:
        with self._lock:
            records = self._load()
            if structure_id not in records:
                raise StructureNotFound(structure_id)
            del records[structure_id]
            self._save(records)
