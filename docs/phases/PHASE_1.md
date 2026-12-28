# Phase 1: Foundation

| | |
| --- | --- |
| Status | In progress |
| Authorised | 28 December 2026. "Phase 0 is accepted. Proceed with Phase 1 according to the authoritative committed roadmap." |
| Branch and pull request | `phase-1-foundation` |
| Starting commit | `471d6afcebfc9696589cd65c2f2a3ef31ea73791` |
| Final commit | Added at the end |

## 1. Readiness

- [x] Roadmap, decision log, handoff and technical documents read
- [x] Repository state verified: `main` and `m0-baseline` are both `471d6af`, `legacy-v0` is `86cd31d`, `skill-sync/` matches the legacy tag, working tree clean, Git identity correct
- [x] Earlier checks still pass: the documentation check reports no problems

## 2. Scope

**Roadmap section:** [Phase 1](../PEERLOOM_ROADMAP.md#phase-1-foundation), and the Phase 1 endpoints in the [API contract](../API_CONTRACT.md#phase-1)

**Included:** database and migrations, registration and sign-in, spaces, invites, roles, profiles, skills, goals, free time, sample data, tests and CI.

**Not included:** suggestions, the graph, skill gaps, requests, sessions, any interface, email, hosting. Tables for later phases are not created early.

## 3. Dependencies

| Needs | State | If it is missing |
| --- | --- | --- |
| PostgreSQL | Available as programs, not through Docker | Run it directly here, and test Docker in CI |
| Python 3.12 or later, uv | Available | |
| GitHub Actions | First use in this repository | Report CI as not run |

New packages:

| Package | Reason | Licence |
| --- | --- | --- |
| FastAPI, Uvicorn | API and server | MIT, BSD |
| SQLAlchemy, Alembic, Psycopg | Database access, migrations, driver | MIT, MIT, LGPL |
| pydantic-settings | Settings from the environment | MIT |
| argon2-cffi | Password hashing | MIT |
| tzdata | Time zones on systems without them, such as Windows | Apache 2.0 |
| pytest, coverage, HTTPX, Ruff, mypy, pip-audit | Development only | Permissive |

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | Settings, database, errors, migrations for accounts and events | 1.2, 1.8 | |
| 2 | Registration, sessions, spaces, invites, roles | 1.3, 1.4 | |
| 3 | Skills, goals, free time | 1.5, 1.6 | |
| 4 | Sample space and demo sign-in | 1.7, 1.8 | |
| 5 | Local set-up and CI | 1.1, 1.9 | |
| 6 | Verification, evidence and documents | All | |

## 5. Risks and questions

| Risk or question | Response or answer | Owner needed? |
| --- | --- | --- |
| The permission table includes actions from Phases 2 and 3 | Test every action that exists now. A test lists the later ones, so none is forgotten. | No |
| A weekly limit for each skill would multiply one person's load | Store it once for each membership | No, recorded as a decision |
| Leaving a space could strand private data | Leaving deletes that space's skills, goals and free time | No, recorded as a decision |
| A whole class may share one internet address | Limits by address are generous. Limits by account are strict. | No |

## 6. Acceptance

| ID | Result: passed, failed or not run | Evidence |
| --- | --- | --- |
| 1.1 | Not run | |
| 1.2 | Not run | |
| 1.3 | Not run | |
| 1.4 | Not run | |
| 1.5 | Not run | |
| 1.6 | Not run | |
| 1.7 | Not run | |
| 1.8 | Not run | |
| 1.9 | Not run | |

## 7. Close-out

Completed at the end of the phase.
