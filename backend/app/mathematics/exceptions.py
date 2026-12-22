"""Shared exception type for the STRUCTURA mathematical engine."""

from __future__ import annotations

from typing import Any


class MathError(ValueError):
    """Error raised by a mathematical routine when a computation cannot be trusted.

    Attributes
    ----------
    message : str
        Human readable explanation suitable for display in the UI.
    code : str
        Stable machine readable identifier (for example ``"SINGULAR_MATRIX"``).
    details : dict
        Optional structured context (offending row, tolerance, ...).
    """

    def __init__(self, message: str, code: str = "MATH_ERROR", details: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.code = code
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "details": self.details}
