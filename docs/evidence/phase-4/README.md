# Phase 4 evidence

**Code tested:** `d7da0d98469a2e46d968c4383488ccb97f109fd6`, on 28 December 2026.
**CI:** [run 52346710586](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/runs/52346710586). Later commits change documents only.

Every person, space and result here is invented. This phase says nothing about whether real people learn more.

## Results

| Check | Result |
| --- | --- |
| Tests in CI, PostgreSQL 16, Python 3.12 and 3.13 | 1,168 passed, none failed or skipped |
| Tests from earlier phases | Every one is still present and passing. Four files changed: a table count twice, one new route in the permission list, and the sample's fingerprint leaves out one new, empty column. |
| Browser journeys, with no network | 9 passed |
| Branch coverage of the backend and engine | 98% |
| Lint, format, types, and audits of Python and JavaScript packages | Passed |
| Benchmark repeated in CI | Exactly the committed results. No weight, rule or seed changed. |
| Docker demo from a fresh clone | Passed, including a restart, the deployment check, the logs, and a backup and restore |
| Deliberate faults added to the new rules | 32 tried. 29 were caught at first. One of the other three showed a real fault, and two showed missing tests. After the fixes, all are caught. |

## Acceptance criteria

| ID | Result | Evidence |
| --- | --- | --- |
| 4.1 | Passed | `frontend/tests/journeys.spec.ts`, first test. Two new accounts register in separate browsers, join, add skills and time, ask, accept, plan, and both confirm. The learner's own new level and the completed link then appear. |
| 4.2 | Passed | A swap with one half cancelled and the other kept. A cancellation that becomes out of date while the person decides, followed by a replacement at the same time. A skill with no teacher, and then with a related one. |
| 4.3 | Passed | `frontend/tests/offline.sh` removes the network from the server and the browser, checks that it is really gone, and then runs every journey. Each browser also records any attempt to reach another address, and there were none. |
| 4.4 | Passed | [openapi.json](../../api/openapi.json) is committed. `test_the_committed_description_is_current` compares it exactly, in CI. Another test compares every refusal code in the source with the contract. |
| 4.5 | **Not run** | Needs the owner. [How to do it](#the-owners-walkthrough). |
| 4.6 | **Not run** | Follows 4.5 |

A session can be confirmed only after it ends. The test server is the real application with a movable clock, and is not in the Docker image.

## The owner's walkthrough

From `backend/`, start it, then open <http://localhost:8000>:

```bash
docker compose up --build --wait
```

1. Register in one browser window, and register a second person in a private window.
2. Create a space with the first, and join it with the second.
3. Try to agree a session without reading any instructions. The sample space shows a fuller example.
4. A real session must end before it can be confirmed. For a quick try, agree one that starts in a few minutes and lasts 15.
5. Write down each moment of doubt, however small. Appearance does not matter yet.

## Security review

By the developer, with the attack tests in `backend/tests/test_security.py` and `test_lifecycle.py`. **It is an internal check, and not an independent audit.**

| Finding | Result |
| --- | --- |
| Signing in with an old password at the moment it is changed gave a working session | Fixed |
| Joining or creating a space during an account deletion could leave a deleted person as a member | Fixed. Six kinds of simultaneous action are tested, six times each. |
| Strangers could block an account's sign-in | Fixed for browsers the person has used (D62). A new browser can still be blocked for up to 15 minutes. |
| PostgreSQL's log could contain an email address | Fixed in the supplied database. CI causes the error and then searches every log. |
| A request could be of any size | Fixed: 100,000 bytes |
| Protective headers were missing | Fixed |
| The API description gave the wrong form for errors | Fixed before the contract was frozen |
| A teacher was not shown that a learner had cancelled | Fixed. Found by a deliberate fault. |
| A helper's free time can be worked out | **Limit.** Seven questions show a whole week. See [how it was measured and why it stays](../../SECURITY.md#working-out-someones-free-time). |

Also tried, without finding a fault: about 2,000 spoiled requests to every endpoint that takes input, which never gave an error 500 or repeated what was sent. A member acting on other people's requests and sessions with their true identifiers. Every address in a space read by three people, looking for private text and account identifiers. Harmful text in names, spaces and agendas in a real browser.

## Recorded limits reviewed

| Limit | Result |
| --- | --- |
| Sessions confirmed for ever | They become `unconfirmed` after 14 days (D61, proposed). This also settles sessions whose teacher left. |
| Membership removal and old records | Private notes and messages are deleted. Shared history keeps the name (D65) until the account is deleted (D63, proposed). |
| Is completing a session enough for a higher level? | **No, and it never was.** A test shows that completing alone changes nothing. Only the learner's own statement does, it is always labelled as such, and a new offer starts closed. |
| Life of sign-ins | Changing a password or email ends all others. Deleting an account removes them. |
| Notifications | One read-only count. No new table, message or background work (D64). |

## Installation and recovery

| Check | Result |
| --- | --- |
| Fresh clone with Docker, no credentials | Passed |
| Upgrade from Phase 3 with data, back, and up again | Passed, and the data was unchanged |
| Backup, damage, restore | All 22 tables were exactly as before |
| `check` command | Passes locally, and refuses production with PostgreSQL's usual logging or outdated tables |

## Limits

- 4.5 and 4.6 are not run.
- The plain interface was tested only in Chromium, at one size, without an accessibility check. Those belong to Phase 5.
- A new email address is not confirmed, because there is no email service.
- Not tested: Windows, macOS, a real deployment, real people, and an independent security review.

## Repeat it

From `backend/`, after its [set-up](../../../backend/README.md):

```bash
uv run pytest
```

The commands for the browser are in the [interface instructions](../../../frontend/README.md).
