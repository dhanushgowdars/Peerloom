# Peerloom backend

The API for accounts, spaces, invites, profiles, suggestions with reasons, requests, swaps and sessions. The Docker demo also serves the [plain interface](../frontend/README.md).

## Try it with Docker

From this folder:

```bash
docker compose up --build --wait
```

Open <http://localhost:8000> to use it. You can register, or enter the sample space.

To try the API itself, open <http://localhost:8000/docs>. This page loads its code from the internet. To enter the sample space, run `POST /api/v1/auth/demo` and copy the `csrf_token` from the answer. Changes need it in the `x-csrf-token` field. Asking, booking and cancelling also need an `Idempotency-Key`: any new random text of 8 to 100 characters.

If a port is already in use, set `PEERLOOM_API_PORT` or `PEERLOOM_DB_PORT` first.

To stop:

```bash
docker compose down
```

This keeps your data. Add `--volumes` to erase it.

## Develop

You need [uv](https://docs.astral.sh/uv/), and PostgreSQL 15 or later. This starts only the database:

```bash
docker compose up --wait db
```

Copy the example settings, which turn on demo mode. On Windows, use `copy` instead of `cp`.

```bash
cp .env.example .env
```

Install the packages:

```bash
uv sync
```

Create the tables and the shared skill list. This is safe to repeat.

```bash
uv run python -m app.cli setup
```

Load the sample space, or reset it:

```bash
uv run python -m app.cli sample
```

Start the API:

```bash
uv run uvicorn app.main:create_app --factory --reload
```

## Check

Tests erase and rebuild their own database, `peerloom_test`. They never touch `peerloom`.

```bash
uv run pytest
```

```bash
uv run ruff check . && uv run ruff format --check . && uv run mypy
```

## Repeat the benchmark

This takes about a minute and needs no database. The results are [explained here](../docs/evidence/phase-2/README.md).

```bash
uv run python -m benchmark.run ../docs/evidence/phase-2/benchmark-v1
```

## Reset a forgotten password

There is no email yet, so this is done from the command line. It also signs the person out everywhere.

```bash
uv run python -m app.cli reset-password someone@example.com
```

## Check before a deployment

Hosting is [not approved yet](../docs/SECURITY.md#before-any-public-deployment). This reports what would be unsafe in the settings and the database, and changes nothing:

```bash
uv run python -m app.cli check
```

`python -m app.cli host` does everything that a free host needs in one command: it prepares the database, removes what is too old, prints this check and starts the server. The [guide](../docs/DEPLOYMENT.md) explains the settings.

## Back up and restore

A backup of the Docker database, in one file:

```bash
docker compose exec -T db pg_dump -U peerloom --format=custom peerloom > peerloom.backup
```

To restore it, stop the API, and replace the database. **This erases what is there now.**

```bash
docker compose stop api
```

```bash
docker compose exec -T db dropdb -U peerloom --force peerloom
```

```bash
docker compose exec -T db createdb -U peerloom peerloom
```

```bash
docker compose exec -T db pg_restore -U peerloom --dbname=peerloom --exit-on-error < peerloom.backup
```

```bash
docker compose up --wait
```

In Windows PowerShell, `>` and `<` can damage the file, so use the Command Prompt. The script `restore_test.sh` proves these steps in CI. It damages the demo's data on purpose before restoring it.

## Upgrade

Back up first. Then run `setup`, which applies new database changes, and then `check`. To go back, restore the backup and start the earlier version.

## Record a change to the API

A test fails when the API differs from its [committed description](../docs/api/openapi.json). After a deliberate change:

```bash
uv run python -m app.cli describe > ../docs/api/openapi.json
```

## Where things are

| Folder | Contents |
| --- | --- |
| `app/accounts/` | Accounts, sign-in, spaces, members and invites |
| `app/profiles/` | Skills, goals and free time |
| `app/discovery/` | Suggestions, the graph around a person, paths and "what if" |
| `app/sessions/` | Requests, swaps, booking, cancellation and reflections |
| `app/organiser/` | Counts for organisers |
| `app/events/` | History of changes |
| `engine/` | Finds, ranks and explains. Plain Python, with no database. |
| `benchmark/` | Compares the ranking with simpler ones |
| `app/permissions.py` | Who may do what |
| `app/web.py` | Size limit, origin check and protective headers |
| `app/readiness.py` | The check before a deployment |
| `app/idempotency.py` | Makes a repeated request safe |
| `migrations/` | Database changes |
| `seeds/` | Shared skill list and sample space |

Design documents are in [`docs/`](../docs/HANDOFF.md).
