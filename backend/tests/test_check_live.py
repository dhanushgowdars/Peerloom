"""The check of the public demonstration: when it waits, and what it never accepts."""

from typing import Any

import pytest

import check_live

READY = (200, {"status": "ok"}, {})
PROXY = (502, "Bad Gateway", {"x-render-routing": "no-deploy"})
ME = {"id": "me"}
GOAL = {"id": "goal", "text": "Still here after a restart"}


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def sleep(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def host(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Answers in the given order, the last one again and again. Returns the paths asked."""

    def answers(health: list[Any], **others: Any) -> list[str]:
        clock, asked = Clock(), []

        def ask(self: Any, path: str, *_: Any, **__: Any) -> Any:
            asked.append(path)
            if path.endswith("/health"):
                answer = health.pop(0) if len(health) > 1 else health[0]
            else:
                answer = others["goals" if path.endswith("/goals") else "me"]
            if isinstance(answer, Exception):
                raise answer
            return answer

        monkeypatch.setattr(
            check_live,
            "time",
            type(
                "T",
                (),
                {"monotonic": staticmethod(lambda: clock.now), "sleep": staticmethod(clock.sleep)},
            ),
        )
        monkeypatch.setattr(check_live.Visitor, "ask", ask)
        monkeypatch.setattr(check_live, "failed", [])
        return asked

    return answers


def kept() -> list[str]:
    guest = check_live.Visitor()
    guest.space = "/space"
    check_live.check_kept(guest, ME, GOAL)
    return check_live.failed


GOOD = {"me": (200, ME, {}), "goals": (200, {"items": [GOAL]}, {})}


def test_answers_of_a_starting_host_are_asked_again(host: Any) -> None:
    waiting_page = (200, "<html>Starting</html>", {})
    asked = host([PROXY, ConnectionResetError(), waiting_page, (503, {}, {}), READY], **GOOD)
    assert kept() == []
    # Saved data is not touched before the application is ready.
    assert asked == [*["/api/v1/health"] * 5, "/space/me", "/space/me/goals"]


def test_waiting_ends(host: Any) -> None:
    asked = host([PROXY])
    assert kept() == ["The server started again"]
    assert len(asked) == check_live.LONGEST_START / check_live.PAUSE + 1


@pytest.mark.parametrize("answer", [(500, {}, {}), (404, "", {}), (200, {"status": "no"}, {})])
def test_other_answers_fail_at_once(host: Any, answer: Any) -> None:
    asked = host([answer])
    assert kept() == ["The server started again"]
    assert len(asked) == 1


def test_a_server_that_never_slept_proves_nothing(host: Any) -> None:
    host([READY], **GOOD)
    assert kept() == ["It had been asleep"]


@pytest.mark.parametrize(
    ("changed", "fault"),
    [
        ({"me": (401, {}, {})}, "The same guest is still signed in"),
        ({"me": (200, {"id": "someone else"}, {})}, "The same guest is still signed in"),
        ({"goals": PROXY}, "What the guest saved is still there"),
        ({"goals": (200, {"items": []}, {})}, "What the guest saved is still there"),
        (
            {"goals": (200, {"items": [GOAL | {"id": "a new one"}]}, {})},
            "What the guest saved is still there",
        ),
    ],
)
def test_lost_data_is_a_failure_and_is_asked_once(host: Any, changed: Any, fault: str) -> None:
    asked = host([PROXY, READY], **(GOOD | changed))
    assert kept() == [fault]
    assert asked.count("/space/me/goals") == 1
