"""Criterion 1.2: forwards, back to empty, and forwards again."""

from alembic import command
from sqlalchemy import create_engine, inspect, make_url, text

from app.cli import alembic_config
from tests.conftest import TEST_DATABASE_URL, create_database

URL = make_url(TEST_DATABASE_URL)
MIGRATION_URL = URL.set(database=f"migrations_{URL.database}").render_as_string(hide_password=False)


def leftovers() -> dict[str, list[str]]:
    engine = create_engine(MIGRATION_URL)
    with engine.connect() as connection:
        functions = connection.scalars(
            text("SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace")
        ).all()
        tables = [t for t in inspect(connection).get_table_names() if t != "alembic_version"]
        found = {"tables": sorted(tables), "functions": sorted(functions)}
    engine.dispose()
    return found


def test_migrations_run_forwards_back_and_forwards_again() -> None:
    create_database(MIGRATION_URL)
    config = alembic_config(MIGRATION_URL)
    command.upgrade(config, "head")
    first = leftovers()
    assert len(first["tables"]) == 40
    command.check(config)  # The tables match the models.

    command.downgrade(config, "base")
    assert leftovers() == {"tables": [], "functions": []}

    command.upgrade(config, "head")
    assert leftovers() == first
    command.check(config)
