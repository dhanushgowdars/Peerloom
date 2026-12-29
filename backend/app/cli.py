"""Set-up and maintenance. Run with: python -m app.cli --help"""

import argparse
import csv
import getpass
import json
import os
import sys
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import uvicorn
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
from app.network import safety
from app.network import service as network
from app.readiness import check_database
from app.resources.checking import check_all
from app.settings import Settings, get_settings
from app.videos.service import tidy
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
    _tidy_videos(settings)
    return "The database is ready."


def _tidy_videos(settings: Settings) -> None:
    """Details from YouTube may be kept for 30 days only, also if nobody opens Peerloom."""
    engine = make_engine(settings.database_url)
    try:
        with make_session_factory(engine)() as session:
            tidy(session)
            session.commit()
    finally:
        engine.dispose()


def sample(settings: Settings) -> str:
    """Load a fresh sample space. Only sample data is replaced."""
    if settings.is_production:
        raise Problem(403, "not_allowed", "The sample space cannot be loaded in production")
    with transaction(settings) as session:
        count = load_sample(session)
    return f"The sample space is ready, with {count} invented members."


def clean_guests(settings: Settings) -> str:
    """Remove every guest copy whose time is over, and details of videos that are too old.

    Entering guests also remove a few. Run this every day on a server that few people visit.
    """
    _tidy_videos(settings)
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
        checks = check_database(
            engine, alembic_config(settings.database_url), guests_only=settings.guests_only
        )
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


def host(settings: Settings) -> None:
    """Prepare the database, remove what is too old, report the check, and start the server.

    One command, because a free host starts often, slowly, and has no other place for these steps.
    """
    print(setup(settings))
    print(clean_guests(settings))
    print(check(settings)[1], flush=True)
    # The list of requests would hold addresses of visitors, so it is not kept.
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run(create_app(settings), host="0.0.0.0", port=port, access_log=False)  # noqa: S104


def list_reports(settings: Settings) -> str:
    """Show the reports that wait for you, and delete resolved ones after 90 days."""
    with transaction(settings) as session:
        safety.forget_old_reports(session)
        rows = safety.list_reports(session)
        people = {id_ for row in rows for id_ in (row.reporter_id, row.reported_id) if id_}
        emails = accounts.emails_of(session, people)
        blocks = []
        for row in rows:
            reporter = emails[row.reporter_id] if row.reporter_id else "a deleted account"
            blocks.append(
                f"{row.id}  {row.created_at:%Y-%m-%d %H:%M} UTC  {row.reason}\n"
                f"About: {emails[row.reported_id]}\nFrom: {reporter}\n"
                f"Detail: {row.detail or '-'}\n"
                f"{json.dumps(row.evidence, indent=2, ensure_ascii=False)}"
            )
    return "\n\n".join(blocks) or "No reports are waiting."


def resolve_report(settings: Settings, report_id: uuid.UUID) -> str:
    """Mark a report as handled. It is deleted 90 days later."""
    with transaction(settings) as session:
        safety.forget_old_reports(session)
        safety.resolve_report(session, report_id)
    return "The report is resolved."


def suspend(settings: Settings, email: str) -> str:
    """Stop an account from signing in and from being found."""
    with transaction(settings) as session:
        user_id = accounts.set_suspended(session, email, True)
        network.close_waiting(session, user_id)
    return "The account is suspended, and signed out everywhere."


def unsuspend(settings: Settings, email: str) -> str:
    """Let a suspended account sign in again."""
    with transaction(settings) as session:
        accounts.set_suspended(session, email, False)
    return "The account can sign in again."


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
    commands.add_parser("host", help=host.__doc__)
    guests = commands.add_parser("guests", help="Look after the private copies of guests.")
    guests.add_subparsers(dest="what", required=True).add_parser("clean", help=clean_guests.__doc__)
    commands.add_parser("reset-password", help=reset_password.__doc__).add_argument("email")
    reports = commands.add_parser("reports", help="Handle reports about people")
    actions = reports.add_subparsers(dest="action", required=True)
    actions.add_parser("list", help=list_reports.__doc__)
    actions.add_parser("resolve", help=resolve_report.__doc__).add_argument("id", type=uuid.UUID)
    commands.add_parser("suspend", help=suspend.__doc__).add_argument("email")
    commands.add_parser("unsuspend", help=unsuspend.__doc__).add_argument("email")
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
        elif args.command == "host":
            host(settings)
        elif args.command == "sample":
            print(sample(settings))
        elif args.command == "guests":
            print(clean_guests(settings))
        elif args.command == "describe":
            print(describe(settings))
        elif args.command == "reports" and args.action == "list":
            print(list_reports(settings))
        elif args.command == "reports":
            print(resolve_report(settings, args.id))
        elif args.command == "suspend":
            print(suspend(settings, args.email))
        elif args.command == "unsuspend":
            print(unsuspend(settings, args.email))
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
