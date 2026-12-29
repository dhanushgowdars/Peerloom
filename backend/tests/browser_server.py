"""A server for the browser tests: the real application, with a clock that tests can move.

Sessions can be confirmed only after they end, so a browser test has to reach that time.
This file is not in the Docker image. Run it from backend/ with: python -m tests.browser_server
"""

import os
from datetime import UTC, datetime, timedelta
from typing import Any

import uvicorn
from alembic import command
from fastapi import FastAPI
from pydantic import SecretStr

from app import clock, ratelimit
from app.cli import alembic_config
from app.main import create_app
from app.videos import limits, service
from app.videos.youtube import YouTube
from seeds.resources import load_resources
from seeds.sample import load_sample
from seeds.skills import load_skills
from tests.conftest import TEST_DATABASE_URL, create_database, make_settings
from tests.fake_youtube import FakeYouTube

PORT = int(os.environ.get("PEERLOOM_BROWSER_PORT", "8765"))


def build() -> FastAPI:
    create_database(TEST_DATABASE_URL)
    command.upgrade(alembic_config(TEST_DATABASE_URL), "head")
    # Every test browser has the same address, so they share its limit.
    ratelimit.LIMITS["register_address"] = (10_000, timedelta(hours=1))

    origin = f"http://127.0.0.1:{PORT}"
    settings = make_settings(
        web_dir=os.environ["PEERLOOM_WEB_DIR"], allowed_origins=[origin], demo_mode=True
    )
    ahead = timedelta()

    def moved() -> datetime:
        return datetime.now(UTC) + ahead

    clock.now = moved

    server = FastAPI()

    @server.post("/test/clock/{hours}")
    def move(hours: int) -> None:
        """Set how far ahead of the real time the application is."""
        nonlocal ahead
        ahead = timedelta(hours=hours)

    app = create_app(settings)
    # Never the real YouTube. One test must not use up the searches of the others.
    app.state.youtube = YouTube(SecretStr("test"), FakeYouTube())
    limits.PERSON = limits.GUEST = limits.GUESTS_TOGETHER = 10_000
    limits.use_up = lambda *_: None
    limits.PAUSE = timedelta()
    real = service.search

    def search(engine: Any, youtube: Any, person: Any, wanted: service.Wanted, **more: Any) -> Any:
        """The words "too often" give the state that a person gets after 10 searches."""
        if "too often" in wanted.words:
            return service.Found("wait", again_at=limits.day_ends(clock.now()))
        return real(engine, youtube, person, wanted, **more)

    service.search = search
    with app.state.session_factory.begin() as session:
        load_skills(session)
        load_resources(session)
        load_sample(session)
    server.mount("/", app)
    return server


if __name__ == "__main__":
    uvicorn.run(build(), host="127.0.0.1", port=PORT, log_level="warning")
