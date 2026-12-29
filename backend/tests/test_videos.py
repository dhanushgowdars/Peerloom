"""Criteria C39 to C45: searching YouTube, its limits, 30 days, marks and sessions."""

import json
import logging
import threading
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from io import BytesIO
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import ratelimit
from app.main import create_app
from app.models import RateLimit, SessionVideo, Video, VideoMark, VideoSearch
from app.settings import Settings
from app.videos import limits, service, youtube
from app.videos.youtube import Failed, YouTube, send
from tests.booking import book, offers, ok, wants
from tests.conftest import (
    API,
    PASSWORD,
    Clock,
    NewPerson,
    Person,
    World,
    code_of,
    crowd,
    make_settings,
    skill,
)
from tests.fake_youtube import LONG, FakeYouTube, refusal
from tests.guests import enter

KEY = "AIza-this-is-a-secret-key"
DAY = timedelta(days=1)
MIDNIGHT = "2027-01-12T08:00:00Z"  # In California, after the Monday on which tests start


@pytest.fixture
def fake(app: FastAPI, clock: Clock) -> Iterator[FakeYouTube]:
    fake = FakeYouTube()
    app.state.youtube = YouTube(SecretStr(KEY), fake)
    yield fake
    assert not any(KEY in url for url in fake.urls)
    assert set(fake.keys) <= {KEY}
    app.state.youtube = None


def search(person: Person, q: str, **more: str) -> Any:
    return ok(person.get("/videos/search", params={"q": q, **more}))


def mark(person: Person, id_: str, saved: bool = False, finished: bool = False) -> Any:
    return person.put(f"/videos/{id_}/mark", {"saved": saved, "finished": finished})


def titles(found: Any) -> list[str]:
    return [item["title"] for item in found["items"]]


# --- Searching (C39, C43) ---------------------------------------------------------------------


def test_a_search_keeps_the_order_and_words_of_youtube(world: World, fake: FakeYouTube) -> None:
    found = search(world.member, "  Bread   baking ", level="beginner", language="kn", kind="video")
    (asked,) = fake.asked("search")
    assert asked == {
        "part": "snippet",
        "q": "Bread baking beginner tutorial",
        "type": "video",
        "maxResults": "12",
        "safeSearch": "strict",
        "relevanceLanguage": "kn",
    }
    assert (found["state"], found["again_at"]) == ("ok", None)
    assert found["read_at"] == "2027-01-11T09:00:00Z"
    assert parse_qs(urlsplit(found["search_url"]).query) == {
        "search_query": ["Bread baking beginner tutorial in Kannada"]
    }
    words = "Bread baking beginner tutorial"
    assert titles(found)[:4] == [
        f"{words} in one hour", f"{words} for beginners & friends", f"{words} <explained>",
        f"{words} {LONG}",
    ]  # fmt: skip
    first = found["items"][0]
    id_ = first["url"].removeprefix("https://www.youtube.com/watch?v=")
    assert len(id_) == 11
    assert first == {
        "id": first["id"],
        "kind": "video",
        "url": f"https://www.youtube.com/watch?v={id_}",
        "title": f"{words} in one hour",
        "channel": "Example Lessons & More",
        "thumbnail_url": f"https://i.ytimg.com/vi/{id_}/mqdefault.jpg",
        "published_at": "2026-03-01T10:00:00Z",
        "seconds": 3723,
        "videos_inside": None,
        "language": "en",
        "saved": False,
        "finished": False,
    }
    assert [i["seconds"] for i in found["items"][1:5]] == [720, 59, 86401, None]  # The last is live


def test_playlists_and_the_words_for_a_level(world: World, fake: FakeYouTube) -> None:
    found = search(world.member, "Python for Beginners", level="beginner", language="pt-BR")
    asked = fake.asked("search")[0]
    assert asked["q"] == "Python for Beginners tutorial"
    assert (asked["type"], asked["relevanceLanguage"]) == ("video,playlist", "pt")
    playlist = found["items"][2]
    assert (playlist["kind"], playlist["videos_inside"], playlist["seconds"]) == (
        "playlist", 24, None,
    )  # fmt: skip
    assert playlist["url"].startswith("https://www.youtube.com/playlist?list=PL")
    assert fake.asked("playlists")[0]["maxResults"] == "50"
    assert "maxResults" not in fake.asked("videos")[0]


