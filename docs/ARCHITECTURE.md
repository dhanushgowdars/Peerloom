# Architecture

**Status:** every module is built. The server is in [`backend/`](../backend/README.md) and the interface in [`frontend/`](../frontend/README.md). A demonstration for guests is live at <https://peerloom.onrender.com>. **Update when:** a module, dependency or runtime component changes.

Peerloom is one FastAPI service, one PostgreSQL database and one React application. This page shows the parts, what happens in a request, and why it was built this way. The [roadmap](PEERLOOM_ROADMAP.md#4-architecture) holds the approved architecture rules and the first plan.

**On this page:** [Parts](#the-parts) · [One request](#one-request-from-start-to-finish) · [Decisions](#main-technical-decisions) · [Modules](#module-ownership) · [Transactions](#transactions) · [Interface](#the-interface) · [Hosting](#hosting)

**Related:** [Database](DATABASE_DESIGN.md) · [Sessions and scheduling](SESSIONS.md) · [Security](SECURITY.md) · [Recommendation engine](RECOMMENDATION_ENGINE.md) · [API](API_CONTRACT.md)

## The parts

```mermaid
flowchart LR
    UI["React<br/>interface"] -->|"JSON"| GUARD["Guard<br/>origin, size,<br/>headers"]
    GUARD --> ACC["accounts and guests<br/>sign-in, communities,<br/>private copies"]
    GUARD --> PRO["profiles and about<br/>skills, goals, free time,<br/>languages, studies"]
    GUARD --> DIS["discovery and organiser<br/>suggestions, graph, gaps"]
    GUARD --> NET["network<br/>people elsewhere, pairs,<br/>blocks, reports"]
    GUARD --> SES["sessions<br/>requests, swaps, bookings"]
    GUARD --> LEA["resources and videos<br/>lessons, paths, YouTube"]
    GUARD --> ACT["activity<br/>XP, streaks, notices"]
    ACC & PRO & DIS & NET & SES & LEA & ACT --> DB[("PostgreSQL")]
    DIS & NET --> ENG["engine<br/>plain Python rules"]
    LEA -.->|"only with a key"| YT["YouTube<br/>Data API"]
```

- All modules run in one process. They call each other as Python functions, and share the transaction of the request.
- The engine applies written rules, and knows nothing about the web or the database. The same input gives the same suggestions and the same reasons. Nothing is trained or generated.
- There is no background worker, queue or cache server.
- While it serves people, `videos` is the only module that uses the internet. Without a key it sends nothing.

## One request, from start to finish

This is what happens when someone accepts a session request. It is the most demanding kind of write, because two people's time is booked.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as API route
    participant S as sessions
    participant P as PostgreSQL
    B->>A: Accept, with cookie, CSRF token and Idempotency-Key
    Note over A: Check origin and size
    A->>P: Begin, read the sign-in and the membership
    A->>P: Save the key, or wait for the same key
    A->>S: accept
    S->>P: Lock both memberships, then the request
    Note over S: Still pending? May this person answer?
    S->>P: Lock both accounts, check for a block
    S->>P: Request accepted, with event and notice
    S->>P: Count the teacher's week
    S->>P: Add session, seat and event
    S->>P: Check both people's time, add two bookings
    A->>P: Save the answer beside the key
    A->>P: Commit
    A-->>B: 201 with the session
```

- **Any failure undoes everything,** including the key. The browser can then send the same request again.
- **The answer is sent only after the commit.** Nobody is told that something was saved when it was not.
- **A repeat with the same key** waits, and then gets the first answer. It does not book twice.
- **If PostgreSQL stops the request to end a deadlock,** it is run again, twice at most. Then the answer is `try_again`.

The rules behind each step are in [Sessions and scheduling](SESSIONS.md). The code is in [`sessions/routes.py`](../backend/app/sessions/routes.py), [`idempotency.py`](../backend/app/idempotency.py) and [`retry.py`](../backend/app/retry.py).

## Main technical decisions

The numbers are in the [decision log](DECISION_LOG.md). D1 to D20 are in the [roadmap](PEERLOOM_ROADMAP.md#2-decision-log).

| Decision | What it gives | What it costs |
| --- | --- | --- |
| One service with modules inside (D6) | One transaction can cover several features. One thing to run and test. | Parts cannot be scaled or deployed alone. Only a test keeps the borders between modules. |
| PostgreSQL only, and no graph database (D7) | One source of truth. A new skill or booking shows in the next answer. | The graph of a community is built in memory for each question. |
| Written rules with reasons, and no percentage (D17, D38, D42) | Every suggestion can be explained and repeated | The weights were chosen by hand, and do not adapt to what people do |
| The database guarantees booking safety (D9) | Two people at the same moment cannot break a rule, even if the application has a fault | More work on locks and their order |
| A key makes repeats safe (D50, D57) | A lost connection cannot book twice | One more row for each action, kept for 24 hours |
| Expiry is worked out when read (D55, D61) | Correct at every moment, without a background worker | The stored row changes later than the moment itself |
| Sign-ins are stored on the server (D15) | Any sign-in can be ended at once | One database read in every request |
| Attempts are counted in PostgreSQL (D33) | Limits hold across several processes, without another service | A write for each attempt |
| People from elsewhere meet in a private pair (D77, D86, D90) | A pair is a small community, so every existing check applies | Rules for names and privacy in pairs had to be added |
| Each guest gets a private copy (D80, D84) | Guests use the real rules and never meet each other | A whole invented community is stored for each guest, so there is room for 200 guests at once |
| Searches of YouTube are shared and limited (D87, D88) | One small daily quota is enough for everyone | Results can be 7 days old, and a busy day can use up the quota |
| One image, on a free host, for guests only (D93, D95, D96) | No cost and one address | The server sleeps when nobody visits, and real accounts wait |

## Module ownership

Only the owning module writes to a table. Other modules use its service functions. A module may still name the models `Membership` and `Skill`, and the type `Direction`, for their types.

[A test](../backend/tests/test_errors.py) checks this for ten modules. The exceptions are deliberate: `guests` makes and deletes whole copies, [`erasure.py`](../backend/app/erasure.py) deletes a person from every table, `activity` takes someone who left off the leaderboard, and `videos` reads skills and goals to propose searches.

| Module | Owns | Calls | Phase |
| --- | --- | --- | --- |
| `accounts` | `users`, `user_sessions`, `known_devices`, `spaces`, `memberships`, `invites` | `events`. Its routes and [`leaving.py`](../backend/app/accounts/leaving.py) also call `profiles`, `sessions`, `discovery` and `guests`. | 1 |
| `profiles` | `skills`, `skill_links`, `member_skills`, `goals`, `availability` | `accounts`, `events`. Its routes also call `about` and `network`. | 1 |
| `discovery` | `recommendations` | `accounts`, `profiles`, `about`, `network`, `sessions` (read), `engine` | 2 |
| `sessions` | `requests`, `swaps`, `sessions`, `seats`, `bookings`, `reflections`. Also the shared `idempotency_keys`, through `app/idempotency.py`. | `accounts`, `profiles`, `events`, and `network` for blocks | 3 |
| `about` | `learner_profiles`, `institutions`: languages, studies, ways of learning | `accounts`, `events`, `activity` | Complete scope |
| `network` | `discovery_profiles`, `discovery_skills`, `contacts`, `blocks`, `reports` | `accounts`, `profiles`, `about`, `sessions`, `events`, `activity`, `engine` | Complete scope |
| `resources` | `resources`, `path_steps`, `resource_marks`, `session_resources` | `accounts`, `sessions`, `events`, `activity` | Complete scope |
| `videos` | `videos`, `video_searches`, `video_marks`, `session_videos` | `accounts`, `sessions`, and names of languages and levels from `resources`. YouTube, only when a key is set (D87). | Final refinements |
| `activity` | `notifications`, `xp_events`, `learning_log` | `accounts`, `profiles`, `about`, `network`, `sessions`, to read. Called by `events` in the same transaction. | Complete scope |
| `guests` | `sandboxes`. Makes, resets and deletes private copies. | `accounts`, `profiles`, `sessions`, `network` and `videos`, as a person would | Complete scope |
| `organiser` | Nothing. Reads summaries from the other modules. | `profiles`, `discovery`, `sessions`, `engine` | 2 and 3 |
| `events` | `events` | `activity`, for every event. `accounts`, to ask whether someone is a guest. | 1 |
| `engine` | Nothing. Plain data in, plain data out. | Nothing | 2 |

`events` is a small shared module added to the five in the roadmap, so that every module records history in the same way.

Two tables have no module: `rate_limits`, in [`ratelimit.py`](../backend/app/ratelimit.py), and `idempotency_keys`.

`sessions` never imports `discovery`. Replacements are a separate request to `discovery`, made after the cancellation has been committed. A ranking failure can therefore never undo or block a cancellation.

## What happens in a request

1. `app/web.py` checks the origin and the size, and adds protective headers to the answer.
2. Read the session cookie and load the user. For a change, check the anti-forgery token.
3. For a space route, load the membership. If there is none, answer "not found".
4. Check the role against the [permission table](PRODUCT_SPECIFICATION.md#permissions).
5. Validate the input.
6. Call the service functions. They share the request's one transaction.
7. Write the change and its event.
8. Commit, before anything is sent. A failed commit is never reported as a success.
9. Return the result, or an error in the [standard format](API_CONTRACT.md#errors).

Routes contain no business rules. Service functions contain no HTTP details.

## Transactions

- One user action is one transaction. Counts of attempts are saved separately, so that a failed attempt is still counted.
- No transaction is open while the server waits for [YouTube](YOUTUBE.md).
- In `sessions`, `network`, `resources`, `videos` and `activity`, a deadlock or serialisation failure is retried twice, and then reported as `try_again` (D57). Elsewhere it is reported at once.
- Changes to a person's own profile lock their membership first. Two edits happen in turn, and none can be saved after they have left.
- Locking order is defined in the [database design](DATABASE_DESIGN.md#locking-order).

## Configuration

Settings come from environment variables, with safe local defaults and a committed example file that contains no secrets. The service checks its settings at start-up and stops with a clear message if they are unsafe, such as demo mode in production.

## Tools

Exact versions are pinned in [`backend/uv.lock`](../backend/uv.lock) and [`frontend/package-lock.json`](../frontend/package-lock.json).

| Purpose | Choice | Phase |
| --- | --- | --- |
| API | FastAPI, Pydantic | 1 |
| Database access and migrations | SQLAlchemy, Alembic | 1 |
| Database | PostgreSQL | 1 |
| Password hashing | Argon2id library | 1 |
| Video search | YouTube Data API, with Python's own HTTP library. Optional. | Final refinements |
| Lint, format, types | Ruff, mypy | 1 |
| Tests | See [testing strategy](TESTING_STRATEGY.md) | 1 onwards |
| Interface | React, Vite, TypeScript | 4 and 5 |
| Styling | Plain CSS with [tokens](../frontend/src/styles/tokens.css), and Radix parts | 5 |

## Changes from this design

Each links to the [decision log](DECISION_LOG.md) where it needed a decision.

- The weekly limit moved to the membership (D30).
- A `rate_limits` table was added (D33).
- Leaving a space changes `accounts`, `sessions`, `profiles` and `discovery` in one transaction, and forgets repeated-request keys. `accounts/leaving.py` joins them.
- `organiser` may call `discovery` (D46).
- `app/web.py` holds what every request passes through: a size limit, the origin check and protective headers.

## The interface

- `frontend/` is one React application without a router or state library. `src/lib/api.ts` is the only file that talks to the API. Each page is its own file, loaded when it is opened.
- The Docker image builds it, and the API sends it from the same address. No other server, cookie rule or cross-origin setting is needed.
- It may load nothing from another site, with one exception: the small pictures of videos come from `i.ytimg.com`. The browser enforces this, and the tests watch for other addresses.
- Times are sent with their offset from UTC, and shown in the time zone of the person's profile.

## How an account is deleted

1. The current password is checked.
2. Every space is left in turn, always in the same order. This cancels sessions and closes requests exactly as leaving by hand does. A space with nobody else is closed.
3. The account is locked last. If it joined a space meanwhile, everything is undone and the answer is `try_again`.
4. The name, email, password and sign-ins are erased, and everything commits together.

## How a booking is made

1. The key in `Idempotency-Key` is saved first. A repeat waits here, and then gets the first answer.
2. Everyone involved is locked as a member, so nobody can leave halfway.
3. The request or swap is locked, and its state is checked.
4. Everyone's account is locked, and nobody may have blocked the other.
5. The weekly limit is checked, and the session and seat are added.
6. Everyone's time is checked across every space, and the bookings are added.
7. The events and the answer are saved, and everything commits together.

Any failure undoes all of it, including the key.

## How a suggestion is made

1. `discovery` asks `accounts`, `profiles` and `sessions` for one space, in a few plain queries. It asks `network` who is blocked, and leaves them out. For learning together it also asks `about`. It counts the sessions that each person will teach in the next seven days (D48). Other people's goals are never read.
2. Weekly times are converted to UTC for the current week.
3. `engine` finds, ranks and explains, without touching the database.
4. `discovery` adds names, and turns shared times into the reader's own time zone.
5. The latest suggestions are stored if anything changed. Anyone who is leaving at that moment is skipped.

Nothing is cached, so a change to a profile or membership shows in the next answer.

## Hosting

A demonstration for guests only runs at <https://peerloom.onrender.com> (D93). The settings are in [`render.yaml`](../render.yaml), and the steps in the [deployment guide](DEPLOYMENT.md).

```mermaid
flowchart TB
    V["Visitor's browser"] -->|"HTTPS"| R["Render, one Docker image<br/>pages and API,<br/>for guests only"]
    R --> N[("Neon<br/>PostgreSQL 16")]
    G["GitHub job, once a day<br/>deletes what is too old"] --> N
    R -.->|"if a key is set"| Y["YouTube Data API"]
    V -.->|"pictures of videos"| I["i.ytimg.com"]
```

- One address serves the pages and the API, so no cross-origin setting is needed.
- The job at GitHub speaks to the database directly. The sleeping server is not woken (D96). The owner has switched it on.
- The server asks YouTube with a real key. The automated tests use a stand-in.
- The free server sleeps after 15 minutes. While it starts, Render can hold a request, or refuse it at once with 502. See the [evidence](evidence/release/README.md).
