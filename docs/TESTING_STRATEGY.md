# Testing strategy

**Status:** every suite below exists and runs in CI. **Update when:** a suite, command or CI job is added.

The [roadmap](PEERLOOM_ROADMAP.md#9-testing-strategy) holds the test layers and rules. This document explains the method, gives the latest results, maps criteria to suites, and shows how difficult tests are written and reported.

**Contents:** [The method](#the-method) · [Continuous integration](#continuous-integration) · [Results](#verified-results) · [Suites](#suites) · [Commands](#commands) · [Difficult tests](#difficult-tests) · [Reporting](#reporting-results)

## The method

Every promise is tested at the level where it could break. A rule of the ranking is tested without a database. A promise about two people acting at once is tested with a real one.

| Layer | What it proves | How |
| --- | --- | --- |
| Engine | The written rules are what the code does | Cases worked out by hand, then 1,200 generated spaces with awkward contents |
| Database rules | Wrong rows are refused, even when the application is bypassed | Rows that break each rule are written directly to PostgreSQL |
| Migrations | The tables can be made, taken back to nothing and made again | Forwards, back and forwards, compared with the models. Two upgrades with rows in the tables. |
| API | Each route does its work, and refuses the wrong person | Requests to the real application, on a real PostgreSQL |
| Simultaneous actions | No double booking, and nothing half done | Many transactions released at the same moment |
| Browser | A person can finish the whole journey | Chromium against the real server, with no network |
| Accessibility | No serious fault that a tool can find | axe on every page, and some journeys with only the keyboard |
| Delivery | A new clone starts, survives a restart and can be restored | Docker, with no credentials |

Four habits make the results worth more:

- **An independent checker.** [`checker.py`](../backend/tests/engine/checker.py) works out who is eligible, the order and every reason again from the written rules. It is written in a different way and does not call the engine. A fault would have to be made twice to stay hidden.
- **A second opinion on the graph.** Shortest paths and swaps are compared with [NetworkX](https://networkx.org/), a well-known graph library. It is used only in tests.
- **Faults made on purpose.** In Phases 1 to 4, safeguards were broken one at a time to see whether the tests notice. The [evidence](evidence/phase-4/README.md) also names those that were first missed.
- **Thresholds before results.** The rules, seeds and limits of both benchmarks were committed before the first official run.

What this cannot show: whether real people learn more, get on or turn up. Every person in the tests is invented.

## Continuous integration

The [workflow](../.github/workflows/ci.yml) runs on each pull request and on `main`. Its seven jobs start together, and each must pass.

```mermaid
flowchart LR
  P["Pull request<br/>or main"] --> A["checks"]
  P --> B["tests<br/>Python 3.12"]
  P --> C["tests<br/>Python 3.13"]
  P --> D["generated-spaces"]
  P --> E["benchmark"]
  P --> F["browser"]
  P --> G["fresh-clone"]
```

| Job | What it does |
| --- | --- |
| `checks` | Lint, format, types, a package audit and the documentation check |
| `tests`, twice | Every suite against PostgreSQL 16, on Python 3.12 and 3.13, except the generated spaces for helpers. The speed check runs apart, because measuring coverage slows it down. Accounts, profiles and sessions need at least 85% coverage. |
| `generated-spaces` | All tests of the engine, with 1,200 generated spaces. Apart, because they are long and need no database. |
| `benchmark` | Runs three benchmarks again. They must produce exactly the committed results. |
| `browser` | Audits the JavaScript packages, builds the interface, and runs the browser tests with no network |
| `fresh-clone` | The Docker demo from a fresh clone, including a restart, the deployment check, a search of the logs, and a backup and restore |

## Verified results

These counts are from `main` at the deployed commit `4038b43`, run [52790227084](https://github.com/dhanushgowdars/Peerloom/actions/runs/52790227084), on 30 December 2026. All seven jobs passed. The correction of the live check then added 11 tests to the first job, in `tests/test_check_live.py`.

| Job | Result |
| --- | --- |
| `tests` | 1,708 passed, then 10 speed tests passed. The same on Python 3.12 and 3.13. |
| `generated-spaces` | 128 passed |
| `browser` | 108 passed, in Chromium |

**There are 1,778 different backend tests, and not 1,708 + 10 + 128 = 1,846.** The third job runs the whole `tests/engine` folder. That is 60 tests that the first job leaves out, and 68 that it has already run.

| Part | Tests |
| --- | --- |
| In `tests`, with coverage | 1,708 |
| In `tests`, speed | 10 |
| Only in `generated-spaces`: `test_generated.py` | 60 |
| **Different tests** | **1,778** |
| Run in both jobs: the other two files in `tests/engine` | 68 |

The 60 run on Python 3.13 only. The 108 browser tests are 88 at 1280 pixels, and the ten whole journeys again at 768 and at 360.

### What the evidence shows

| Question | Result | Evidence |
| --- | --- | --- |
| Can one seat be taken twice? | 100 runs of 50 simultaneous attempts: always 1 success and 49 clear refusals | [Phase 3](evidence/phase-3/README.md#acceptance-criteria) |
| Can one person be booked twice? | 100 runs of six attempts, in two spaces: always one booking. The same with only the database's own rule left. | [Phase 3](evidence/phase-3/README.md#acceptance-criteria) |
| Can half a swap be booked? | A failure after each write and at the commit left nothing behind | [Phase 3](evidence/phase-3/README.md#acceptance-criteria) |
| Can someone reach a guest's private copy? | 18,978 reads with 629 identifiers. None gave anything away. | [Complete scope](evidence/complete/README.md#isolation-of-guests) |
| Does a page fail the accessibility tool? | 40 pages at five sizes, with no serious or critical fault | [Complete scope](evidence/complete/README.md#results) |
| Is it fast enough? | In the latest run, 95 of 100 suggestions among 500 members came within 172 ms, and 210 ms with every kind of partner. The full run before it gave 155 and 231 ms. Discovery among 50,000 people under 225 ms. The limit is 300 ms. | [Speed](evidence/complete/README.md#speed) |

The speeds were measured on one cloud computer with nothing else running. A busier one has passed the limit: one run took 342 ms.

### Benchmarks

Both use invented groups. A result shows that the rules do what they say, and nothing about real people.

**Helpers, version 1**, against showing whoever has the most matching skills (baseline B), in balanced groups. The target was 20% less load on the busiest tenth of helpers, with a level fit at most 5% worse.

| People | Load on the busiest tenth | Level fit | First suggestions with shared time |
| --- | --- | --- | --- |
| 60 | 27.0% less | 1.5% better | 68.5%, against 44.5% |
| 120 | 32.0% less | 1.4% better | 73.7%, against 45.0% |

Where it is **no better** ([Phase 2](evidence/phase-2/README.md#where-peerloom-is-no-better)):

- Simply choosing the least busy person spreads the load better in every kind of group.
- With 30 people the load fell by 17.5%, and in mismatched groups by 8% to 12%. Both are under the 20% target, which applied to balanced groups of 60 and 120.
- Without counting sessions it hardly spreads load: 1.9% less with 60 people, and 0.7% more with 120. The product counts them since [Phase 3](evidence/phase-3/README.md#workload-in-the-real-application).
- It rarely helps more people find someone.

**Learning together, version t1**, against a random allowed partner:

| People | No common language | Shared time | Same level |
| --- | --- | --- | --- |
| 60 | 5.6%, against 30.7% | 57.4%, against 44.8% | 80.7%, against 55.2% |
| 120 | 2.1%, against 31.0% | 62.1%, against 44.6% | 88.2%, against 53.9% |

Where it is **no better** ([Learning together](evidence/together/README.md#where-it-is-no-better)):

- Choosing anyone at the same level matches levels better: 91.1% with 60 people, and 96.5% with 120.
- It does not help more people find a partner, and does not spread the load.
- With 30 people it gains less.

### Not tested

Every screen on the hosted server, Windows, macOS, Firefox, Safari, a real phone, a screen reader, use by real people, and an independent security review.

## Suites

| Suite | Covers criteria | From phase |
| --- | --- | --- |
| `unit` | 1.4, 2.4, 3.1 | 1 |
| `database` | 1.2, 1.6 | 1 |
| `api` | 1.4, 1.5, 1.8, 3.5, 3.10, 3.11 | 1 |
| `isolation` | 1.3 | 1 |
| `property` | 2.1, 2.2, 2.3, 2.6 | 2 |
| `benchmark` | 2.7 to 2.10 | 2 |
| `concurrency` | 3.2, 3.3, 3.4 | 3 |
| `time` | 3.9 | 3 |
| `recovery` | 3.6, 3.7, 3.8 | 3 |
| `browser` | 4.1 to 4.3, 5.2, 5.3 | 4 |
| `quality` | 5.4 to 5.8 | 5 |

Criteria not listed are checked by inspection, by CI itself or by the owner.

## Commands

Added as each suite is created. Every command must work from a fresh clone.

Run from `backend/`, after the set-up in its [README](../backend/README.md).

| Suite | Files in `tests/` | Command |
| --- | --- | --- |
| Everything | | `uv run pytest` |
| `database` | `test_migrations.py`, `test_database_rules.py` | `uv run pytest tests/test_migrations.py tests/test_database_rules.py` |
| `api` | `test_accounts.py`, `test_spaces.py`, `test_profiles.py`, `test_sample.py`, `test_errors.py`, `test_running_service.py` | `uv run pytest` and the file |
| `isolation` and roles | `test_permissions.py` | `uv run pytest tests/test_permissions.py` |
| Engine, with worked examples and 1,200 generated spaces | `engine/` | `uv run pytest tests/engine` |
| Suggestions, privacy and membership changes | `test_discovery.py` | `uv run pytest tests/test_discovery.py` |
| Requests, swaps, states and repeats | `test_requests.py` | `uv run pytest tests/test_requests.py` |
| `recovery`, sessions and privacy | `test_sessions.py`, `test_replacements.py` | `uv run pytest tests/test_sessions.py tests/test_replacements.py` |
| `concurrency` and forced failures | `test_booking_safety.py` | `uv run pytest tests/test_booking_safety.py` |
| `time` | `test_time.py` | `uv run pytest tests/test_time.py` |
| Session counts in the real ranking | `test_workload.py` | `uv run pytest tests/test_workload.py` |
| The whole journey | `test_journey.py` | `uv run pytest tests/test_journey.py` |
| Speed with 500 members | `test_speed.py` | `uv run pytest tests/test_speed.py` |
| Account changes, deletion and blocked sign-in | `test_lifecycle.py` | `uv run pytest tests/test_lifecycle.py` |
| Sessions nobody settles, levels, and what is waiting | `test_settling.py` | `uv run pytest tests/test_settling.py` |
| Attacks, privacy, the API description and refusal codes | `test_security.py` | `uv run pytest tests/test_security.py` |
| Deployment check, and an upgrade with data | `test_readiness.py` | `uv run pytest tests/test_readiness.py` |
| Languages, studies and ways of learning | `test_about.py` | `uv run pytest tests/test_about.py` |
| Learning together, through the API | `test_together.py` | `uv run pytest tests/test_together.py` |
| Discovery, contacts, pairs, blocks and reports, also at the same moment | `test_network.py`, `test_network_races.py` | `uv run pytest tests/test_network.py tests/test_network_races.py` |
| Speed with 50,000 people | `test_network_speed.py` | `uv run pytest tests/test_network_speed.py` |
| Lessons, points, streaks, boards, notifications | `test_resources.py`, `test_activity.py` | `uv run pytest tests/test_resources.py tests/test_activity.py` |
| Guests: isolation, reset, ending, speed, and every situation for a year | `test_guests.py`, `test_guest_scenarios.py` | `uv run pytest tests/test_guests.py tests/test_guest_scenarios.py` |
| Database rules for pairs and guests, and who is behind a public name | `test_separation.py`, `test_separate_names.py` | `uv run pytest tests/test_separation.py tests/test_separate_names.py` |
| Searching YouTube, with invented answers | `test_videos.py` | `uv run pytest tests/test_videos.py` |
| Nothing of the Phase 4 API was removed | `test_contract.py` | `uv run pytest tests/test_contract.py` |
| Every page at five sizes, with pictures to look at | `frontend/tests/gallery.mjs` | See the [interface instructions](../frontend/README.md#look-at-it) |
| `browser` | `frontend/tests/` | See the [interface instructions](../frontend/README.md) |
| Simultaneous requests | `test_concurrency.py` | `uv run pytest tests/test_concurrency.py` |

Tests use quick password hashing, except for one that checks the real strength.

## Difficult tests

**Isolation.** The suite reads every route from the OpenAPI description. A space route without a matching case fails the build, so a new endpoint cannot be forgotten.

**Concurrency.** Each attempt uses its own database connection and transaction. A barrier releases them together. The test then checks the stored rows, not only the responses. Mocked databases are not accepted as evidence.

**Swap failure.** A fault is forced after each write inside the transaction, and at the commit: first an error, then a lost connection. The test then compares every stored row with those before.

**Workload.** The benchmark's invented week is played through the API, and must give the choices already published. This proves that the product is connected, not that spreading requests helps anyone.

**Guests.** Two guests and a real person try every route with every identifier of the others. `PEERLOOM_ALL_IDS=1` tries all of them, and without it a sample.

**No network.** The browser tests run where only this computer can be reached. A script first proves that the network is gone. The server and the browser are both inside.

**A movable clock in the browser.** `tests/browser_server.py` runs the real application, and lets a test move its clock past the end of a session.

**Property tests.** Failing examples are saved as permanent regression tests. The checker shares no code with the engine.

**Time.** Tests set the clock explicitly and never depend on today's date.

## Reporting results

Results go in the [evidence folder](evidence/README.md). Report passed, failed and not run separately. A test that was not run is never described as passing. Flaky tests are treated as failures until the cause is known.

## Found by CI in the release documents

The pull request that only changed documents failed in the browser job, with two tests that had passed before. Both had to do with timing, and one of them hid a real fault:

- **A very long word pushed pages sideways.** A goal of 264 letters without a space made Find people wider than a phone. The test usually looked before the reasons had been loaded, so it passed. It now waits for them, and also opens Home, Progress, Resources, a person's page and the page to ask someone. With the old styles it fails, and the same fault was found in all of those places and corrected. Ten pages at two sizes look the same as before with ordinary names.
- **Contrast was measured while a panel faded in.** Its text is paler for a moment. The check now waits until the panel is there.
- **A key was pressed before the focus had moved.** This showed only when the tests were repeated here. The test now also requires the focus on "Week" before it presses Enter.

No expectation was removed. All 108 browser runs passed afterwards.
