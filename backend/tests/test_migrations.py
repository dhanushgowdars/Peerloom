"""Criterion 1.2: forwards, back to empty, and forwards again."""

import uuid
from typing import Any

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


def test_older_blocks_and_pairs_follow_the_new_rules() -> None:
    """Migration 0015: one block for two people, and public names in pairs (D89, D90)."""
    create_database(MIGRATION_URL)
    config = alembic_config(MIGRATION_URL)
    command.upgrade(config, "0014")
    engine = create_engine(MIGRATION_URL)
    a, b, c, pair, group = (str(uuid.UUID(int=n)) for n in range(1, 6))

    def run(query: str) -> list[Any]:
        with engine.begin() as connection:
            result = connection.execute(text(query))
            return [tuple(row) for row in result] if result.returns_rows else []

    for id_, name in ((a, "Areal"), (b, "Breal"), (c, "Creal")):
        run(
            "INSERT INTO users (id, display_name, email, time_zone)"
            f" VALUES ('{id_}', '{name}', '{name}@example.com', 'UTC')"
        )
    for id_, kind, name in ((pair, "pair", "Areal and Breal"), (group, "group", "Club")):
        run(
            "INSERT INTO spaces (id, name, time_zone, kind, created_at)"
            f" VALUES ('{id_}', '{name}', 'UTC', '{kind}', '2027-01-02')"
        )
        for user in (a, b):
            run(
                "INSERT INTO memberships (id, user_id, space_id, role, status, weekly_limit)"
                f" VALUES (gen_random_uuid(), '{user}', '{id_}', 'member', 'active', 3)"
            )
    # The first is in discovery since before the pair. The second came back later as someone new.
    for user, name, day in ((a, "Ana", 1), (b, "Stranger", 3)):
        run(
            "INSERT INTO discovery_profiles (user_id, public_id, public_name, created_at)"
            f" VALUES ('{user}', gen_random_uuid(), '{name}', '2027-01-0{day}')"
        )
    for place, name, day in (("community", "Creal", 5), ("discovery", "Cy", 4)):
        run(
            "INSERT INTO blocks (id, blocker_id, blocked_id, seen_name, place, created_at)"
            f" VALUES (gen_random_uuid(), '{a}', '{c}', '{name}', '{place}', '2027-01-0{day}')"
        )
    run(f"INSERT INTO skills (id, name, area) VALUES ('{a}', 'Chess', 'Games')")
    run(
        "INSERT INTO contacts (id, sender_id, recipient_id, skill_id, kind, status, expires_at)"
        f" VALUES (gen_random_uuid(), '{c}', '{a}', '{a}', 'teach', 'pending', '2030-01-01')"
    )

    command.upgrade(config, "0015")
    assert run("SELECT seen_name FROM blocks") == [("Cy",)]
    assert run("SELECT status FROM contacts") == [("closed",)]
    assert run("SELECT name FROM spaces ORDER BY id") == [("Ana and Breal",), ("Club",)]
    shown = "SELECT user_id::text, space_id::text FROM memberships WHERE shown_name IS NOT NULL"
    assert run(shown) == [(a, pair)]

    # Migration 0016: nobody's account name is left in a pair (D92). The club is not touched.
    command.upgrade(config, "0016")
    assert run("SELECT name FROM spaces ORDER BY id") == [("Ana and Study partner",), ("Club",)]
    names = "SELECT shown_name FROM memberships WHERE shown_name IS NOT NULL ORDER BY 1"
    assert run(names) == [("Ana",), ("Study partner",)]

    command.downgrade(config, "0014")
    assert run("SELECT seen_name, place FROM blocks") == [("Cy", "everywhere")]
    engine.dispose()
