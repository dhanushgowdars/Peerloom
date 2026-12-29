"""Check a public demonstration from outside: python check_live.py https://address [--cold]

Needs nothing but Python. It enters as two guests, and uses at most one search of YouTube's day.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any

API = "/api/v1"
ASLEEP = 17 * 60  # Render puts a free server to sleep after 15 minutes.
base = sys.argv[1].rstrip("/")
failed: list[str] = []


def check(what: str, passed: bool, found: object = "") -> None:
    print(f"[{'ok' if passed else 'FAILED'}] {what}" + (f": {found}" if found != "" else ""))
    if not passed:
        failed.append(what)


class Visitor:
    def __init__(self) -> None:
        self.cookie = self.token = self.space = ""

    def ask(
        self, path: str, body: Any = None, origin: str = base, method: str = ""
    ) -> tuple[int, Any, Any]:
        headers = {"Content-Type": "application/json", "User-Agent": "peerloom-check"}
        if self.cookie:
            headers |= {"Cookie": self.cookie, "X-CSRF-Token": self.token}
        if body is not None:
            headers["Origin"] = origin
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(  # noqa: S310
            base + path, data, headers, method=method or ("GET" if body is None else "POST")
        )
        try:
            answer = urllib.request.urlopen(request, timeout=180)  # noqa: S310
        except urllib.error.HTTPError as error:
            answer = error
        text = answer.read()
        try:
            return answer.status, json.loads(text), answer.headers
        except ValueError:
            return answer.status, text.decode(errors="replace"), answer.headers

    def enter(self) -> str:
        profile = self.ask(f"{API}/demo/profile?scenario=exchange")[1]
        status, answer, headers = self.ask(f"{API}/auth/guest", profile)
        if status != 201:
            sys.exit(f"A guest could not enter: {status} {answer}")
        cookie = str(headers["Set-Cookie"])
        self.cookie, self.token = cookie.split(";")[0], answer["csrf_token"]
        self.space = f"{API}/spaces/{answer['space_id']}"
        return cookie


def main() -> None:
    nobody, one, two = Visitor(), Visitor(), Visitor()
    start = time.monotonic()
    status, page, headers = nobody.ask("/")
    check("The first page opens", status == 200 and "Peerloom" in page)
    print(f"     First answer after {time.monotonic() - start:.0f} s")
    check("Pages allow only their own scripts", "'self'" in headers["Content-Security-Policy"])
    check(
        "Browsers are told to use HTTPS", "max-age" in (headers["Strict-Transport-Security"] or "")
    )
    offered = nobody.ask(f"{API}/demo/scenarios")[1]
    check("The server is for guests only", offered["available"] and offered["guests_only"])
    account = {"display_name": "A", "email": "a@example.com", "password": "only-a-test-word"}
    refused = nobody.ask(f"{API}/auth/register", account)
    check("Nobody can make an account", refused[1]["code"] == "guests_only", refused[0])
    check("The API's own pages are off", nobody.ask("/docs")[0] == 404)

    cookie = one.enter()
    two.enter()
    safe = all(word in cookie for word in ("__Host-", "Secure", "HttpOnly", "SameSite"))
    check("The cookie is protected", safe)
    other = nobody.ask(f"{API}/auth/guest", {}, origin="https://elsewhere.example")
    check("Other sites are refused", other[0] == 403, other[0])

    parts = ["", "/members", "/me", "/me/skills", "/sessions", "/requests", "/leaderboard"]
    mine = [one.ask(one.space + part)[0] for part in parts]
    theirs = [one.ask(two.space + part)[0] for part in parts]
    check("A guest sees their own community", set(mine) == {200}, mine)
    check("A guest cannot see another guest's", set(theirs) == {404}, theirs)
    check("Without a cookie nothing opens", nobody.ask(one.space)[0] == 401)
    check("Discovery of strangers is off", one.ask(f"{API}/discover")[0] == 403)

    search = f"{API}/videos/search?q=bread%20baking"
    first, again = one.ask(search)[1], two.ask(search)[1]
    check("YouTube answers", first["state"] == "ok" and bool(first["items"]), first["state"])
    if first["items"]:
        print(f"     {len(first['items'])} results. The first: {first['items'][0]['title']}")
    same = first["read_at"] is not None and first["read_at"] == again["read_at"]
    check("The same search is not asked twice", same)

    skill = one.ask(f"{one.space}/me/skills")[1]["items"][0]["skill"]["id"]
    goal = {"text": "Still here after a restart", "skill_id": skill}
    saved = one.ask(f"{one.space}/me/goals", goal)
    check("A guest can save something", saved[0] == 201, saved[0])
    if "--cold" in sys.argv:
        print(f"     Waiting {ASLEEP // 60} minutes, so that the server sleeps", flush=True)
        time.sleep(ASLEEP)
        start = time.monotonic()
        status, goals, _ = one.ask(f"{one.space}/me/goals")
        print(f"     Answer after {time.monotonic() - start:.0f} s. Many seconds: it had slept.")
        kept = status == 200 and goal["text"] in json.dumps(goals)
        check("What the guest saved is still there", kept, status)
    print(f"{len(failed)} failed: {', '.join(failed)}" if failed else "All checks passed.")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
