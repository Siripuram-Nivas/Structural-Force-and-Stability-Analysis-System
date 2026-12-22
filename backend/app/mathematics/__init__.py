"""STRUCTURA mathematical engine.

Every module in this package is a self-contained, documented numerical routine.
Modules never print, never mutate their inputs and always raise :class:`MathError`
(with a machine readable ``code``) instead of silently returning a wrong value.
"""

from .exceptions import MathError

__all__ = ["MathError"]
