"""Error envelope for the API.

Every error response has the shape::

    {"detail": {"code": "STABLE_CODE", "message": "Human readable text", "details": {...}}}

* Engine ``MathError`` → HTTP 422 with the engine's own code/message/details.
* Request validation errors (wrong JSON types, missing fields, out-of-range
  tolerances) → HTTP 422 with ``code = "VALIDATION_ERROR"``.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ..mathematics.exceptions import MathError

__all__ = ["register_exception_handlers", "error_response", "error_body"]


def error_body(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"detail": {"code": code, "message": message, "details": details or {}}}


def error_response(status_code: int, code: str, message: str, details: dict[str, Any] | None = None) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=error_body(code, message, details))


def _format_loc(loc: tuple[Any, ...] | list[Any]) -> str:
    parts: list[str] = []
    for item in loc:
        if isinstance(item, int):
            if parts:
                parts[-1] = f"{parts[-1]}[{item}]"
            else:
                parts.append(f"[{item}]")
        else:
            parts.append(str(item))
    return ".".join(parts) if parts else "body"


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(MathError)
    async def math_error_handler(_request: Request, exc: MathError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"detail": {"code": exc.code, "message": exc.message, "details": exc.details}},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        errors: list[dict[str, Any]] = []
        for error in exc.errors():
            loc = error.get("loc", ())
            entry: dict[str, Any] = {
                "loc": [str(part) for part in loc],
                "field": _format_loc(loc),
                "message": str(error.get("msg", "Invalid value")),
                "type": str(error.get("type", "value_error")),
            }
            errors.append(entry)
        first = errors[0] if errors else {"field": "body", "message": "Invalid request body"}
        message = f"Request validation failed at '{first['field']}': {first['message']}"
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "code": "VALIDATION_ERROR",
                    "message": message,
                    "details": {"errors": errors},
                }
            },
        )
