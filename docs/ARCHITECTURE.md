# Architecture

**Status:** every backend module is built, in [`backend/`](../backend/README.md). The interface is in `frontend/`. **Update when:** a module, dependency or runtime component changes.

The [roadmap](PEERLOOM_ROADMAP.md#4-architecture) holds the system diagram, architecture rules and folder layout. This document adds module ownership, request handling and configuration.

## Module ownership

`events` is a small shared module added to the five in the roadmap, so that every module records history in the same way.

Only the owning module writes to a table. Other modules use its service functions.

| Module | Owns | May call | Phase |
| --- | --- | --- | --- |
| `accounts` | `users`, `user_sessions`, `known_devices`, `spaces`, `memberships`, `invites` | `events` | 1 |
| `profiles` | `skills`, `skill_links`, `member_skills`, `goals`, `availability` | `accounts`, `events` | 1 |
| `discovery` | `recommendations` | `accounts`, `profiles`, `sessions` (read), `engine` | 2 |
| `sessions` | `requests`, `swaps`, `sessions`, `seats`, `bookings`, `reflections`. Also the shared `idempotency_keys`, through `app/idempotency.py`. | `accounts`, `profiles`, `events` | 3 |
| `about` | `learner_profiles`, `institutions`: languages, studies, ways of learning, portrait | `accounts`, `profiles` | Complete scope |
| `network` | `discovery_profiles`, `discovery_skills`, `contacts`, `blocks`, `reports` | `accounts`, `profiles`, `about`, `sessions`, `events`, `engine` | Complete scope |
| `resources` | `resources`, `path_steps`, `resource_marks`, `session_resources` | `profiles`, `sessions` | Complete scope |
| `videos` | `videos`, `video_searches`, `video_marks`, `session_videos`. The only module that uses the internet, and only when a key is set (D87). | `profiles`, `sessions` | Final refinements |
| `activity` | `notifications`, `xp_events`, `learning_log` | Called by `events` in the same transaction | Complete scope |
| `guests` | `sandboxes`. Makes, resets and deletes private copies. | Every module, as a person would | Complete scope |
| `organiser` | Nothing. Reads summaries from the other modules. | `accounts`, `profiles`, `discovery`, `sessions` | 2 and 3 |
| `events` | `events` | Nothing | 1 |
| `engine` | Nothing. Plain data in, plain data out. | Nothing | 2 |

`sessions` never imports `discovery`. Replacements are a separate request to `discovery`, made after the cancellation has been committed. A ranking failure can therefore never undo or block a cancellation.

## What happens in a request

1. Read the session cookie and load the user.
2. For a space route, load the membership. If there is none, answer "not found".
3. Check the role against the [permission table](PRODUCT_SPECIFICATION.md#permissions).
4. Validate the input.
5. Call the service functions. They share the request's one transaction.
6. Write the change and its event.
7. Commit, before anything is sent. A failed commit is never reported as a success.
8. Return the result, or an error in the [standard format](API_CONTRACT.md#errors).

Routes contain no business rules. Service functions contain no HTTP details.

## Transactions

- One user action is one transaction.
- Work that can fail for outside reasons happens after the commit.
- In `sessions`, a deadlock or serialisation failure is retried twice, and then reported as `try_again`. Elsewhere it is reported at once.
- Changes to a person's own profile lock their membership first. Two edits happen in turn, and none can be saved after they have left.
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
| Interface | React, Vite, TypeScript | 4 |
| Styling | Plain CSS with [tokens](../frontend/src/styles/tokens.css), and Radix parts | 5 |

## Changes from this design

Each links to the [decision log](DECISION_LOG.md) where it needed a decision.

- The weekly limit moved to the membership (D30).
- A `rate_limits` table was added (D33).
- Leaving a space calls four modules in one transaction, because `accounts` may not call the others. The route joins them.
- Every module may name the `Membership` and `Skill` models, for their types. A test stops any other borrowing.
- `organiser` may call `discovery` (D46).

- `app/web.py` holds what every request passes through: a size limit, the origin check and protective headers.

## The interface

- `frontend/` is one React application without a router or state library. `src/lib/api.ts` is the only file that talks to the API. Each page is its own file, loaded when it is opened.
- The Docker image builds it, and the API sends it from the same address. No other server, cookie rule or cross-origin setting is needed.
- It may load nothing from another site. The browser enforces this, and so do the tests.

## How an account is deleted

1. The current password is checked.
2. Every space is left in turn, always in the same order. This cancels sessions and closes requests exactly as leaving by hand does. A space with nobody else is closed.
3. The account is locked last. If it joined a space meanwhile, everything is undone and the answer is `try_again`.
4. The name, email, password and sign-ins are erased, and everything commits together.

## How a booking is made

1. The key in `Idempotency-Key` is saved first. A repeat waits here, and then gets the first answer.
2. Everyone involved is locked as a member, so nobody can leave halfway.
3. The request or swap is locked, and its state is checked.
4. The weekly limit is checked, and the session and seat are added.
5. Everyone's account is locked, their time is checked across every space, and the bookings are added.
6. The events and the answer are saved, and everything commits together.

Any failure undoes all of it, including the key.

## How a suggestion is made

1. `discovery` asks `accounts`, `profiles` and `sessions` for one space, in a few plain queries. It counts the sessions that each person will teach in the next seven days (D48). Other people's goals are never read.
2. Weekly times are converted to UTC for the current week.
3. `engine` finds, ranks and explains, without touching the database.
4. `discovery` adds names, and turns shared times into the reader's own time zone.
5. The latest suggestions are stored if anything changed. Anyone who is leaving at that moment is skipped.

Nothing is cached, so a change to a profile or membership shows in the next answer.
