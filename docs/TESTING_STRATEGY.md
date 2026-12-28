# Testing strategy

**Status:** design only. No automated tests or CI exist yet. **Update when:** a suite, command or CI job is added.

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

| Suite | Command |
| --- | --- |
| None yet | |

## Difficult tests

**Isolation.** The suite reads every route from the OpenAPI description. A space route without a matching case fails the build, so a new endpoint cannot be forgotten.

**Concurrency.** Each attempt uses its own database connection and transaction. A barrier releases them together. The test then checks the stored rows, not only the responses. Mocked databases are not accepted as evidence.

**Swap failure.** A fault is forced after each write inside the transaction. The test then counts sessions, seats, bookings and events.

**Property tests.** Failing examples are saved as permanent regression tests. The checker shares no code with the engine.

**Time.** Tests set the clock explicitly and never depend on today's date.

## Continuous integration

Phase 1 adds the first workflow. It runs lint, types and every suite that exists, against real PostgreSQL, on each pull request. Until then, a pull request must say plainly that no CI has run.

## Reporting results

Results go in the [evidence folder](evidence/README.md). Report passed, failed and not run separately. A test that was not run is never described as passing. Flaky tests are treated as failures until the cause is known.
