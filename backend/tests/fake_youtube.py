"""Stands in for YouTube, so that no test ever uses the network or a real key.

It answers in the form that Google documents. Every search finds the same 12 things for its
words: one is a playlist and one has a very long title. Some words do something else:

- "used up": today's searches are used up
- "broken": YouTube fails, which gives the state "unavailable"
- "nothing": nothing is found
- "too often": the state "wait", only in browser_server.py
"""

import hashlib
import json
import threading
from html import escape
from typing import Any
from urllib.parse import parse_qsl, urlsplit

from pydantic import SecretStr

from app.videos.youtube import Failed

LONG = (
    "Everything you need to know, from the very first steps to a finished project, explained"
    " slowly with many examples"
)
KINDS = [
    ("in one hour", "PT1H2M3S", "en"), ("for beginners & friends", "PT12M", None),
    ("<explained>", "PT59S", "hi"), (LONG, "P1DT1S", "en"), ("live", "P0D", None),
    ("in Kannada", "PT45M", "kn"), ("exercises", "PT8M5S", "en"), ("mistakes", "PT20M", "es"),
    ("part 1", "PT15M", "en"), ("part 2", "PT16M", "en"), ("part 3", "PT17M", None),
]  # fmt: skip
CHANNEL = "Example Lessons & More"


def refusal(status: int, reason: str) -> tuple[int, bytes]:
    error = {"code": status, "message": "Refused", "errors": [{"reason": reason}]}
    return status, json.dumps({"error": error}).encode()


class FakeYouTube:
    """Use it as the `send` of `YouTube`."""

    def __init__(self) -> None:
        self.known: dict[str, dict[str, Any]] = {}
        self.calls: list[tuple[str, dict[str, str]]] = []
        self.urls: list[str] = []
        self.keys: list[str] = []
        self.refuse: dict[str, tuple[int, bytes] | Failed] = {}  # By "search", "videos" …
        self.gate: threading.Event | None = None  # Holds every search back while it is closed
        self.arrived = threading.Event()

    def asked(self, what: str) -> list[dict[str, str]]:
        return [values for name, values in self.calls if name == what]

    def __call__(self, url: str, key: SecretStr) -> tuple[int, bytes]:
        parts = urlsplit(url)
        what, values = parts.path.rsplit("/", 1)[1], dict(parse_qsl(parts.query))
        self.urls.append(url)
        self.keys.append(key.get_secret_value())
        self.calls.append((what, values))
        if refused := self.refuse.get(what):
            if isinstance(refused, Failed):
                raise refused
            return refused
        if what != "search":
            found = [self.known[id_] for id_ in values["id"].split(",") if id_ in self.known]
            return self._answer(found)
        self.arrived.set()
        if self.gate:
            self.gate.wait(10)
        words = values["q"]
        if "used up" in words:
            return refusal(403, "quotaExceeded")
        if "broken" in words:
            return refusal(500, "backendError")
        return self._answer([] if "nothing" in words else self._find(words, values["type"]))

    @staticmethod
    def _answer(items: list[dict[str, Any]]) -> tuple[int, bytes]:
        return 200, json.dumps({"kind": "youtube#listResponse", "items": items}).encode()

    def _find(self, words: str, kinds: str) -> list[dict[str, Any]]:
        start = hashlib.sha256(words.casefold().encode()).hexdigest()[:8]
        found = []
        for number, (title, length, language) in enumerate(KINDS):
            found.append(self._make("video", f"{start}_{number:02}", f"{words} {title}", number))
            self.known[f"{start}_{number:02}"]["contentDetails"] = {"duration": length}
            if language:
                about = self.known[f"{start}_{number:02}"]["snippet"]
                about["defaultAudioLanguage"] = language
        found.insert(2, self._make("playlist", f"PL{start}", f"{words}: the whole course", 20))
        self.known[f"PL{start}"]["contentDetails"] = {"itemCount": 24}
        return [item for item in found if item["id"]["kind"].split("#")[1] in kinds.split(",")]

    def _make(self, kind: str, id_: str, title: str, number: int) -> dict[str, Any]:
        folder = f"https://i.ytimg.com/vi/{id_}"
        about = {
            "publishedAt": f"2026-03-{number + 1:02}T10:00:00Z",
            "title": title,
            "channelTitle": CHANNEL,
            "thumbnails": {
                "default": {"url": f"{folder}/default.jpg", "width": 120, "height": 90},
                "medium": {"url": f"{folder}/mqdefault.jpg", "width": 320, "height": 180},
                "high": {"url": f"{folder}/hqdefault.jpg", "width": 480, "height": 360},
            },
        }
        self.known[id_] = {"kind": f"youtube#{kind}", "id": id_, "snippet": about}
        # A search writes some characters as they stand in a web page.
        written = {**about, "title": escape(title), "channelTitle": escape(CHANNEL)}
        return {"id": {"kind": f"youtube#{kind}", f"{kind}Id": id_}, "snippet": written}
