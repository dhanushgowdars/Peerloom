"""Settings, read from environment variables that start with PEERLOOM_."""

import os
from functools import lru_cache
from typing import Any, Literal, Self

from pydantic import DirectoryPath, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_DATABASE_URL = "postgresql+psycopg://peerloom:peerloom@localhost:5432/peerloom"


def _is_local(data: dict[str, Any]) -> bool:
    return bool(data.get("environment", "local") != "production")


def _own_addresses() -> list[str]:
    # Render tells each service its own https address.
    if hosted := os.environ.get("RENDER_EXTERNAL_URL"):
        return [hosted]
    return [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PEERLOOM_",
        env_file=".env",
        extra="ignore",
        hide_input_in_errors=True,  # A message about one setting would show the others too.
    )

    environment: Literal["local", "production"] = "local"
    database_url: str = LOCAL_DATABASE_URL
    demo_mode: bool = False
    # Guests get a private copy of the sample. In production this needs a separate service that
    # has no real accounts, which `guests_only` states.
    # Both are on locally and off in production, unless they are set.
    guest_mode: bool = Field(default_factory=_is_local)
    guests_only: bool = False
    # Contact between people who share no community. See docs/COMPLETE_SCOPE.md, section 10.
    discovery: bool = Field(default_factory=_is_local)
    session_days: int = Field(default=14, ge=1, le=90)
    # The built interface, if this server should also send it. Set in the Docker image.
    web_dir: DirectoryPath | None = None
    # For YouTube's official API. Without it, only the checked lessons and a link to YouTube
    # work. See docs/YOUTUBE_SETUP.md.
    youtube_api_key: SecretStr | None = None
    # YouTube allows 100 a day for each project.
    youtube_daily_searches: int = Field(default=90, ge=0, le=100)
    # Browser addresses that may send changes to the API.
    allowed_origins: list[str] = Field(default_factory=_own_addresses)
    # Behind a proxy, the header in which it writes the visitor's address, for the limits on
    # attempts. Only for a header that the proxy always replaces: visitors can write any other.
    address_header: str | None = None

    @field_validator("youtube_api_key")
    @classmethod
    def empty_means_none(cls, key: SecretStr | None) -> SecretStr | None:
        plain = key.get_secret_value().strip() if key else ""
        return SecretStr(plain) if plain else None

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def session_cookie(self) -> str:
        # The __Host- prefix makes browsers insist on HTTPS and on this exact host.
        return "__Host-peerloom_session" if self.is_production else "peerloom_session"

    @property
    def device_cookie(self) -> str:
        return "__Host-peerloom_device" if self.is_production else "peerloom_device"

    @model_validator(mode="after")
    def refuse_unsafe_production(self) -> Self:
        if not self.is_production:
            return self
        if self.demo_mode:
            raise ValueError(
                "Demo mode cannot be used in production. Set PEERLOOM_DEMO_MODE=false."
            )
        if self.guest_mode and not self.guests_only:
            raise ValueError(
                "Guests cannot share a production service with real accounts."
                " Set PEERLOOM_GUEST_MODE=false."
            )
        if self.discovery and not self.guests_only:
            # Needs confirmed email addresses, someone who handles reports, and advice on
            # younger users. None of these exists yet, so there is no setting that allows it.
            raise ValueError(
                "Discovery cannot be used in production yet. Set PEERLOOM_DISCOVERY=false."
            )
        if self.database_url == LOCAL_DATABASE_URL:
            raise ValueError("Set PEERLOOM_DATABASE_URL. The local default is not safe to use.")
        if not self.allowed_origins or any(
            not origin.startswith("https://") for origin in self.allowed_origins
        ):
            raise ValueError("Set PEERLOOM_ALLOWED_ORIGINS to https addresses only.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
