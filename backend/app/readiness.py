"""Checks to run before a deployment. They read settings and never change anything."""

from dataclasses import dataclass

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text


@dataclass(frozen=True)
class Check:
    ok: bool
    text: str
    # Some checks matter only where other people's data is kept.
    production_only: bool = False


def check_database(engine: Engine, config: Config, *, guests_only: bool = False) -> list[Check]:
    with engine.connect() as connection:

        def ask(query: str) -> str:
            return str(connection.scalar(text(query)))

        has_tables = ask("SELECT to_regclass('alembic_version') IS NOT NULL") == "True"
        current = ask("SELECT version_num FROM alembic_version") if has_tables else None
        ready = current == ScriptDirectory.from_config(config).get_current_head()
        found = [
            Check(int(ask("SHOW server_version_num")) >= 150000, "PostgreSQL is 15 or later"),
            Check(ready, "The tables are up to date. If not, run setup."),
            Check(
                ask("SHOW log_error_verbosity") == "terse",
                "PostgreSQL keeps the contents of refused rows out of its log. "
                "If not, set log_error_verbosity to terse.",
                production_only=True,
            ),
            Check(
                ask("SHOW log_parameter_max_length_on_error") == "0"
                and ask("SHOW log_statement") in {"none", "ddl"}
                and ask("SHOW log_min_duration_statement") == "-1",
                "PostgreSQL keeps the values in queries out of its log",
                production_only=True,
            ),
            Check(
                ask("SELECT rolsuper FROM pg_roles WHERE rolname = current_user") == "False",
                "The database account is not a superuser",
                production_only=True,
            ),
        ]
        if ready and guests_only:
            found.append(
                Check(
                    ask("SELECT EXISTS (SELECT 1 FROM users WHERE sandbox_id IS NULL)") == "False",
                    "The database holds guests only, because this server is a demonstration",
                    production_only=True,
                )
            )
        if ready:
            found.append(
                Check(
                    ask(
                        "SELECT EXISTS (SELECT 1 FROM users WHERE is_sample AND sandbox_id IS NULL)"
                    )
                    == "False",
                    "There are no shared sample accounts",
                    production_only=True,
                )
            )
    return found
