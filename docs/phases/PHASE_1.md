# Phase 1: Foundation

| | |
| --- | --- |
| Status | Complete. Merged by the owner on 28 December 2026. |
| Authorised | 28 December 2026. "Phase 0 is accepted. Proceed with Phase 1 according to the authoritative committed roadmap." |
| Branch and pull request | `phase-1-foundation`, [pull request 2](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/pull/2) |
| Starting commit | `471d6afcebfc9696589cd65c2f2a3ef31ea73791` |
| Final commit | Code: `0cbee16b1a276ae0e8cc3dc6dcb3bd3a398f2777`. Merged as `9c338dd12198511d7286d1245ca1bb9eaab3b94a`. |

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
| pytest, coverage, HTTPX2, Ruff, mypy, pip-audit | Development only | Permissive |

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | Settings, database, errors, migrations for accounts and events | 1.2, 1.8 | Yes |
| 2 | Registration, sessions, spaces, invites, roles | 1.3, 1.4 | Yes |
| 3 | Skills, goals, free time | 1.5, 1.6 | Yes |
| 4 | Sample space and demo sign-in | 1.7, 1.8 | Yes |
| 5 | Local set-up and CI | 1.1, 1.9 | Yes |
| 6 | Verification, evidence and documents | All | Yes |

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
| 1.1 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.2 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.3 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.4 | Passed for every action that exists | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.5 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.6 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.7 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.8 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |
| 1.9 | Passed | [Evidence](../evidence/phase-1/README.md#acceptance-criteria) |

## 7. Close-out

- **What changed from the plan, and why:** Docker did run here, but the full container check was left to CI, where it starts from nothing. HTTPX2 replaced HTTPX, because the web framework's test tools now need it.
- **Decisions recorded:** D27 to D36
- **Documents updated:** roadmap header, tables and tags, product specification, architecture, database, API, security, testing, decision log, handoff and README. Acceptance criteria are unchanged.
- **CI status:** passing. See the [evidence](../evidence/phase-1/README.md).
- **Known problems:**
  - Someone could block another person's sign-in for up to 15 minutes by guessing wrongly 100 times.
  - PostgreSQL's own server log can quote a refused row. That matters only once there is a hosted database, and must be configured then.
  - There is no way to change an email or password, or to delete an account, from the API. None was in scope. Deletion is needed before public hosting.
- **Not verified:** Windows, macOS, and an independent security review
- **Owner approval needed for:** the data model and permissions, then authorising Phase 2
