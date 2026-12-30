# Evidence: the live demonstration

**Address:** <https://peerloom.onrender.com> · **Deployed commit:** `4038b43` · **Checked:** 30 December 2026

Free plans of Render and Neon, for guests only. This page does not replace the owner's walkthrough (4.5, 4.6), acceptance of the screens (C38, C49, C50) or agreement with the page **Privacy** (D94). Those are open.

## Result

The complete check passed in run [52804123368](https://github.com/dhanushgowdars/Peerloom/actions/runs/52804123368), with the corrected script at commit `452eb59`:

| Check | Result |
| --- | --- |
| First page, content policy, HTTPS header, protected cookie | Passed |
| Making an account | Refused with 403 |
| Pages that describe the API | Off |
| A change sent from another site | Refused with 403 |
| Seven reads of the guest's own community | All 200 |
| The same seven of another guest's community | All 404 |
| Without a cookie | Refused |
| Discovery of strangers | Off |
| A search of YouTube with the real key | 11 results |
| The same search by a second guest | Answered from what was stored |
| **After 17 minutes without a request** | **The server had been asleep, and was ready after 38 seconds** |
| **The same guest, with the cookie from before** | **Still signed in** |
| **The goal saved before the pause, with the same identifier** | **Still there** |

The workflow **Demo clean-up** also passed against the hosted database, in run [52799080035](https://github.com/dhanushgowdars/Peerloom/actions/runs/52799080035). There was nothing to delete yet.

## The first check failed

Run [52799334045](https://github.com/dhanushgowdars/Peerloom/actions/runs/52799334045) ended with `What the guest saved is still there: 502`.

**The cause was the check, together with how the host wakes a server.** Nothing was lost, and the application did not change.

- After the pause, the script sent **one** request, for the saved goals. It did not ask first whether the server was ready, and did not ask again.
- The 502 came after about one second. The application has no answer with 502: its own failures are 500 or 503, in JSON. A real start takes about 38 seconds. So the answer came from the host's proxy, before the application ran.
- Asked again some minutes later, the host held the first request for 38.7 seconds. Then the application answered.
- The rest of the start was read again. The port opens only when the database is up to date, so a half-ready server cannot answer.

No page by Render about this quick 502 was found. [Other developers report the same](https://github.com/sahilmor/zenith/pull/72). Its exact cause inside Render is not known.

**The correction,** in [`check_live.py`](../../../backend/check_live.py):

- It asks for `/api/v1/health` until the application itself says `ok`, which includes the database. A page to wait on does not count, even with 200.
- Only 502, 503, 504, a lost connection or such a page are asked again, every five seconds and for five minutes at most. Any other answer fails at once.
- It fails if the server had not slept, because then the pause proves nothing.
- The same guest and the same goal are then compared by identifier, **once**. This is stricter than before.

Eleven tests in [`test_check_live.py`](../../../backend/tests/test_check_live.py) cover this, also that a lost guest, another guest, a missing goal or a new goal with the same text all fail.

**What a visitor can notice:** the quick 502 can also meet a person who arrives while the server sleeps. Opening the page again helps. Keeping the server awake would use up the free hours, so that is not done.

## Security review

By the developer, not independent.

| Looked at | Result |
| --- | --- |
| JavaScript packages, `npm audit` | No known vulnerability |
| Python packages, `pip-audit` with the locked versions | No known vulnerability |
| Every commit on every branch, for keys of Google, Neon, Render, GitHub, AWS, private keys and database addresses with a password | Only invented examples, such as `peerloom:peerloom@localhost` |
| Files with settings | Only `backend/.env.example`, with placeholders |
| Logs of the clean-up and of the failed check | The database address is masked. No key. |
| Scripts that the live site sends to browsers | No key and no database address |
| Workflows | All can only read the repository. No `pull_request_target`. One secret, given to one step of one workflow, which never runs for a pull request. Only actions made by GitHub are used. |
| `render.yaml` | Free plan, guests only, discovery off. The two secrets are named and have no value. |

**Recommended to the owner, both free:** Dependabot alerts are off, and `main` is not protected. GitHub's scan for secrets and its push protection are on.

**Could not be seen from here:** the dashboards of Render, Neon and Google. So the plans, the hours used, the restriction of the key and Render's log were not checked.

## Not checked

- Each screen on the live server. The browser tests run against a local one.
- Many visitors at the same time
- More than one real search
