# Architecture

**Status:** design only, nothing built yet. **Update when:** a module, dependency or runtime component changes.

The [roadmap](PEERLOOM_ROADMAP.md#4-architecture) holds the system diagram, architecture rules and folder layout. This document adds module ownership, request handling and configuration.

## Module ownership

`events` is a small shared module added to the five in the roadmap, so that every module records history in the same way.

Only the owning module writes to a table. Other modules use its service functions.

| Module | Owns | May call | Phase |
| --- | --- | --- | --- |
| `accounts` | `users`, `user_sessions`, `spaces`, `memberships`, `invites` | `events` | 1 |
| `profiles` | `skills`, `skill_links`, `member_skills`, `goals`, `availability` | `accounts`, `events` | 1 |
| `discovery` | `recommendations` | `accounts`, `profiles`, `sessions` (read), `engine` | 2 |
| `sessions` | `requests`, `swaps`, `sessions`, `seats`, `bookings`, `reflections` | `accounts`, `profiles`, `events` | 3 |
| `organiser` | Nothing. Reads summaries from the other modules. | `accounts`, `profiles`, `sessions` | 2 and 3 |
| `events` | `events` | Nothing | 1 |
| `engine` | Nothing. Plain data in, plain data out. | Nothing | 2 |

`sessions` never imports `discovery`. When a cancellation needs replacements, the route calls `discovery` after the cancellation has been committed. A ranking failure can therefore never undo or block a cancellation.

## What happens in a request

1. Read the session cookie and load the user.
2. For a space route, load the membership. If there is none, answer "not found".
3. Check the role against the [permission table](PRODUCT_SPECIFICATION.md#permissions).
4. Validate the input.
5. Call one service function, which opens one transaction.
6. Write the change and its event, then commit.
7. Return the result, or an error in the [standard format](API_CONTRACT.md#errors).

Routes contain no business rules. Service functions contain no HTTP details.

## Transactions

- One user action is one transaction.
- Work that can fail for outside reasons happens after the commit.
- A deadlock or serialisation failure is retried a small, fixed number of times, then reported as a conflict.
- Locking order is defined in the [database design](DATABASE_DESIGN.md#locking-order).

## Configuration

Settings come from environment variables, with safe local defaults and a committed example file that contains no secrets. The service checks its settings at start-up and stops with a clear message if they are unsafe, such as demo mode in production.

## Tools

These are working choices. Exact versions are chosen and pinned when a phase starts.

| Purpose | Choice | Phase |
| --- | --- | --- |
| API | FastAPI, Pydantic | 1 |
| Database access and migrations | SQLAlchemy, Alembic | 1 |
| Database | PostgreSQL | 1 |
| Password hashing | Argon2id library | 1 |
| Lint, format, types | Ruff, mypy | 1 |
| Tests | See [testing strategy](TESTING_STRATEGY.md) | 1 onwards |
| Interface | React, Vite, Tailwind CSS | 4 |

## Changes from this design

None yet. Record each one here with a link to its decision.
