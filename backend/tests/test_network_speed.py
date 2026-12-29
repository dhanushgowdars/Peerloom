"""Criterion C37: a search among 50,000 people who switched discovery on."""

import time
import uuid
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import security
from tests.conftest import API, skill

PEOPLE = 50_000
ASKING = 30
TRIES = 3
LAST = ASKING * 95 // 100 - 1

# The first skills in the list are far more popular than the last ones.
FILL = [
    "INSERT INTO users (id, display_name, email, time_zone, created_at)"
    " SELECT gen_random_uuid(), 'P' || n, n || '@x.example',"
    " (ARRAY['Asia/Kolkata', 'Europe/Berlin', 'America/Toronto', 'Asia/Tokyo', 'UTC'])"
    "[1 + n % 5], now() - interval '9 days' FROM generate_series(1, :people) n",
    "INSERT INTO learner_profiles (user_id, country_code, city, department, languages)"
    " SELECT id, (ARRAY['IN', 'DE', 'CA', 'JP', 'GB'])[1 + (random() * 4)::int],"
    " 'City ' || (random() * 200)::int, (ARRAY['cse', 'ise', 'ece'])[1 + (random() * 2)::int],"
    " jsonb_build_array(jsonb_build_object('code',"
    " (ARRAY['en', 'kn', 'hi', 'de', 'ja', 'fr'])[1 + (random() * 5)::int],"
    " 'comfort', 'fluent')) FROM users",
    "INSERT INTO discovery_profiles (user_id, public_id, public_name, show_languages,"
    " show_country, show_city, show_department, usual_times)"
    " SELECT id, gen_random_uuid(), display_name, random() < 0.8, random() < 0.8, random() < 0.5,"
    " random() < 0.5, ARRAY[(random() * 6)::int || '_evening', (random() * 6)::int || '_morning']"
    " FROM users",
    "INSERT INTO discovery_skills (id, user_id, skill_id, direction, level, target_level,"
    " study_together) SELECT gen_random_uuid(), user_id, skill_id, direction,"
    " CASE direction WHEN 'teach' THEN 1 + (random() * 2)::int ELSE (random() * 2)::int END,"
    " CASE direction WHEN 'learn' THEN 3 END, direction = 'learn' AND random() < 0.5"
    " FROM (SELECT d.user_id, s.id AS skill_id,"
    " CASE WHEN k % 2 = 0 THEN 'teach' ELSE 'learn' END AS direction"
    " FROM discovery_profiles d CROSS JOIN generate_series(1, 6) k"
    " JOIN LATERAL (SELECT 1 + floor(power(random(), 2) * :skills)::int AS place"
    " WHERE d.user_id IS NOT NULL AND k > 0) pick ON true"
    " JOIN (SELECT id, row_number() OVER (ORDER BY name) AS place FROM skills"
    " WHERE space_id IS NULL) s ON s.place = pick.place) rows"
    " ON CONFLICT DO NOTHING",
]


@pytest.fixture
def tokens(app: FastAPI) -> list[str]:
    with app.state.session_factory.begin() as db:
        # Written for a test database only, and much faster than checking each row.
        skills = db.scalar(text("SELECT count(*) FROM skills WHERE space_id IS NULL"))
        for query in FILL:
            values = {"people": PEOPLE, "skills": skills}
            db.execute(text(query), {k: v for k, v in values.items() if f":{k}" in query})
        ids = db.scalars(text("SELECT user_id FROM discovery_profiles LIMIT :n"), {"n": ASKING})
        signed_in = []
        for id_ in ids.all():
            signed_in.append(security.new_session_token())
            db.execute(
                text(
                    "INSERT INTO user_sessions (id, user_id, token_hash, expires_at)"
                    " VALUES (:id, :user, :hash, now() + interval '1 day')"
                ),
                {"id": uuid.uuid4(), "user": id_, "hash": security.hash_token(signed_in[-1])},
            )
    with app.state.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as db:
        db.execute(text("ANALYZE"))
    return signed_in


def test_searching_among_fifty_thousand_people(app: FastAPI, tokens: list[str]) -> None:
    """95% of searches take less than 300 ms.

    Each search is timed three times and the fastest one counts, so that other programs on the same
    computer do not decide the result.
    """
    client = TestClient(app)
    times: dict[str, list[float]] = {"everything": [], "one popular skill": [], "rare": []}

    def ask(name: str, token: str, **params: Any) -> Any:
        client.cookies.set("peerloom_session", token)
        taken = []
        for _ in range(TRIES):
            start = time.perf_counter()
            response = client.get(f"{API}/discover", params=params)
            taken.append(time.perf_counter() - start)
        times[name].append(min(taken))
        assert response.status_code == 200, response.text
        return response.json()

    popular = 0
    ask("rare", tokens[0])  # The first request loads the time zones.
    times["rare"].clear()
    for token in tokens:
        answer = ask("everything", token)
        assert answer["items"]
        popular += answer["pool_limited"]
        ask("one popular skill", token, skill_id=skill("3D modelling"))
        # Hardly anyone fits, so it is the opposite case.
        ask("rare", token, relationship="exchange", skill_id=skill("Video editing"))
    assert popular
    for name, taken in times.items():
        taken.sort()
        print(f"{name}: median {taken[ASKING // 2] * 1000:.0f} ms, 95% {taken[LAST] * 1000:.0f} ms")
    for name, taken in times.items():
        assert taken[LAST] < 0.3, name
