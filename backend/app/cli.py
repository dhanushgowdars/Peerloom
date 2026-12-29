"""Set-up and maintenance. Run with: python -m app.cli --help"""

import argparse
import csv
import getpass
import json
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import TypeAdapter, ValidationError
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.accounts import service as accounts
from app.accounts.schemas import Password
from app.db import make_engine, make_session_factory
from app.errors import Problem
from app.guests.service import remove_expired
from app.main import create_app
from app.readiness import check_database
from app.resources.checking import check_all
from app.settings import Settings, get_settings
from seeds.resources import RESOURCES, load_resources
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
    """Create or update the tables, shared skills and learning links. Existing data is kept."""
    command.upgrade(alembic_config(settings.database_url), "head")
    with transaction(settings) as session:
        load_skills(session)
        load_resources(session)
    return "The database is ready."


def sample(settings: Settings) -> str:
    """Load a fresh sample space. Only sample data is replaced."""
    if settings.is_production:
        raise Problem(403, "not_allowed", "The sample space cannot be loaded in production")
    with transaction(settings) as session:
        count = load_sample(session)
    return f"The sample space is ready, with {count} invented members."


def clean_guests(settings: Settings) -> str:
    """Remove every guest copy whose time is over. Entering guests also remove a few."""
    engine = make_engine(settings.database_url)
    try:
        count = remove_expired(make_session_factory(engine))
    finally:
        engine.dispose()
    return f"Removed {count} expired guest {'copy' if count == 1 else 'copies'}."


def reset_password(settings: Settings, email: str) -> str:
    """Set a new password, and sign the person out everywhere."""
    password = TypeAdapter(Password).validate_python(getpass.getpass("New password: "))
    with transaction(settings) as session:
        accounts.reset_password(session, email, password)
    return "The password has been changed."


def check(settings: Settings) -> tuple[bool, str]:
    """Check that the settings and the database are safe to use. Changes nothing."""
    engine = make_engine(settings.database_url)
    try:
        checks = check_database(engine, alembic_config(settings.database_url))
    finally:
        engine.dispose()
    lines, ready = [], True
    for item in checks:
        needed = settings.is_production or not item.production_only
        ready = ready and (item.ok or not needed)
        word = "ok" if item.ok else "PROBLEM" if needed else "only matters in production"
        lines.append(f"[{word}] {item.text}")
    lines.append("Ready." if ready else "Not ready.")
    return ready, "\n".join(lines)


def check_links(record: str | None) -> tuple[bool, str]:
    """Open every learning link and compare its title. Needs the internet. Changes nothing."""
    results = check_all(RESOURCES)
    if record:
        with open(record, "w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file, lineterminator="\n")
            writer.writerow(
                ["url", "status", "page_title", "provider", "language", "checked_on", "result"]
            )
            today = date.today().isoformat()
            writer.writerows(
                [r.url, r.status, r.page_title, r.provider, r.language, today, result]
                for r in results
                for result in ["ok" if r.ok else "FAILED"]
            )
    lines = [f"[{r.status}] {r.url} {r.page_title!r}" for r in results if not r.ok]
    lines.append(f"{len(results) - len(lines)} of {len(results)} links are as listed.")
    return all(r.ok for r in results), "\n".join(lines)


def describe(settings: Settings) -> str:
    """Print the API description. The committed copy is docs/api/openapi.json."""
    return json.dumps(create_app(settings).openapi(), indent=2, sort_keys=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("setup", help=setup.__doc__)
    commands.add_parser("sample", help=sample.__doc__)
    guests = commands.add_parser("guests", help="Look after the private copies of guests.")
    guests.add_subparsers(dest="what", required=True).add_parser("clean", help=clean_guests.__doc__)
    commands.add_parser("reset-password", help=reset_password.__doc__).add_argument("email")
    commands.add_parser("check", help=check.__doc__)
    commands.add_parser("describe", help=describe.__doc__)
    commands.add_parser("check-links", help=check_links.__doc__).add_argument(
        "--record", help="also write what was found to this CSV file"
    )
    args = parser.parse_args(argv)
    if args.command == "check-links":  # Needs no database or settings
        good, report = check_links(args.record)
        print(report)
        return 0 if good else 1
    try:
        settings = get_settings()
        if args.command == "setup":
            print(setup(settings))
        elif args.command == "sample":
            print(sample(settings))
        elif args.command == "guests":
            print(clean_guests(settings))
        elif args.command == "describe":
            print(describe(settings))
        elif args.command == "check":
            ready, report = check(settings)
            print(report)
            return 0 if ready else 1
        else:
            print(reset_password(settings, args.email))
    except Problem as problem:
        print(problem.title, file=sys.stderr)
        return 1
    except OperationalError:
        # The driver's own message can contain the address and account name.
        print("The database cannot be reached.", file=sys.stderr)
        return 1
    except ValidationError as error:
        # The rejected value is not printed, because it can be a password.
        print("; ".join(item["msg"] for item in error.errors()), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