def test_results_are_shown_without_the_second_step(world: World, fake: FakeYouTube) -> None:
    fake.refuse = {"videos": refusal(500, "backendError"), "playlists": Failed("no_answer")}
    found = search(world.member, "Bread")
    assert found["state"] == "ok"
    assert titles(found)[1] == "Bread for beginners & friends"  # As people write it
    assert {(i["seconds"], i["videos_inside"], i["language"]) for i in found["items"]} == {
        (None, None, None)
    }


@pytest.mark.parametrize(
    "query",
    [
        {}, {"q": ""}, {"q": " a  "}, {"q": "a" * 81}, {"q": "a\nb"}, {"q": "a\0b"},
        {"q": "Git", "level": "expert"}, {"q": "Git", "kind": "channel"},
        {"q": "Git", "language": "english"}, {"q": "Git", "language": "e&"},
    ],
)  # fmt: skip
def test_what_is_refused(world: World, fake: FakeYouTube, query: dict[str, str]) -> None:
    response = world.member.get("/videos/search", params=query)
    assert code_of(response) == (422, "invalid_input")
    assert not fake.calls


def test_nothing_from_youtube_is_trusted(world: World, fake: FakeYouTube) -> None:
    def item(id_: Any, **about: Any) -> dict[str, Any]:
        return {"id": {"videoId": id_}, "snippet": {"title": "A title", **about}}

    items = [
        item("../../evil"), item("short"), item(5), item("nul_in_text", title="a\0b"),
        item("no_title_at", title=None), item("odd_letters", title="\ud800"),
        {"id": "text"}, "text", {"id": {"channelId": "UC123456789"}, "snippet": {"title": "x"}},
        item("other_place", thumbnails={"medium": {"url": "https://i.ytimg.com.evil.test/a"}}),
        item("with_script", thumbnails={"high": {"url": "javascript:alert(1)"}}, publishedAt="x"),
        item("with_script"),
    ]  # fmt: skip
    fake.refuse["search"] = (200, json.dumps({"items": items}).encode())
    found = search(world.member, "Anything")
    ids = [i["url"].split("=")[1] for i in found["items"]]
    assert ids == ["other_place", "with_script"]
    assert [i["thumbnail_url"] for i in found["items"]] == [None, None]
    for number, body in enumerate((b"not json", b'{"items": 5}', b"[" * 100_000, b"\xff")):
        fake.refuse["search"] = (200, body)
        assert search(world.member, f"Other {number}")["state"] == "unavailable"


def test_without_a_key(world: World, app: FastAPI) -> None:
    assert app.state.youtube is None
    found = search(world.member, "Git", level="advanced")
    assert found == {
        "state": "off", "items": [], "read_at": None, "again_at": None,
        "search_url": "https://www.youtube.com/results?search_query=Git+advanced+tutorial",
    }  # fmt: skip
    assert ok(world.member.get("/videos/mine")) == {"items": []}


def test_nothing_found_is_an_answer(world: World, fake: FakeYouTube) -> None:
    for _ in range(2):
        found = search(world.member, "nothing here")
        assert (found["state"], found["items"]) == ("ok", [])
        assert found["read_at"]
    assert len(fake.calls) == 1


# --- The key (C41) ----------------------------------------------------------------------------


def test_the_key_and_the_words_are_never_written_down(
    world: World, app: FastAPI, fake: FakeYouTube, db: Session, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    fake.refuse["search"] = refusal(400, "badRequest")
    texts = [world.member.get("/videos/search", params={"q": "sourdough"}).text]
    fake.refuse = {}
    texts.append(world.member.get("/videos/search", params={"q": "sourdough"}).text)
    texts += [json.dumps(app.openapi()), repr(app.state.youtube), repr(app.state.settings)]
    log = [r.getMessage() for r in caplog.records if r.name == "peerloom"]
    assert log == ["YouTube did not search: 400_badRequest"]
    assert KEY not in "".join(texts) + caplog.text
    stored = db.scalars(select(VideoSearch)).one()
    assert b"sourdough" not in stored.key_hash
    assert "sourdough" not in json.dumps(stored.video_ids)


def test_the_list_of_requests_holds_no_words(app: FastAPI) -> None:
    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:5", "GET", "/api/v1/videos/search?q=private", "1.1", 200), None,
    )  # fmt: skip
    assert logging.getLogger("uvicorn.access").filter(record)
    assert record.getMessage() == '127.0.0.1:5 - "GET /api/v1/videos/search HTTP/1.1" 200'


