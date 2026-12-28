"""Settings, read from environment variables that start with PEERLOOM_."""

from functools import lru_cache
from typing import Literal, Self

from pydantic import DirectoryPath, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_DATABASE_URL = "postgresql+psycopg://peerloom:peerloom@localhost:5432/peerloom"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PEERLOOM_", env_file=".env", extra="ignore")

    environment: Literal["local", "production"] = "local"
    database_url: str = LOCAL_DATABASE_URL
    demo_mode: bool = False
    session_days: int = Field(default=14, ge=1, le=90)
    # The built interface, if this server should also send it. Set in the Docker image.
    web_dir: DirectoryPath | None = None
    # Browser addresses that may send changes to the API.
    allowed_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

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
