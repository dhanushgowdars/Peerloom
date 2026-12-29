# Testing strategy

**Status:** every suite below exists and runs in CI. **Update when:** a suite, command or CI job is added.

The [roadmap](PEERLOOM_ROADMAP.md#9-testing-strategy) holds the test layers and rules. This document maps criteria to suites and explains how difficult tests are written and reported.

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

## Continuous integration

The [workflow](../.github/workflows/ci.yml) runs on each pull request and on `main`:

- lint, format, types, a package audit and the documentation check
- every suite against PostgreSQL 16, on Python 3.12 and 3.13, with the coverage minimum
- the generated spaces and the speed check, separately, because measuring coverage slows them down
- the benchmark, which must produce exactly the committed results
- the browser journeys, with no network
- the Docker demo from a fresh clone, including a restart, the deployment check, a search of the logs, and a backup and restore

## Reporting results

Results go in the [evidence folder](evidence/README.md). Report passed, failed and not run separately. A test that was not run is never described as passing. Flaky tests are treated as failures until the cause is known.
