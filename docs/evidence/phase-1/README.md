# Phase 1 evidence

**Code tested:** `0cbee16b1a276ae0e8cc3dc6dcb3bd3a398f2777`, on 28 December 2026.
**CI:** [run 52320617462](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/runs/52320617462). Later commits change documents and the versions of two GitHub actions, and have their own runs in pull request 2.

All people and accounts in these tests are invented.

## Results

| Check | Result |
| --- | --- |
| Tests in CI, PostgreSQL 16, Python 3.12 and 3.13 | 356 passed, none failed or skipped |
| Branch coverage of the account and profile modules | 99%. The minimum is 85%. |
| Branch coverage of all backend code | 99% |
| Lint, format and types | Passed |
| Known faults in packages, using pip-audit | None found |
| Docker demo from a fresh clone, then again after a restart | Passed |

## Acceptance criteria

| ID | Result | Evidence |
| --- | --- | --- |
| 1.1 | Passed | The `fresh-clone` job starts the demo and enters the sample space, with no credentials. The steps without Docker were also followed by hand in a new clone. |
| 1.2 | Passed | `test_migrations.py` goes forwards, back to an empty database, and forwards again. It also checks that the tables match the code. |
| 1.3 | Passed | `test_permissions.py` calls all 23 space endpoints as a stranger, a former member and a visitor. A missing endpoint fails the build. |
| 1.4 | Passed for every action that exists | See "Permission table" below |
| 1.5 | Passed | `test_running_service.py` stops and restarts the real server. `test_profiles.py` edits and removes each kind of record. |
| 1.6 | Passed | See "Database rules" below |
| 1.7 | Passed | `test_sample.py`. 64 members, with a fingerprint of every stored value and a test for each of the four situations. |
| 1.8 | Passed | `test_sample.py`, and `test_running_service.py` for the real server |
| 1.9 | Passed | The CI run above |

### Permission table

The table has 13 rows. Seven describe actions that exist, and each is tested for both roles and for strangers. One says that nobody may see another person's goals, and is tested. The other five need features from Phases 2 and 3. A test compares the written table with the code and names those five, so they cannot be forgotten.

### Database rules

`test_database_rules.py` goes around the API and tries to store rows that break each rule. PostgreSQL refuses all of them.

"At least one organiser" depends on a lock, because it concerns several rows. `test_concurrency.py` makes two organisers leave, step down, or remove each other at the same moment, 10 times each. Exactly one succeeded every time.

## Do the tests notice mistakes?

Ten safeguards were broken on purpose, one at a time, in temporary copies. The tests caught all ten:

membership status, space check on invites, ownership of profile records, role check, space lock, membership lock, anti-forgery check, origin check, an endpoint with no isolation test, and private data shown to others.

## Faults found during the phase

All were fixed before this result.

| Fault | Found by |
| --- | --- |
| Removing a member or leaving always failed, because two linked fields were saved separately | Tests |
| Database rules had doubled names, so friendly errors could not have recognised them | Tests |
| The command line left a connection open after an error | Tests |
| An edit could be saved while its author was being removed, leaving private data behind | Review, then a test |
| PostgreSQL's error messages could put private text in the application's log | Review, then a test |
| Ended sign-in sessions were never cleared | Review, then a test |

## Repeat it

Follow the [backend README](../../../backend/README.md), then run:

```bash
uv run coverage run -m pytest
```

```bash
uv run coverage report --include="app/accounts/*,app/profiles/*" --fail-under=85
```

For the Docker demo:

```bash
docker compose up --build --wait && ./smoke_test.sh
```

## Not verified

- Windows and macOS. Everything ran on Linux.
- An independent security review
- Speed. Phase 2 sets the first targets.
