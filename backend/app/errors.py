"""Errors in the problem details format (RFC 9457)."""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException

log = logging.getLogger("peerloom")


class Problem(Exception):
    """A refusal that the caller can understand and act on."""

    def __init__(self, status: int, code: str, title: str, **extra: Any) -> None:
        super().__init__(title)
        self.status, self.code, self.title, self.extra = status, code, title, extra


def not_found() -> Problem:
    """The one answer for both "missing" and "in a space you do not belong to"."""
    return Problem(404, "not_found", "Not found")


def is_conflict_of(error: BaseException, constraint: str) -> bool:
    """Whether a database error came from one named constraint."""
    diag = getattr(getattr(error, "orig", None), "diag", None)
    return getattr(diag, "constraint_name", None) == constraint


def _respond(status: int, code: str, title: str, **extra: Any) -> JSONResponse:
    return JSONResponse(
        {"type": "about:blank", "title": title, "status": status, "code": code, **extra},
        status_code=status,
        media_type="application/problem+json",
    )


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    def problem(_: Request, error: Problem) -> JSONResponse:
        return _respond(error.status, error.code, error.title, **error.extra)

    @app.exception_handler(RequestValidationError)
    def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        # The rejected input is left out on purpose, because it can hold a password.
        errors = [
            {"field": ".".join(str(part) for part in item["loc"][1:]), "message": item["msg"]}
            for item in error.errors()
        ]
        return _respond(422, "invalid_input", "Some of the input is not valid", errors=errors)

    @app.exception_handler(HTTPException)
    def http(_: Request, error: HTTPException) -> JSONResponse:
        code = {404: "not_found", 413: "too_large"}.get(error.status_code, "http_error")
        return _respond(error.status_code, code, str(error.detail))

    @app.exception_handler(DBAPIError)
    def database(request: Request, error: DBAPIError) -> JSONResponse:
        state = getattr(error.orig, "sqlstate", None)
        if state in {"40001", "40P01"}:
            request.state.busy = True  # See app/retry.py
            return _respond(409, "try_again", "Someone else was changing this. Try again.")
        # PostgreSQL's own message can quote the row, so only its codes are logged.
        constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        log.error(
            "Database error: %s, state %s, constraint %s, on %s %s",
            type(error.orig).__name__,
            state,
            constraint,
            request.method,
            request.url.path,
        )
        if error.connection_invalidated or state is None or state.startswith(("08", "57")):
            return _respond(503, "unavailable", "The service is not available right now")
        return _respond(500, "internal_error", "Something went wrong")

    @app.exception_handler(Exception)
    def unexpected(_: Request, __: Exception) -> JSONResponse:
        # The server logs the traceback. The caller learns nothing about the cause.
        return _respond(500, "internal_error", "Something went wrong")