def test_settings_hide_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PEERLOOM_YOUTUBE_API_KEY", f" {KEY}\n")
    settings = Settings(_env_file=None)
    assert settings.youtube_api_key is not None
    assert settings.youtube_api_key.get_secret_value() == KEY
    assert KEY not in repr(settings) + settings.model_dump_json()
    monkeypatch.setenv("PEERLOOM_ENVIRONMENT", "production")
    with pytest.raises(ValidationError) as refused:
        Settings(_env_file=None, demo_mode=True)
    assert KEY not in str(refused.value)
    monkeypatch.undo()
    monkeypatch.setenv("PEERLOOM_YOUTUBE_API_KEY", "")
    assert Settings(_env_file=None).youtube_api_key is None
    app = create_app(make_settings(youtube_api_key=KEY))
    assert app.state.youtube is not None
    app.state.engine.dispose()


class Answer(BytesIO):
    status = 200


def test_how_the_real_request_is_sent(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[urllib.request.Request, float]] = []
    result: Any = Answer(b"{}")

    def opened(request: urllib.request.Request, timeout: float) -> Any:
        seen.append((request, timeout))
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(youtube._opener, "open", opened)
    url = f"{youtube.BASE}search?q=a"
    assert send(url, SecretStr(KEY)) == (200, b"{}")
    ((request, timeout),) = seen
    assert request.full_url == url
    assert url.startswith("https://youtube.googleapis.com/youtube/v3/")
    assert dict(request.header_items())["X-goog-api-key"] == KEY
    assert timeout == 4

    result = urllib.error.HTTPError(url, 403, "Forbidden", None, BytesIO(b"no"))  # type: ignore[arg-type]
    assert send(url, SecretStr(KEY)) == (403, b"no")
    result = Answer(b"x" * (youtube.MAX_ANSWER + 1))
    with pytest.raises(Failed, match="too_large"):
        send(url, SecretStr(KEY))
    for error in (urllib.error.URLError("down"), TimeoutError(), ConnectionResetError()):
        result = error
        with pytest.raises(Failed, match="no_answer"):
            send(url, SecretStr(KEY))


def test_a_malformed_key_is_not_repeated_by_python() -> None:
    """Python refuses it before it opens a connection, with a message that holds the key."""
    monkey = YouTube(SecretStr(f"{KEY}\nX: y"), lambda url, key: send("https://127.0.0.1:9/", key))
    with pytest.raises(Failed) as failed:
        monkey.search("a", None, None)
    assert failed.value.__cause__ is None
    assert failed.value.__suppress_context__
    assert KEY not in str(failed.value)


def test_a_redirect_is_not_followed() -> None:
    handler = youtube._NoRedirects()
    assert handler.redirect_request(None, None, 302, "", {}, "https://elsewhere.test/") is None
    kinds = [type(h) for h in youtube._opener.handlers]
    assert youtube._NoRedirects in kinds
    assert urllib.request.HTTPRedirectHandler not in kinds


# --- Asking once, and the limits (C42) --------------------------------------------------------


def test_the_same_search_is_shared_for_seven_days(
    world: World, fake: FakeYouTube, clock: Clock
) -> None:
    first = search(world.member, "Straße  C++")
    again = search(world.organiser, " strasse \uff43++")
    assert [i["id"] for i in again["items"]] == [i["id"] for i in first["items"]]
    assert len(fake.asked("search")) == 1
    search(world.member, "strasse c")  # Not the same as C++
    search(world.member, "strasse c++", kind="video")
    assert len(fake.asked("search")) == 3
    clock.time += 7 * DAY - timedelta(minutes=1)
    assert search(world.member, "strasse c++")["read_at"] == "2027-01-11T09:00:00Z"
    clock.time += timedelta(minutes=1)
    assert search(world.member, "strasse c++")["read_at"] == "2027-01-18T09:00:00Z"
    assert len(fake.asked("search")) == 4


