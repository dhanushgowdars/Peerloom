"""Build the API. Run it with: uvicorn app.main:create_app --factory"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app import models  # noqa: F401  # Every table must be known before the first query.
from app.about import routes as about
from app.accounts import routes as accounts
from app.accounts.schemas import Health
from app.activity import routes as activity
from app.db import Db, make_engine, make_session_factory
from app.discovery import routes as discovery
from app.errors import install_error_handlers
from app.guests import routes as guests
from app.network import routes as network
from app.organiser import routes as organiser
from app.profiles import routes as profiles
from app.resources import routes as resources
from app.schemas import ProblemOut
from app.sessions import routes as sessions
from app.settings import Settings, get_settings
from app.videos import routes as videos
from app.videos.youtube import YouTube
from app.web import describe_errors, install_guards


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
        responses={
            "4XX": {"model": ProblemOut, "description": "Refused, with a reason"},
            "5XX": {"model": ProblemOut, "description": "Something went wrong"},
        },
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = make_session_factory(engine)
    key = settings.youtube_api_key
    app.state.youtube = YouTube(key) if key else None
    install_error_handlers(app)

    install_guards(app, settings)
    describe_errors(app)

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
    api.include_router(about.router)
    api.include_router(network.router)
    api.include_router(resources.router)
    api.include_router(videos.router)
    api.include_router(activity.router)
    api.include_router(guests.router)
    app.include_router(api)
    if settings.web_dir:
        app.mount("/", StaticFiles(directory=settings.web_dir, html=True))
    return app
