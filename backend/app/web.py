"""What every request passes through: size limit, origin check and protective headers."""

import logging
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.deps import SAFE_METHODS
from app.settings import Settings

MAX_BODY = 100_000  # The largest valid request, a full week, is under 10,000 bytes.
API_POLICY = "default-src 'none'; frame-ancestors 'none'"
PAGE_POLICY = (
    # Pictures of videos come from YouTube's own address for them.
    "default-src 'self'; img-src 'self' https://i.ytimg.com; object-src 'none'; base-uri 'none'; "
    "form-action 'self'; frame-ancestors 'none'"
)


class BodyLimit:
    """Stop reading a request that is far larger than any real one."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        size = 0

        async def read() -> Message:
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_BODY:
                raise HTTPException(413, "This request is too large")
            return message

        await self.app(scope, read if scope["type"] == "http" else receive, send)


class NoQueries(logging.Filter):
    """Keep what people search for out of the server's list of requests."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                a.split("?")[0] if isinstance(a, str) and a.startswith("/") else a
                for a in record.args
            )
        return True


_no_queries = NoQueries()


def install_guards(app: FastAPI, settings: Settings) -> None:
    logging.getLogger("uvicorn.access").addFilter(_no_queries)
    # Added first, so that it is the innermost and its refusal gets the usual form.
    app.add_middleware(BodyLimit)

    @app.middleware("http")
    async def guard(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        # Browsers always say where a change comes from. Refuse other sites, including for
        # sign-in, where there is no session yet and so no anti-forgery token.
        origin = request.headers.get("origin")
        if (
            request.method not in SAFE_METHODS
            and origin is not None
            and origin not in settings.allowed_origins
        ):
            title = "This site may not use the API"
            code = "origin_refused"
            response: Response = JSONResponse(
                {"type": "about:blank", "title": title, "status": 403, "code": code},
                status_code=403,
                media_type="application/problem+json",
            )
        else:
            response = await call_next(request)
        headers = response.headers
        headers["X-Content-Type-Options"] = "nosniff"
        headers["Referrer-Policy"] = "no-referrer"
        if settings.is_production:
            headers["Strict-Transport-Security"] = "max-age=31536000"
        if request.url.path.startswith("/api/"):
            headers.setdefault("Cache-Control", "no-store")
            headers["Content-Security-Policy"] = API_POLICY
        elif request.url.path != "/docs":  # This local page loads its scripts from elsewhere.
            headers["Content-Security-Policy"] = PAGE_POLICY
        return response


def describe_errors(app: FastAPI) -> None:
    """Give errors their real media type in the API description."""
    make = app.openapi

    def openapi() -> dict[str, Any]:
        description = make()
        for path in description["paths"].values():
            for operation in path.values():
                for status in ("4XX", "5XX"):
                    content = operation["responses"].get(status, {}).get("content", {})
                    if "application/json" in content:
                        content["application/problem+json"] = content.pop("application/json")
        return description

    app.openapi = openapi  # type: ignore[method-assign]
