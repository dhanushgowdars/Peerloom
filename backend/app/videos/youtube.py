"""Asks YouTube's official API. The key is sent in a header only, and never put in a message."""

import http.client
import json
import re
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime
from html import unescape
from typing import Any
from urllib.parse import urlencode, urlsplit

from pydantic import SecretStr

BASE = "https://youtube.googleapis.com/youtube/v3/"
KINDS = ("video", "playlist")
TIMEOUT = 4  # Seconds for each step of a call
LONGEST = 8  # Seconds for reading an answer
MAX_ANSWER = 5_000_000  # 50 long descriptions fit easily
FOUND_AT_ONCE = 12
READ_AT_ONCE = 50  # The most that YouTube allows
# Each call may hold a database connection, and the pool has 15.
AT_THE_SAME_TIME = 4
_USED_UP = {
    "quotaExceeded", "rateLimitExceeded", "dailyLimitExceeded", "userRateLimitExceeded",
}  # fmt: skip
_ID = {"video": re.compile(r"[A-Za-z0-9_-]{11}"), "playlist": re.compile(r"[A-Za-z0-9_-]{5,64}")}
_LANGUAGE = re.compile(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*")
_LENGTH = re.compile(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?")


class Failed(Exception):
    """YouTube gave no useful answer. The reason is one safe word."""

    def __init__(self, reason: str, *, used_up: bool = False) -> None:
        super().__init__(reason)
        self.reason, self.used_up = reason, used_up


@dataclass(frozen=True)
class Details:
    """What YouTube says about one video or playlist, word for word."""

    kind: str
    youtube_id: str
    title: str
    channel: str | None = None
    thumbnail_url: str | None = None
    published_at: datetime | None = None
    seconds: int | None = None
    videos_inside: int | None = None
    language: str | None = None


# --- Sending -------------------------------------------------------------------------------


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_: Any) -> None:
        return None  # The key must never go to another address.


_opener = urllib.request.build_opener(_NoRedirects)


def _read(answer: Any) -> bytes:
    ends, body = time.monotonic() + LONGEST, b""
    while part := answer.read1(65_536):
        body += part
        if len(body) > MAX_ANSWER or time.monotonic() > ends:
            raise Failed("answer_too_large_or_slow")
    return body


def send(url: str, key: SecretStr) -> tuple[int, bytes]:
    """The only place that uses the network. Tests replace it."""
    headers = {"X-Goog-Api-Key": key.get_secret_value(), "Accept": "application/json"}
    try:
        request = urllib.request.Request(url, headers=headers)  # noqa: S310  # Always BASE
        try:
            answer = _opener.open(request, timeout=TIMEOUT)
        except urllib.error.HTTPError as error:
            answer = error  # A refusal is an answer too.
        with answer:
            return answer.status, _read(answer)
    except (OSError, http.client.HTTPException, ValueError):
        # `from None`, because Python's message about a malformed header repeats the key.
        raise Failed("no_answer") from None


Send = Callable[[str, SecretStr], tuple[int, bytes]]


# --- Reading answers. Nothing in them is trusted. --------------------------------------------


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _text(value: Any) -> str | None:
    if not isinstance(value, str) or not value.strip() or "\0" in value or len(value) > 500:
        return None
    try:
        value.encode()
    except UnicodeEncodeError:
        return None
    return value


def _picture(thumbnails: Any) -> str | None:
    # "medium" and "maxres" have the shape of a video. The others have black bars.
    for size in ("medium", "maxres", "high", "default"):
        url = _text(_dict(_dict(thumbnails).get(size)).get("url"))
        if url and urlsplit(url)[:2] == ("https", "i.ytimg.com"):
            return url
    return None


def _moment(value: Any) -> datetime | None:
    try:
        moment = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return moment if moment.tzinfo else None


def _seconds(value: Any) -> int | None:
    found = _LENGTH.fullmatch(value) if isinstance(value, str) and len(value) < 40 else None
    if not found:
        return None
    days, hours, minutes, seconds = (int(part or 0) for part in found.groups())
    total = ((days * 24 + hours) * 60 + minutes) * 60 + seconds
    return total if 0 < total < 2**31 else None  # A live video has no length yet.


def _details(kind: str, id_: Any, item: dict[str, Any]) -> Details | None:
    about, content = _dict(item.get("snippet")), _dict(item.get("contentDetails"))
    title = _text(about.get("title"))
    if title is None or not isinstance(id_, str) or not _ID[kind].fullmatch(id_):
        return None
    count = content.get("itemCount")
    language = about.get("defaultAudioLanguage") or about.get("defaultLanguage")
    return Details(
        kind=kind,
        youtube_id=id_,
        title=title,
        channel=_text(about.get("channelTitle")),
        thumbnail_url=_picture(about.get("thumbnails")),
        published_at=_moment(about.get("publishedAt")),
        seconds=_seconds(content.get("duration")) if kind == "video" else None,
        videos_inside=count if type(count) is int and 0 <= count < 2**31 else None,
        language=language
        if isinstance(language, str) and _LANGUAGE.fullmatch(language) and len(language) <= 35
        else None,
    )


def _why(status: int, answer: Any) -> Failed:
    error = _dict(_dict(answer).get("error"))
    listed = error.get("errors")
    reasons = [_dict(e).get("reason") for e in listed] if isinstance(listed, list) else []
    used_up = status == 429 or any(isinstance(r, str) and r in _USED_UP for r in reasons)
    safe = [r for r in reasons if isinstance(r, str) and re.fullmatch(r"[A-Za-z]{1,40}", r)]
    return Failed(f"{status}_{safe[0] if safe else 'refused'}", used_up=used_up)


class YouTube:
    """One key, shared by everyone on this server."""

    def __init__(self, key: SecretStr, send: Send = send) -> None:
        self._key, self._send = key, send
        self.places = threading.BoundedSemaphore(AT_THE_SAME_TIME)

    def _ask(self, what: str, **values: str | int) -> list[dict[str, Any]]:
        status, body = self._send(f"{BASE}{what}?{urlencode(values)}", self._key)
        try:
            answer = json.loads(body)
        except (ValueError, RecursionError):
            answer = None
        if status != 200:
            raise _why(status, answer)
        items = _dict(answer).get("items")
        if not isinstance(items, list):
            raise Failed("unreadable")
        return [_dict(item) for item in items]

    def search(self, words: str, kind: str | None, language: str | None) -> list[Details]:
        """At most 12 results, in YouTube's own order. This uses one of the day's searches."""
        values: dict[str, str | int] = {
            "part": "snippet",
            "q": words,
            "type": kind or ",".join(KINDS),
            "maxResults": FOUND_AT_ONCE,
            "safeSearch": "strict",
        }
        if language:
            values["relevanceLanguage"] = language
        found: dict[tuple[str, str], Details] = {}
        for item in self._ask("search", **values):
            id_ = _dict(item.get("id"))
            for one in KINDS:
                details = _details(one, id_.get(f"{one}Id"), item)
                if details:
                    # Only the search writes titles as they stand in a web page.
                    plain = replace(
                        details,
                        title=unescape(details.title),
                        channel=details.channel and unescape(details.channel),
                    )
                    found.setdefault((one, details.youtube_id), plain)
        return list(found.values())[:FOUND_AT_ONCE]

    def read(self, wanted: list[tuple[str, str]]) -> dict[tuple[str, str], Details]:
        """Full details by kind and id. What YouTube no longer shows is missing."""
        found = {}
        for kind in KINDS:
            ids = [id_ for one, id_ in wanted if one == kind]
            for start in range(0, len(ids), READ_AT_ONCE):
                values: dict[str, str | int] = {
                    "part": "snippet,contentDetails",
                    "id": ",".join(ids[start : start + READ_AT_ONCE]),
                }
                if kind == "playlist":  # Otherwise only 5. For videos it is not allowed.
                    values["maxResults"] = READ_AT_ONCE
                for item in self._ask(f"{kind}s", **values):
                    details = _details(kind, item.get("id"), item)
                    if details:
                        found[kind, details.youtube_id] = details
        return found