def test_two_at_once_ask_once(world: World, fake: FakeYouTube, app: FastAPI, db: Session) -> None:
    """The second one uses its own YouTube object, as another process would."""
    fake.gate = threading.Event()
    other = create_app(make_settings())
    other.state.youtube = YouTube(SecretStr(KEY), fake)
    elsewhere = Person(TestClient(other), world.organiser.csrf)
    elsewhere.client.cookies = world.organiser.client.cookies
    with ThreadPoolExecutor() as pool:
        one = pool.submit(search, world.member, "Chess")
        assert fake.arrived.wait(5)
        two = pool.submit(search, elsewhere, "chess")
        # Nobody keeps a transaction open while YouTube is thinking.
        idle = "SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%%'"
        idle += " AND datname = current_database() AND pid <> pg_backend_pid()"
        assert db.connection().exec_driver_sql(idle).scalar() == 0
        assert not two.done()
        fake.gate.set()
        assert titles(one.result(20)) == titles(two.result(20))
    assert len(fake.asked("search")) == 1
    other.state.engine.dispose()


def test_a_slow_youtube_does_not_stop_the_rest(
    world: World, new_person: NewPerson, fake: FakeYouTube
) -> None:
    fake.gate = threading.Event()
    with ThreadPoolExecutor(20) as pool:
        waiting = [pool.submit(search, world.member, f"Subject {n}") for n in range(4)]
        while len(fake.asked("search")) < 4:
            assert fake.arrived.wait(5)
        assert search(world.organiser, "One more")["state"] == "unavailable"
        assert ok(world.organiser.get("/me"))
        fake.gate.set()
        assert {w.result(20)["state"] for w in waiting} == {"ok"}
    assert search(world.organiser, "One more")["state"] == "ok"  # Every place is free again.


def test_ten_new_searches_a_day_for_a_person(world: World, fake: FakeYouTube, clock: Clock) -> None:
    for number in range(10):
        assert search(world.member, f"Subject {number}")["state"] == "ok"
    refused = search(world.member, "Subject 10")
    assert (refused["state"], refused["again_at"], refused["items"]) == ("wait", MIDNIGHT, [])
    assert search(world.member, "Subject 3")["state"] == "ok"  # Kept answers are free.
    assert search(world.organiser, "Subject 10")["state"] == "ok"
    assert search(world.member, "Subject 10")["state"] == "ok"
    clock.time = datetime(2027, 1, 12, 7, 59, 59, tzinfo=UTC)
    assert search(world.member, "Subject 11")["state"] == "wait"
    clock.time = datetime(2027, 1, 12, 8, 0, tzinfo=UTC)
    assert search(world.member, "Subject 11")["state"] == "ok"
    assert len(fake.asked("search")) == 12


