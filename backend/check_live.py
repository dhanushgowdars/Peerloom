"""Check a public demonstration from outside: python check_live.py https://address [--cold]

Needs nothing but Python. It enters as two guests, and uses at most one search of YouTube's day.
"""

import http.client
import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any

API = "/api/v1"
ASLEEP = 17 * 60  # Render puts a free server to sleep after 15 minutes.
WAKING = {502, 503, 504}  # What a host's proxy answers while the server behind it starts.
LONGEST_START = 5 * 60
PAUSE = 5
base = ""
failed: list[str] = []


def check(what: str, passed: bool, found: object = "") -> None:
    print(f"[{'ok' if passed else 'FAILED'}] {what}" + (f": {found}" if found != "" else ""))
    if not passed:
        failed.append(what)


class Visitor:
    def __init__(self) -> None:
        self.cookie = self.token = self.space = ""

    def ask(
        self, path: str, body: Any = None, origin: str = "", method: str = ""
    ) -> tuple[int, Any, Any]:
        headers = {"Content-Type": "application/json", "User-Agent": "peerloom-check"}
        if self.cookie:
            headers |= {"Cookie": self.cookie, "X-CSRF-Token": self.token}
        if body is not None:
            headers["Origin"] = origin or base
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


def wake() -> tuple[bool, bool]:
    """Ask until the application itself says that it and its database are ready.

    Only answers that a starting server explains are asked again, and only for some minutes. The
    second value says whether the server had to start.
    """
    start, slept = time.monotonic(), False
    while True:
        try:
            status, answer, headers = Visitor().ask(f"{API}/health")
            # A page to wait on can also be a 200, so the answer has to be the application's own.
            ready = status == 200 and answer == {"status": "ok"}
            starting = status in WAKING or (status == 200 and isinstance(answer, str))
            found = f"{status} {headers.get('x-render-routing') or ''}".strip()
        except (OSError, http.client.HTTPException) as error:
            ready, starting, found = False, True, type(error).__name__
        passed = time.monotonic() - start
        slept = slept or not ready or passed >= PAUSE
        print(f"     After {passed:.0f} s: {'ready' if ready else found}", flush=True)
        if ready or not starting or passed >= LONGEST_START:
            return ready, slept
        time.sleep(PAUSE)


def check_kept(guest: Visitor, before: Any, goal: Any) -> None:
    """The same guest, with the cookie from before, still has exactly what they saved."""
    ready, slept = wake()
    check("The server started again", ready)
    if not ready:
        return
    # Otherwise this shows nothing about a start. A visitor can have kept the server awake.
    check("It had been asleep", slept)
    status, me, _ = guest.ask(f"{guest.space}/me")
    check("The same guest is still signed in", status == 200 and me["id"] == before["id"], status)
    status, goals, _ = guest.ask(f"{guest.space}/me/goals")
    kept = status == 200 and goal in goals["items"]
    check("What the guest saved is still there", kept, status)


def main() -> None:
    global base
    base = sys.argv[1].rstrip("/")
    nobody, one, two = Visitor(), Visitor(), Visitor()
    check("The server is ready", wake()[0])
    if failed:
        sys.exit("Nothing else can be checked.")
    status, page, headers = nobody.ask("/")
    check("The first page opens", status == 200 and "Peerloom" in page)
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
        before = one.ask(f"{one.space}/me")[1]
        print(f"     Waiting {ASLEEP // 60} minutes, so that the server sleeps", flush=True)
        time.sleep(ASLEEP)
        check_kept(one, before, saved[1])
    print(f"{len(failed)} failed: {', '.join(failed)}" if failed else "All checks passed.")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
