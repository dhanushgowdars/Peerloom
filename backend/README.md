# Peerloom backend

The API for accounts, spaces, invites, profiles, suggestions with reasons, requests, swaps and sessions. There is no Peerloom interface yet, so try it through the interactive documentation.

## Try it with Docker

From this folder:

```bash
docker compose up --build --wait
```

Open <http://localhost:8000/docs>. To enter the sample space, run `POST /api/v1/auth/demo` and copy the `csrf_token` from the answer. Changes need it in the `x-csrf-token` field. Asking, booking and cancelling also need an `Idempotency-Key`: any new random text of 8 to 100 characters.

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
| `app/idempotency.py` | Makes a repeated request safe |
| `migrations/` | Database changes |
| `seeds/` | Shared skill list and sample space |

Design documents are in [`docs/`](../docs/HANDOFF.md).