def test_every_request_is_limited_too(
    world: World, fake: FakeYouTube, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(ratelimit.LIMITS, "video_search", (2, timedelta(hours=1)))
    assert [search(world.member, "Git")["state"] for _ in range(3)] == ["ok", "ok", "wait"]


def test_guests_share_ten_and_each_has_three(
    visitor: Callable[[], Person], fake: FakeYouTube, new_person: NewPerson
) -> None:
    guests = [enter(visitor) for _ in range(4)]
    number = 0
    for guest, allowed in zip(guests, (3, 3, 3, 1), strict=True):
        for _ in range(allowed):
            number += 1
            assert search(guest, f"Subject {number}")["state"] == "ok"
        assert search(guest, "Something else")["state"] == "wait"
    assert len(fake.asked("search")) == 10
    assert search(new_person("Ada"), "Something else")["state"] == "ok"


def test_the_whole_server_has_a_limit(
    world: World, app: FastAPI, fake: FakeYouTube, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(app.state.settings, "youtube_daily_searches", 3)
    fake.gate = threading.Event()
    fake.gate.set()
    people = [world.member, world.organiser, world.stranger]
    with ThreadPoolExecutor() as pool:
        states = [
            r["state"] for r in pool.map(lambda n: search(people[n % 3], f"Subject {n}"), range(6))
        ]
    assert sorted(states) == ["ok"] * 3 + ["used_up"] * 3
    assert len(fake.asked("search")) == 3
    refused = search(world.member, "Subject 9")
    assert (refused["state"], refused["again_at"]) == ("used_up", MIDNIGHT)
    assert "Subject+9" in refused["search_url"]


def test_the_day_ends_at_midnight_in_california() -> None:
    def ends(*at: int) -> str:
        return limits.day_ends(datetime(*at, tzinfo=UTC)).isoformat()  # type: ignore[arg-type,misc]

    assert ends(2027, 1, 11, 7, 59) == "2027-01-11T08:00:00+00:00"
    assert ends(2027, 1, 11, 8, 0) == "2027-01-12T08:00:00+00:00"
    assert ends(2027, 7, 1, 7, 0) == "2027-07-02T07:00:00+00:00"
    assert ends(2027, 11, 7, 7, 0) == "2027-11-08T08:00:00+00:00"  # A day of 25 hours


@pytest.mark.parametrize(
    "refused",
    [
        refusal(403, "quotaExceeded"), refusal(403, "rateLimitExceeded"),
        refusal(403, "dailyLimitExceeded"), (429, b"not json"),
    ],
)  # fmt: skip
def test_when_google_says_it_is_enough(
    world: World, fake: FakeYouTube, clock: Clock, refused: tuple[int, bytes]
) -> None:
    fake.refuse["search"] = refused
    for person in (world.member, world.organiser):
        found = search(person, "Git")
        assert (found["state"], found["again_at"]) == ("used_up", MIDNIGHT)
    assert len(fake.calls) == 1
    fake.refuse = {}
    clock.time += DAY
    assert search(world.member, "Git")["state"] == "ok"


@pytest.mark.parametrize(
    "refused",
    [
        refusal(400, "badRequest"), refusal(403, "accessNotConfigured"),
        refusal(500, "backendError"), Failed("no_answer"),
    ],
)  # fmt: skip
def test_a_pause_after_three_failures(
    world: World, fake: FakeYouTube, clock: Clock, refused: Any
) -> None:
    fake.refuse["search"] = refused
    for _ in range(5):
        found = search(world.member, "Git")
        assert (found["state"], found["items"], found["again_at"]) == ("unavailable", [], None)
    assert len(fake.calls) == 3
    clock.time += timedelta(minutes=1)
    assert search(world.member, "Git")["state"] == "unavailable"
    assert len(fake.calls) == 4  # One attempt, and a new pause
    fake.refuse = {}
    assert search(world.member, "Git")["state"] == "unavailable"
    clock.time += timedelta(minutes=1)
    assert search(world.member, "Git")["state"] == "ok"


def test_an_older_answer_is_better_than_none(world: World, fake: FakeYouTube, clock: Clock) -> None:
    before = search(world.member, "Git")
    clock.time += 10 * DAY
    fake.refuse["search"] = refusal(403, "quotaExceeded")
    found = search(world.member, "Git")
    assert (found["state"], found["read_at"]) == ("ok", before["read_at"])
    assert titles(found) == titles(before)
    clock.time += 18 * DAY
    found = search(world.member, "Git")
    assert (found["state"], found["items"]) == ("used_up", [])


# --- 30 days (C44) ----------------------------------------------------------------------------


def test_details_are_read_again_after_20_days(
    world: World, fake: FakeYouTube, clock: Clock
) -> None:
    items = search(world.member, "Git")["items"]
    for item in items[:4]:  # The third is a playlist.
        ok(mark(world.member, item["id"], saved=True))
    ids = [item["url"].split("=")[1] for item in items]
    fake.known[ids[0]]["snippet"]["title"] = "A new title"
    del fake.known[ids[1]]
    fake.calls.clear()
    clock.time += 20 * DAY
    ok(world.member.get("/videos/mine"))
    assert not fake.calls
    clock.time += timedelta(minutes=1)
    for _ in range(2):
        mine = {i["id"]: i for i in ok(world.member.get("/videos/mine"))["items"]}
    assert len(mine) == 4
    assert mine[items[0]["id"]]["title"] == "A new title"
    assert mine[items[2]["id"]]["title"] == items[2]["title"]
    gone = mine[items[1]["id"]]
    assert (gone["title"], gone["channel"], gone["thumbnail_url"]) == (None, None, None)
    assert (gone["url"], gone["saved"]) == (items[1]["url"], True)
    # Once for both kinds, and once more for the one that is gone, but only once a day
    assert [name for name, _ in fake.calls] == ["videos", "playlists", "videos"]
    assert set(fake.calls[0][1]["id"].split(",")) == {ids[0], ids[1], ids[3]}


def test_nothing_is_kept_for_30_days(
    world: World, app: FastAPI, fake: FakeYouTube, clock: Clock, db: Session
) -> None:
    items = search(world.member, "Git")["items"]
    ok(mark(world.member, items[0]["id"], finished=True))
    fake.refuse = {"videos": refusal(500, "backendError")}
    clock.time += 27 * DAY
    assert ok(world.member.get("/videos/mine"))["items"][0]["title"] == items[0]["title"]
    clock.time += DAY + timedelta(minutes=1)
    # Never shown, even before anything has tidied it away
    assert service.Shown(db.scalars(select(Video)).first(), False, False).details["title"] is None  # type: ignore[arg-type]
    (left,) = ok(world.member.get("/videos/mine"))["items"]
    assert (left["title"], left["url"], left["finished"]) == (None, items[0]["url"], True)
    db.rollback()
    db.expire_all()
    (row,) = db.scalars(select(Video))  # The others were never kept by anyone.
    assert [getattr(row, name) for name in service.CLEARED] == [None] * len(service.CLEARED)
    assert db.scalar(select(func.count()).select_from(VideoSearch)) == 0

    fake.refuse = {}
    clock.time += DAY
    assert ok(world.member.get("/videos/mine"))["items"][0]["title"] == items[0]["title"]


def test_old_details_go_without_a_key_and_when_a_guest_enters(
    world: World, app: FastAPI, fake: FakeYouTube, clock: Clock, db: Session, visitor: Any
) -> None:
    search(world.member, "Git")
    app.state.youtube = None
    clock.time += 29 * DAY
    enter(visitor)
    assert db.scalar(select(func.count()).select_from(Video)) == 0
    assert db.scalar(select(func.count()).select_from(VideoSearch)) == 0


# --- Ideas ------------------------------------------------------------------------------------


def test_ideas_come_from_my_skills_and_goals(world: World, fake: FakeYouTube) -> None:
    me, space = world.member, world.space
    assert ok(me.get("/videos/ideas")) == {"items": []}
    wants(me, space, "Python")
    wants(me, space, "Git", level=2, target=3)
    offers(me, space, "SQL")
    goal = {"text": "Build a small robot", "skill_id": skill("C++")}
    ok(me.post(f"{space}/me/goals", goal))
    ok(me.post(f"{space}/me/goals", {"text": "Read data", "skill_id": skill("Python")}))
    assert ok(me.get("/videos/ideas"))["items"] == [
        {
            "words": "C++ for beginners",
            "level": "beginner",
            "because": "Your goal: Build a small robot",
        },
        {"words": "Python for beginners", "level": "beginner", "because": "Your goal: Read data"},
        {"words": "Intermediate Git", "level": "intermediate", "because": "You want to learn Git"},
    ]
    assert ok(world.organiser.get("/videos/ideas")) == {"items": []}
    for name in ("Docker", "Figma", "Chess", "Statistics", "JavaScript"):
        me.post(
            f"{space}/me/skills",
            {"skill_id": skill(name), "direction": "learn", "level": 0, "target_level": 1},
        )
    assert len(ok(me.get("/videos/ideas"))["items"]) == 6
    assert not fake.calls


# --- Keeping and sharing (C45, D91) -----------------------------------------------------------


def test_marks_are_mine_and_give_no_xp(world: World, fake: FakeYouTube, clock: Clock) -> None:
    one, two = search(world.member, "Git")["items"][:2]
    before = ok(world.member.get("/me/progress"))
    made = ok(mark(world.member, one["id"], saved=True, finished=True))
    assert made == {**one, "saved": True, "finished": True}
    clock.time += timedelta(minutes=1)
    ok(mark(world.member, two["id"], saved=True))
    assert ok(world.member.get("/me/progress")) == before
    assert ok(world.member.get("/me/notifications"))["items"] == []
    mine = ok(world.member.get("/videos/mine"))["items"]
    assert [i["id"] for i in mine] == [two["id"], one["id"]]
    assert search(world.member, "Git")["items"][0]["finished"]
    assert not search(world.organiser, "Git")["items"][0]["saved"]
    assert ok(world.organiser.get("/videos/mine")) == {"items": []}
    ok(mark(world.member, two["id"]))
    assert len(ok(world.member.get("/videos/mine"))["items"]) == 1
    assert code_of(mark(world.member, str(uuid.UUID(int=1)), saved=True)) == (404, "not_found")


def test_a_guest_may_keep_videos(
    visitor: Callable[[], Person], fake: FakeYouTube, db: Session
) -> None:
    guest = enter(visitor)
    item = search(guest, "Git")["items"][0]
    ok(mark(guest, item["id"], saved=True))
    assert len(ok(guest.get("/videos/mine"))["items"]) == 1


def test_an_account_takes_its_marks_with_it(world: World, fake: FakeYouTube, db: Session) -> None:
    item = search(world.member, "Git")["items"][0]
    ok(mark(world.member, item["id"], saved=True))
    response = world.member.post("/me/delete", {"current_password": PASSWORD})
    assert response.status_code == 204, response.text
    assert db.scalar(select(func.count()).select_from(VideoMark)) == 0


def test_videos_of_a_session(
    world: World, new_person: NewPerson, fake: FakeYouTube, db: Session, clock: Clock
) -> None:
    offers(world.organiser, world.space, "SQL")
    made = book(world.member, world.organiser, world.space)
    path = f"{world.space}/sessions/{made['id']}/videos"
    ids = [i["id"] for i in search(world.member, "Joins in SQL")["items"]]
    assert ok(world.member.get(path)) == {"items": []}
    got = ok(world.member.put(path, {"video_ids": [ids[2], ids[0], ids[2]]}))["items"]
    assert [i["id"] for i in got] == [ids[2], ids[0]]
    assert ok(world.organiser.get(path))["items"] == got

    assert code_of(world.member.put(path, {"video_ids": ids[:11]})) == (422, "invalid_input")
    unknown = {"video_ids": [str(uuid.UUID(int=1))]}
    assert code_of(world.member.put(path, unknown)) == (422, "unknown_resource")
    (other,) = crowd(world, new_person, "Nia")
    for person in (other, world.stranger):
        assert code_of(person.get(path)) == (404, "not_found")
        assert code_of(person.put(path, {"video_ids": []})) == (404, "not_found")

    # Old details of an attached video are read again too, and it is never deleted.
    fake.calls.clear()
    clock.time += 21 * DAY
    assert len(ok(world.organiser.get(path))["items"]) == 2
    assert [name for name, _ in fake.calls] == ["videos", "playlists"]
    clock.time += 30 * DAY
    service.tidy(db)
    db.commit()
    assert db.scalar(select(func.count()).select_from(SessionVideo)) == 2


def test_a_cancelled_session_keeps_its_videos(world: World, fake: FakeYouTube) -> None:
    offers(world.organiser, world.space, "SQL")
    made = book(world.member, world.organiser, world.space)
    path = f"{world.space}/sessions/{made['id']}"
    id_ = search(world.member, "Joins")["items"][0]["id"]
    ok(world.member.put(f"{path}/videos", {"video_ids": [id_]}))
    ok(world.organiser.post(f"{path}/cancel", {"version": made["version"]}))
    refused = world.member.put(f"{path}/videos", {"video_ids": []})
    assert code_of(refused) == (409, "already_cancelled")
    assert len(ok(world.member.get(f"{path}/videos"))["items"]) == 1


# --- The policy for pages ---------------------------------------------------------------------


def test_only_pictures_may_come_from_youtube(tmp_path: Any, app: FastAPI) -> None:
    (tmp_path / "index.html").write_text("<!doctype html>")
    site = create_app(make_settings(web_dir=tmp_path))
    policy = TestClient(site).get("/").headers["content-security-policy"]
    assert dict(rule.split(" ", 1) for rule in policy.split("; ")) == {
        "default-src": "'self'", "img-src": "'self' https://i.ytimg.com", "object-src": "'none'",
        "base-uri": "'none'", "form-action": "'self'", "frame-ancestors": "'none'",
    }  # fmt: skip
    assert "ytimg" not in TestClient(site).get(f"{API}/health").headers["content-security-policy"]
    site.state.engine.dispose()


def test_counters_name_nobody(world: World, fake: FakeYouTube, db: Session) -> None:
    search(world.member, "Git")
    for key in db.scalars(select(RateLimit.key_hash)):
        assert len(key) == 32
