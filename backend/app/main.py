"""Build the API. Run it with: uvicorn app.main:create_app --factory"""

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.accounts import routes as accounts
from app.accounts.schemas import Health
from app.db import Db, make_engine, make_session_factory
from app.deps import SAFE_METHODS
from app.discovery import routes as discovery
from app.errors import install_error_handlers
from app.organiser import routes as organiser
from app.profiles import routes as profiles
from app.sessions import routes as sessions
from app.settings import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        engine.dispose()

    show_docs = not settings.is_production
    app = FastAPI(
        title="Peerloom API",
        version="0.1.0",
        lifespan=lifespan,
        openapi_url="/api/v1/openapi.json" if show_docs else None,
        docs_url="/docs" if show_docs else None,
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = make_session_factory(engine)
    install_error_handlers(app)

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
            return JSONResponse(
                {
                    "type": "about:blank",
                    "title": "This site may not use the API",
                    "status": 403,
                    "code": "origin_refused",
                },
                status_code=403,
                media_type="application/problem+json",
            )
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    api = APIRouter(prefix="/api/v1")

    @api.get("/health", tags=["service"])
    def health(db: Db) -> Health:
        db.execute(text("SELECT 1"))
        return Health()

    api.include_router(accounts.router)
    api.include_router(profiles.router)
    api.include_router(sessions.router)
    api.include_router(discovery.router)
    api.include_router(organiser.router)
    app.include_router(api)
    return app
