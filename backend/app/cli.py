"""Set-up and maintenance. Run with: python -m app.cli --help"""

import argparse
import getpass
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.accounts import service as accounts
from app.accounts.schemas import Password
from app.db import make_engine, make_session_factory
from app.errors import Problem
from app.settings import Settings, get_settings
from seeds.sample import load_sample
from seeds.skills import load_skills


def alembic_config(database_url: str) -> Config:
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.attributes["database_url"] = database_url
    return config


@contextmanager
def transaction(settings: Settings) -> Iterator[Session]:
    engine = make_engine(settings.database_url)
    try:
        with make_session_factory(engine).begin() as session:
            yield session
    finally:
        engine.dispose()


def setup(settings: Settings) -> str:
    """Create or update the tables and the shared skill list. Existing data is kept."""
    command.upgrade(alembic_config(settings.database_url), "head")
    with transaction(settings) as session:
        load_skills(session)
    return "The database is ready."


def sample(settings: Settings) -> str:
    """Load a fresh sample space. Only sample data is replaced."""
    if settings.is_production:
        raise Problem(403, "not_allowed", "The sample space cannot be loaded in production")
    with transaction(settings) as session:
        count = load_sample(session)
    return f"The sample space is ready, with {count} invented members."


def reset_password(settings: Settings, email: str) -> str:
    """Set a new password, and sign the person out everywhere."""
    password = TypeAdapter(Password).validate_python(getpass.getpass("New password: "))
    with transaction(settings) as session:
        accounts.reset_password(session, email, password)
    return "The password has been changed."


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("setup", help=setup.__doc__)
    commands.add_parser("sample", help=sample.__doc__)
    commands.add_parser("reset-password", help=reset_password.__doc__).add_argument("email")
    args = parser.parse_args(argv)
    try:
        settings = get_settings()
        if args.command == "setup":
            print(setup(settings))
        elif args.command == "sample":
            print(sample(settings))
        else:
            print(reset_password(settings, args.email))
    except Problem as problem:
        print(problem.title, file=sys.stderr)
        return 1
    except ValidationError as error:
        # The rejected value is not printed, because it can be a password.
        print("; ".join(item["msg"] for item in error.errors()), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
