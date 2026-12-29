"""Opens every listed link, by hand, with `python -m app.cli check-links`. Never by the server."""

import html
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Protocol

_AGENT = {"User-Agent": "link-checker", "Accept-Language": "en"}


class Listed(Protocol):
    @property
    def url(self) -> str: ...
    @property
    def title(self) -> str: ...
    @property
    def publisher(self) -> str: ...
    @property
    def language(self) -> str: ...


@dataclass(frozen=True)
class Checked:
    url: str
    status: int  # 0 when nothing answered
    page_title: str
    provider: str
    language: str
    ok: bool


def _get(url: str) -> tuple[int, str]:
    # Only https links from the list in the repository are opened.
    request = urllib.request.Request(url, headers=_AGENT)  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:  # noqa: S310
            return answer.status, answer.read(3_000_000).decode("utf-8", "replace")
    except urllib.error.HTTPError as error:
        return error.code, ""
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        return 0, ""


def _plain(text: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())


def check_one(entry: Listed) -> Checked:
    """A video or playlist is asked for its real title and channel. A page is read.

    The listed title must be the video's title, or appear on the page.
    """
    url = entry.url
    if urllib.parse.urlsplit(url).hostname == "www.youtube.com":
        query = urllib.parse.urlencode({"format": "json", "url": url})
        status, body = _get("https://www.youtube.com/oembed?" + query)
        try:
            found = json.loads(body)
            title, channel = _plain(found["title"]), found["author_name"]
        except (ValueError, KeyError):
            title, channel = "", ""
        ok = status == 200 and title == entry.title and channel == entry.publisher
        return Checked(url, status, title, channel, entry.language, ok)
    status, body = _get(url)
    found_title = re.search(r"<title[^>]*>(.*?)</title>", body, re.S | re.I)
    title = _plain(found_title[1]) if found_title else ""
    wanted = entry.title.casefold()
    ok = status == 200 and wanted in f"{title} {_plain(body)}".casefold()
    return Checked(url, status, title, entry.publisher, entry.language, ok)


def check_all(entries: Iterable[Listed]) -> list[Checked]:
    with ThreadPoolExecutor(max_workers=6) as pool:
        return list(pool.map(check_one, entries))
