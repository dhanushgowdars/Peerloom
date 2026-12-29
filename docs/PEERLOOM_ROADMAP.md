# Peerloom master roadmap

This is the working plan for rebuilding Skill Sync as **Peerloom** (provisional name). It records what was approved, how it will be built, and how each phase is judged complete. Later phases should follow it without restating it.

This document is authoritative for scope, phases and acceptance criteria. [Supporting documents](#supporting-documents) add technical detail. If one disagrees with this page, this page wins until a recorded decision changes it.

| | |
| --- | --- |
| Direction approved | 28 December 2026, by the project owner |
| Completed | Phases 0 to 3. Phase 4 is built, except for the owner's own walkthrough. |
| Current phase | Phase 4, awaiting the owner's walkthrough and approval |
| Also built | Phase 5 with [concept A](design/v2/README.md) (D74), and the whole [complete scope](COMPLETE_SCOPE.md). Both wait for the owner. |
| Complete scope | The [complete scope](COMPLETE_SCOPE.md) was approved on 29 December 2026 (D75). Where it differs from this roadmap, it wins. |
| Final refinements | [Section 19](COMPLETE_SCOPE.md#19-final-refinements) of the complete scope, approved on 29 December 2026, with criteria C39 to C50 (D87 to D91) |
| Legacy checkpoint | `86cd31d75df71b00712a0d854b3fabe8fb1eec63` (tag `legacy-v0`) |

**Contents:** [1 Product](#1-product-definition) · [2 Decisions](#2-decision-log) · [3 Features](#3-feature-matrix) · [4 Architecture](#4-architecture) · [5 Database](#5-database-proposal) · [6 Recommendations](#6-recommendation-and-graph-methodology) · [7 Sessions](#7-booking-swap-and-cancellation-rules) · [8 Frontend](#8-frontend-requirements) · [9 Testing](#9-testing-strategy) · [10 Phases](#10-phases-and-acceptance-criteria) · [11 Checkpoints](#11-approval-and-git-checkpoints) · [12 Deferred](#12-deferred-and-rejected-features) · [13 Risks](#13-risks-and-open-questions) · [14 Legacy record](#14-legacy-record)

### Supporting documents

| Document | Adds |
| --- | --- |
| [Handoff](HANDOFF.md) | Current state and next action. **Start here when resuming work.** |
| [Phase procedure](phases/README.md) | Status of every phase, required steps, plan template |
| [Decision log](DECISION_LOG.md) | Decisions from D21 onwards |
| [Product specification](PRODUCT_SPECIFICATION.md) | Requirements, permissions, terms |
| [Architecture](ARCHITECTURE.md) | Module ownership, request handling |
| [Database design](DATABASE_DESIGN.md) | How each guarantee is enforced |
| [API contract](API_CONTRACT.md) | Conventions, errors, planned endpoints |
| [Recommendation engine](RECOMMENDATION_ENGINE.md) | Definitions, reasons, benchmark procedure |
| [Testing strategy](TESTING_STRATEGY.md) | Suites for each criterion |
| [Security](SECURITY.md) | Threats, controls and proof |
| [Frontend roadmap](FRONTEND_ROADMAP.md) | Design stages and toolkit |
| [From interface to API](FRONTEND_BACKEND_MAP.md) | What each page needs from the backend |
| [Owner walkthrough](OWNER_WALKTHROUGH.md) | Steps for criterion 4.5 |
| [Public demonstration](DEPLOYMENT.md) | Free hosting for guests only, prepared and not approved |
| [Evidence](evidence/README.md), [design](design/README.md) | Results, and design work |

---

## 1. Product definition

**Peerloom is a learning network for one class, club or cohort. It shows each student who can help them reach a goal, explains why, and carries the connection through to a completed session.**

### Problem

In a group of 60 people, useful skills are invisible. Students ask whoever they already know, people who could help are never asked, and good intentions rarely become a time in the calendar.

This is a design premise. Demand has not been demonstrated, and no document or page may claim that it has.

### The core loop

```mermaid
flowchart LR
    P["Profile<br/>teach, learn, goals, free time"] --> D["Discover<br/>ranked people with reasons"]
    D --> C["Connect<br/>request, accept, optional swap"]
    C --> L["Learn<br/>session with 1 to 3 learners"]
    L --> R["Reflect<br/>did it happen, what changed"]
    R -->|completed sessions become graph links| P
```

Every feature must serve this loop. Anything that does not is deferred or rejected.

### Who uses it

| Role | Can | Cannot |
| --- | --- | --- |
| Visitor | Try the labelled sample space | See any real space |
| Member | Keep a profile, discover, connect, teach, learn, complete sessions | See anything outside their spaces |
| Organiser | Invite people, manage membership and skills, see skill gaps and unanswered requests | Read session notes, reflections or the text of requests |

Roles belong to a membership. One person can organise one space and be a member of another.

### Reference journey

This journey is the basis of the end-to-end tests. All names are invented.

1. Asha registers, enters an invite code and joins her class's space.
2. She adds SQL as a skill she can teach, Figma as one she wants, a goal, and her free hours.
3. Ben appears first, with reasons drawn from real data: he teaches Figma at a higher level, they share free time, and he wants SQL.
4. She explores the graph and follows the path from herself to Ben.
5. She requests a session. The app offers a swap, which confirms only if both accept.
6. Ben opens spare seats, and another member joins.
7. They meet. Both confirm that the session happened, and Asha records what she learned.
8. The graph link becomes "completed", and her next suggestions reflect the change.

Two variations are tested as well: **Ben cancels**, and **nobody teaches the skill she wants**.

---

## 2. Decision log

Status: **Approved** by the owner, or **Working** (accepted direction that may be refined with a stated reason).

| # | Decision | Status | Reason |
| --- | --- | --- | --- |
| D1 | Keep the broad student discovery and peer learning identity | Approved | Useful to one student on an ordinary day |
| D2 | Use Peerloom as a provisional name, with no repository rename | Approved | Domain and trademark checks are not done |
| D3 | No age restriction, and no request for a date of birth | Approved | Safety for a public deployment is a separate decision |
| D4 | Exchange is always optional | Approved | Compulsory exchange failed in simulations with mismatched skills |
| D5 | FastAPI, PostgreSQL and the existing React ecosystem | Approved | |
| D6 | Modular monolith | Approved | One team, one database, transactions across features |
| D7 | No LLMs, model training, microservices or graph database | Approved | No need demonstrated |
| D8 | Graph-based discovery with explainable ranking | Approved | |
| D9 | Booking safety and transactional consistency are core features | Approved | |
| D10 | Organiser tools limited to learning workflows | Approved | |
| D11 | Local demonstration needs no external credentials | Approved | |
| D12 | Premium frontend is a dedicated later phase | Approved | |
| D13 | Round planner needs separate approval after the core release | Approved | |
| D14 | No production deployment yet | Approved | |
| D15 | Sign-in uses email and password, with sessions stored on the server | Working | Follows from D11. Replaces the earlier suggestion of Google sign-in, which is now optional and deferred. |
| D16 | Sample accounts can be entered in one click in demo mode only | Working | Lets a reviewer try the product immediately |
| D17 | No match percentages. Show reasons and order. | Working | The old percentage was a points total |
| D18 | Skill levels are self-reported and shown as such | Working | The product cannot verify ability |
| D19 | New code goes in `backend/` and `frontend/`. `skill-sync/` stays untouched until Phase 6. | Working | The original keeps working during the rebuild |
| D20 | NetworkX is a test dependency only | Working | Used to check results independently |

Decisions from D21 onwards are in the [decision log](DECISION_LOG.md). To change a decision, add an entry there that names the one it replaces. Do not edit history.

---

## 3. Feature matrix

| Area | Essential | Differentiating | Deferred | Rejected |
| --- | --- | --- | --- | --- |
| Profiles | Skills to teach and learn, levels, goals, free time | Levels backed by completed sessions | Portfolio links, wider use of interests | Public profiles, age gate |
| Discovery | Ranked people with reasons, search by skill | Reasons as graph paths, related-skill fallback | Random-walk ranking | Match percentages, learned models, embeddings |
| Graph | View centred on the member, equal list view | "What if I learned this?", path tracing, links that change with sessions | Whole-community map | Decorative network of everyone |
| Mentoring | Request, accept, decline, suggest another time | Requests spread away from busy helpers | Repeating sessions | Mandatory exchange |
| Exchange | None needed for the loop | Two-way swap, both halves or neither | Three-way rings, only inside rounds | Points, credits, balances |
| Sessions | 1 to 3 learners, agenda, notes, meeting link, completion | None | Calendar export, email reminders | Built-in chat and video |
| Recovery | Clear cancellation, ranked replacements | Show who is affected before cancelling | Round repair | Reliability scores |
| Organiser | Invites, members, skill gaps, unanswered requests | Round planner (Phase 7) | Spreadsheet import | "At risk" labels, reading private notes |
| Platform | Accounts, roles, sample space | Published benchmark | Google sign-in, public hosting | LLM features, live sockets |

---

## 4. Architecture

One FastAPI service and one PostgreSQL database. The core release has no background worker.

```mermaid
flowchart TB
    UI["React frontend"] -->|JSON over HTTP| API["FastAPI routes<br/>sign-in, validation, permissions"]
    API --> ACC["accounts<br/>users, spaces, invites"]
    API --> PRO["profiles<br/>skills, goals, availability"]
    API --> DIS["discovery<br/>ranking, reasons, graph"]
    API --> SES["sessions<br/>requests, swaps, bookings"]
    API --> ORG["organiser<br/>gaps, unanswered requests"]
    DIS --> ENG["engine<br/>pure Python, no database access"]
    ACC & PRO & DIS & SES & ORG --> DB[("PostgreSQL")]
```

### Rules

1. Modules call each other through service functions, never through another module's tables.
2. `engine` receives plain data and returns plain data. It has no imports from the web or database layers, so it can be tested and benchmarked alone.
3. Every space-scoped query takes the space from the verified membership, not from the request body.
4. A state change and its event are written in the same transaction.
5. Guarantees that must survive simultaneous requests are enforced by the database, not only by application checks.
6. The API is versioned under `/api/v1` and described by OpenAPI.

### Proposed layout

```text
backend/
  app/            routes, modules, settings
  engine/         discovery and graph library
  migrations/     Alembic
  seeds/          labelled sample space
  benchmarks/     generators, baselines, results
  tests/
frontend/         created in Phase 4
docs/
skill-sync/       original implementation, unchanged
```

### Security baseline

- Passwords hashed with Argon2id. No recovery email in the core release; a documented command resets a local account.
- Random session tokens in HttpOnly, SameSite cookies. Only a hash is stored. State-changing requests are protected against cross-site forgery.
- Sign-in, registration and invite attempts are rate limited.
- Something in another space returns "not found", so its existence is not revealed.
- Demo sign-in works only when demo mode is on, and the service refuses to start with demo mode on in a production configuration.
- Notes, request text, tokens and passwords never appear in logs.

---

## 5. Database proposal

Names and columns may change during implementation when there is a reason. Changes are recorded in the pull request.

```mermaid
erDiagram
    users ||--o{ memberships : has
    spaces ||--o{ memberships : contains
    spaces ||--o{ invites : issues
    memberships ||--o{ member_skills : lists
    skills ||--o{ member_skills : describes
    skills ||--o{ skill_links : relates
    memberships ||--o{ goals : sets
    memberships ||--o{ availability : offers
    memberships ||--o{ recommendations : receives
    memberships ||--o{ requests : sends
    swaps ||--o{ requests : joins
    requests |o--o| sessions : becomes
    sessions ||--o{ seats : offers
    sessions ||--o{ bookings : reserves
    users ||--o{ bookings : holds
    sessions ||--o{ reflections : collects
    spaces ||--o{ events : records
```

| Group | Table | Main contents | Rules enforced |
| --- | --- | --- | --- |
| Accounts | `users` | Name, email, password hash, time zone | Unique email, ignoring case |
| | `user_sessions` | Token hash, expiry, revoked time | |
| | `spaces` | Name, time zone, sample flag | |
| | `memberships` | User, space, role, status, weekly limit | One per user and space. At least one organiser per space. |
| | `invites` | Code hash, expiry, use limit | Limit cannot be exceeded |
| Skills | `skills` | Name, area, optional space | Unique per space or in the shared list |
| | `skill_links` | Two skills, `related` or `needed_first` | No self-links or duplicates |
| | `member_skills` | Direction (teach or learn), level, target level, open to requests | One per member, skill and direction. Target above current level. |
| | `goals` | Text, skill, target date, status | |
| Time | `availability` | Weekday, start, end | End after start. No overlaps for a member. |
| Connections | `recommendations` | Viewer, suggested member, reasons, rule version, input hash, time | |
| | `requests` | From, to, skill, proposed time, message, status, expiry | Not to oneself |
| | `swaps` | Status, expiry, both acceptances | Exactly two requests |
| Sessions | `sessions` | Teacher, skill, start, end, seats, status, version | 1 to 3 seats |
| | `seats` | Session, learner, status | One active seat per learner. Capacity protected by a row lock. |
| | `bookings` | User, time range, session, status | **Exclusion constraint: no overlapping active bookings for a user, across all spaces** |
| | `reflections` | Author, happened or not, note, new level | One per person and session |
| History | `events` | Space, actor, type, subject, time | Append-only |

Levels are `0` new, `1` basics, `2` working and `3` advanced. Times are stored in UTC. Weekly availability is stored in local time with a named time zone, so clock changes do not move it.

Phase 7 would add `rounds`, `round_inputs`, `plans` and `plan_items`.

---

## 6. Recommendation and graph methodology

**Use the graph to find and explain, ranking to order, and optimisation only when many sessions are decided together.**

### The graph

Nodes are members and skills. Links are `teaches`, `wants`, `related`, `needed_first`, and the state of a connection between two members: requested, confirmed or completed. It is built from PostgreSQL rows for one space at a time.

### Finding and ordering people

1. **Find.** Follow the path *me → skill I want → person who teaches it*. If there is none, take one more step through a related skill and label the result as related.
2. **Filter.** Keep people in the same space who are open to requests, at least one level above the member's current level, and below their weekly limit. Missing shared time is shown as a warning, because times can be negotiated.
3. **Rank.** Combine four values between 0 and 1:

   | Value | Meaning |
   | --- | --- |
   | Goal fit | Whether the skill serves an active goal |
   | Level fit | One or two levels above is best |
   | Time fit | Shared free time, capped so that more is not always better |
   | Mutual benefit | Whether the member can teach something the other person wants. A bonus, never a requirement. |

   Shared interests only break ties.
4. **Spread.** Move people down as their weekly capacity fills, so one helper does not receive every request.
5. **Explain.** Build the sentence from the path and values that produced the result.

Weights are written down in Phase 2 before the benchmark is run. Any later change needs a new rule version and a rerun.

### Graph features and the technique behind each

| Feature | Technique |
| --- | --- |
| Who can help me, and why | Bounded path search |
| How am I connected to this person or skill? | Shortest path |
| Can we help each other? | Two-way cycle check |
| What if I learned this? | Compare results with and without one added link |
| Which skills are fragile? | Count of people teaching each skill. Described as a count, not as an advanced metric. |

### Benchmark

Generated spaces of 30, 60, 120 and 500 members, with balanced and mismatched skills, are ranked by:

- **Baseline A:** eligible people in random order
- **Baseline B:** eligible people sorted by number of matching skills
- **Peerloom ranking**

The benchmark can show that ranking obeys its rules, spreads load and beats simple alternatives under stated assumptions. **It cannot show that people learn more or get on well,** and it must not be described as accuracy.

Random-walk ranking may be tried here as an experiment. It is adopted only if it meets the criterion in Phase 2.

### Earlier evidence

These figures come from simulations on generated groups during the investigation. They informed the design and are not product results.

| Finding | Figures | Effect on the plan |
| --- | --- | --- |
| Up to three learners per session raises coverage | 86% to 98%, balanced group of 80, everyone glad to teach | Spare seats are in the core |
| Compulsory exchange fails when skills are mismatched | 11% against 36%, group of 40, one-to-one | Exchange is optional |
| Joint planning beats a simple scheduler for one-to-one exchange | 84% against 59%, balanced group of 80 | Basis for Phase 7 |
| With three learners, a simple scheduler is nearly as good | 1 to 4 points behind | Planner is not in the core |

---

## 7. Booking, swap and cancellation rules

### Request states

`pending` → `accepted`, `declined`, `withdrawn` or `expired`. Suggesting another time closes the request and opens a linked one. Requests expire after 72 hours by default.

### Session states

`confirmed` → `completed`, `cancelled`, `not_held` or `unconfirmed`. A session is `completed` when the teacher and at least one learner confirm that it happened after its end time. If their answers conflict, it stays `confirmed` and both can see that. If nobody settles it within 14 days of its end, it becomes `unconfirmed` for good (D61, approved). It then counts as neither completed nor progress in a skill. The interface states the deadline.

### Guarantees

1. **No double booking.** Overlapping active bookings for one person are rejected by the database.
2. **No overselling.** The last seat goes to one person. Everyone else receives a clear refusal.
3. **Both or neither.** A swap creates two sessions in one transaction, after both people accept, or creates none.
4. **Safe repeats.** Repeating a request with the same idempotency key returns the first result.
5. **No stale edits.** Changing something that has since changed is refused, with its current state.

### Deleting an account

Approved as D63. The person's name, email, password, skills, goals, free time, messages and private notes are erased. Past sessions stay for the other participants, with "Former member". A sole organiser must first make someone else an organiser. A space with nobody else is closed.

### Cancellation

1. The person sees who will be affected before confirming.
2. Cancelling releases bookings and seats, and records an event, in one transaction.
3. Each affected learner sees ranked replacements for the same skill, including open seats. Each shows whether the time changes.
4. The other half of a swap is **not** cancelled automatically. The person still due to teach chooses to keep or cancel it.
5. No reliability score is calculated or shown.

---

## 8. Frontend requirements

Phase 4 delivers a plain, working interface. Phase 5 delivers the design. Neither changes the original app.

### Pages

| Page | Must do |
| --- | --- |
| Landing | Let a visitor try a sample graph before registering |
| Profile set-up | Skills, goals and a paintable week in one flow, with a preview of people who become reachable |
| Discover | Ranked list and graph side by side, each updating the other |
| Person | Shared paths, possible swap, times that work |
| Session | Agenda, seats, notes, completion and cancellation |
| My learning | Goals, completed sessions and growth of the member's own graph |
| Organiser overview | Skills wanted against offered, unanswered requests |
| How it works | Ranking rules, benchmark results and limits |

### Signature idea: links are threads

Ended by D71 and D74. The [design system](design/brand/README.md) describes what is built. The rest of this part is the original plan.

| State | Thread |
| --- | --- |
| Suggested | Faint dotted line |
| Requested | Dashed line |
| Confirmed | Solid line |
| Completed | Double woven line |
| Cancelled | Cut ends |

### Graph behaviour

- It starts from the member, with skills in an inner ring and people in an outer one, in stable positions.
- It offers three lenses: who can help me, whom I can help, and what I have completed.
- Every node leads to an action.
- It limits how many people appear at once and offers "show more".
- The list view offers everything the graph does.

### Quality bar

- WCAG 2.2 level AA, full keyboard use, and state never shown by colour alone.
- Phone, tablet and desktop layouts.
- Designed empty, loading, error, offline and cancelled states.
- Reduced-motion alternative for every animation.
- Direction: warm paper tones, ink-dark text, one thread colour and one reserved for change. No glowing backgrounds, purple gradients or generic dashboard cards. The owner chooses the final direction in Phase 5. The paper tones were tried and rejected (D71).

---

## 9. Testing strategy

| Layer | What it proves | Tools (working choice) |
| --- | --- | --- |
| Engine unit and property tests | Rules hold on thousands of generated graphs | pytest, Hypothesis |
| Independent check | Paths and cycles agree with a second implementation | NetworkX, tests only |
| Database tests | Constraints and migrations work on real PostgreSQL, never SQLite | pytest with PostgreSQL |
| API tests | Validation, permissions, states and errors | pytest, HTTPX |
| Isolation tests | No endpoint leaks another space. New endpoints fail the build until covered. | Generated from the OpenAPI route list |
| Concurrency tests | Guarantees hold with truly simultaneous connections | pytest with parallel sessions |
| Benchmark | Ranking against baselines, with fixed seeds | Script with committed results |
| Browser tests | The reference journey and its variations | Playwright |
| Accessibility and speed | Phase 5 thresholds | axe, Lighthouse |

### Rules

- Tests for a guarantee are written with the feature, not afterwards.
- Tests run without internet access or external credentials.
- A failing test is fixed. It is never skipped to get a pass.
- Every reported figure names its data, seed, hardware and command.
- Synthetic results are always labelled synthetic.

---

## 10. Phases and acceptance criteria

A phase is complete when every criterion has evidence in its pull request. Thresholds are set here, before results are known. Changing one needs owner approval and a decision log entry.

### Phase 0: Honest baseline

| ID | Criterion |
| --- | --- |
| 0.1 | The original commit is recorded in full, and the tag command is documented |
| 0.2 | Every feature, technology and endpoint named in the README exists in the code |
| 0.3 | Known limitations are stated in the README |
| 0.4 | The diff contains documentation only |
| 0.5 | This roadmap covers scope, decisions, architecture, methods, tests and checkpoints |
| 0.6 | Author and committer on every new commit match the owner's stated identity |

### Phase 1: Foundation

Database, registration and sign-in, spaces, invites, roles, profiles, skills, goals, availability, sample data and automated checks.

| ID | Criterion |
| --- | --- |
| 1.1 | A fresh clone starts with documented commands and no external credentials |
| 1.2 | Migrations run from empty to latest, back to empty, and forward again |
| 1.3 | Every space-scoped endpoint has a passing test that a member of another space is refused. The build fails if one is missing. |
| 1.4 | Every role and action pair in the permission table is tested, both allowed and refused |
| 1.5 | Profile data survives a restart and can be edited and removed |
| 1.6 | Every database rule in section 5 for Phase 1 tables has a test that tries to break it |
| 1.7 | The sample space has at least 60 members and is identical on every load. It includes a swap, a skill with no teacher, a related-skill case and an overloaded helper. |
| 1.8 | Demo sign-in fails when demo mode is off, and the service will not start with it on in production configuration |
| 1.9 | Lint, type checks and all tests pass in CI against PostgreSQL. Branch coverage of the account and profile modules is at least 85%. |

### Phase 2: Discovery engine

Recommendations, reasons, graph queries, organiser skill gaps and the benchmark.

| ID | Criterion |
| --- | --- |
| 2.1 | In at least 1,000 generated spaces, no ineligible person is ever suggested |
| 2.2 | In the same spaces, every reason is confirmed true by a separate checker |
| 2.3 | Path and cycle results agree with NetworkX in every generated case |
| 2.4 | The same input and rule version always give the same order |
| 2.5 | The case that failed in the original app (a Java profile with no results) returns people, a labelled related skill, or a stated gap |
| 2.6 | "What if I learned this?" matches a full recalculation in every generated case |
| 2.7 | Against baseline B in balanced spaces of 60 and 120, the busiest 10% of helpers receive at least 20% fewer first-place suggestions, and average level fit falls by no more than 5% |
| 2.8 | At the 95th percentile in a 500-member space, recommendations take under 300 ms and graph data under 500 ms, on stated hardware |
| 2.9 | Benchmark results, including cases where Peerloom is no better, are committed with the command to repeat them |
| 2.10 | Random-walk ranking, if tried, is adopted only if it improves on 2.7 by at least 10% without breaking 2.1 to 2.8 |

**Stop point:** if 2.7 fails, use baseline B, say so publicly, and continue.

### Phase 3: Connections and sessions

Requests, swaps, seats, bookings, completion, cancellation, replacements and unanswered requests for organisers.

| ID | Criterion |
| --- | --- |
| 3.1 | Every state change in section 7 is tested, and every other change is refused |
| 3.2 | With 50 simultaneous attempts on one last seat, exactly one succeeds, in 100 repeated runs |
| 3.3 | With simultaneous overlapping bookings for one person, exactly one succeeds, in 100 repeated runs, including across two spaces |
| 3.4 | A failure forced at each step of confirming a swap leaves two sessions or none, never one |
| 3.5 | Ten repeats with the same idempotency key create one session |
| 3.6 | The list of affected people shown before cancelling matches those actually affected in every test |
| 3.7 | Every suggested replacement is eligible and shows correctly whether the time changes |
| 3.8 | Cancelling half a swap leaves the other half unchanged until its teacher decides |
| 3.9 | Availability and bookings are correct across clock changes in two time zones, and in one without them |
| 3.10 | Every successful state change has exactly one event, and refused changes have none |
| 3.11 | Organiser endpoints never return request text, notes or reflections |

### Phase 4: Plain walkthrough

A working, undecorated interface for the whole loop, and a stable API.

| ID | Criterion |
| --- | --- |
| 4.1 | A browser test takes two new accounts from registration to a completed session |
| 4.2 | Browser tests also cover a swap, a cancellation with replacement, and a skill with no teacher |
| 4.3 | All of these pass with external network access blocked |
| 4.4 | The API description is committed, and CI fails on an unrecorded change |
| 4.5 | The owner completes the journey unaided and records what was confusing |
| 4.6 | Each issue from 4.5 is fixed or listed with a reason |

**Stop point:** if the owner does not find the plain journey useful, revise the product before starting design.

### Phase 5: Premium frontend

| Step | Work | Gate |
| --- | --- | --- |
| 5a | Visual research, distinctive branding, and three directions for Discover and Session | Owner chooses one |
| 5b | Isolated prototypes, including the thread graph, with sample data | Owner gives visual approval |
| 5c | Implementation of all eight pages and their states | |
| 5d | Playwright verification, motion, accessibility and speed | Owner approves |

**Corrective milestone 5R, added 29 December 2026.** The first design was built and tested, but the owner rejected how it looks (D71). The steps below repeat 5a to 5d for the visual design only. Behaviour, API and tests are kept.

| Step | Work | State |
| --- | --- | --- |
| 5R-1 | Reference board from real products, and two working concepts of four pages | Built: [second round](design/v2/README.md) |
| 5R-2 | Owner chooses A or B, or asks for changes | Done: A, with B's table and week (D74) |
| 5R-3 | The chosen design on all screens and their states | In progress, as part of the [complete scope](COMPLETE_SCOPE.md) |
| 5R-4 | All criteria below again, a visual critique, and the owner's approval | Not started |

The [frontend roadmap](FRONTEND_ROADMAP.md) describes each step and the intended toolkit.

| ID | Criterion |
| --- | --- |
| 5.1 | Every page has its empty, loading, error and, where relevant, cancelled state |
| 5.2 | All Phase 4 journeys pass at 360, 768 and 1280 pixels wide, with no sideways scrolling |
| 5.3 | The full journey can be completed with a keyboard alone, using the list view |
| 5.4 | axe reports no serious or critical faults on any page or state |
| 5.5 | Text contrast is at least 4.5:1, or 3:1 for large text, and thread states can be told apart without colour |
| 5.6 | With 60 visible nodes, 95% of frames during graph movement take under 33 ms on stated hardware |
| 5.7 | On the landing page, Lighthouse's mobile test shows the largest element within 2.5 seconds and at most 200 kB of compressed initial JavaScript |
| 5.8 | With reduced motion on, no information is lost and nothing moves without being asked |

### Phase 6: Core release

| ID | Criterion |
| --- | --- |
| 6.1 | Following only the README on a clean machine, the app is running within 15 minutes |
| 6.2 | A security review covers access control, sessions, input handling, secrets and dependencies. No high or critical finding remains open. |
| 6.3 | Every README claim links to code, a test or a benchmark result |
| 6.4 | All criteria from Phases 1 to 5 still pass on the release commit |
| 6.5 | A five-minute demonstration script works from a fresh start |
| 6.6 | The owner decides what happens to `skill-sync/`, the repository name and hosting |

**The project is complete at this point.**

### Phase 7: Round planner (separate approval required)

An organiser plans many sessions at once, including optional three-way rings. Results enter the product as ordinary session requests.

| ID | Criterion |
| --- | --- |
| 7.1 | An independent checker finds no broken rule in 1,000 generated rounds |
| 7.2 | Results match exhaustive search on small rounds |
| 7.3 | For one-to-one exchange in balanced groups of 80, the planner reaches at least 10 points more people than the best simple scheduler |
| 7.4 | After cancellations, repair changes at least 30% fewer confirmed sessions than replanning, while serving at least 95% as many people |
| 7.5 | If time runs out, the best checked plan is returned and described as not proven best |

If 7.3 or 7.4 fails, the planner is not released.

---

## 11. Approval and Git checkpoints

### How each phase runs

The [phase procedure](phases/README.md) lists the required steps before and after implementation. In outline:

1. The owner authorises the phase.
2. Work happens on its own branch, in small commits.
3. The pull request lists each criterion with its evidence, along with anything not verified.
4. The owner reviews, approves and merges.
5. The owner tags the merge commit, at major milestones only.
6. Work stops until the next phase is authorised.

Nobody else merges to `main`. Published history is never rewritten.

| Phase | Tag | Owner approval needed for |
| --- | --- | --- |
| Before Phase 0 | `legacy-v0` | Nothing further |
| 0 | `m0-baseline`, published | README, roadmap, start of Phase 1 |
| 1 | None | Data model and permissions |
| 2 | None | Ranking rules and benchmark results |
| 3 | `m3-sessions`, backend complete | Booking and cancellation behaviour |
| 4 | None | Usefulness of the journey, start of design |
| 5 | None | Direction (5a), prototype (5b), final result (5d) |
| 6 | `v1.0.0` | Release, legacy folder, name, hosting |
| 7 | `v1.1.0` | Whether to begin at all |

Separate approval is always needed to rename the repository, deploy publicly, add a paid or external service, change a threshold, or bring back a rejected feature.

### If time runs short

Cut in this order: Phase 7, the organiser overview (keep invites), "What if I learned this?", then spare seats.

Never cut saved profiles, reasons, booking safety, completion or the list view.

---

## 12. Deferred and rejected features

### Deferred

| Feature | Reconsider when |
| --- | --- |
| Round planner, three-way rings, round repair | The core release is approved |
| Google sign-in | The owner wants public hosting |
| Email reminders and password recovery | An email provider is approved |
| Calendar export | Real users complete sessions |
| Repeating sessions | Real users rebook the same person |
| Random-walk ranking | It meets criterion 2.10 |
| Whole-community skill map | Organisers ask a question the gap list cannot answer |
| Spreadsheet import | An organiser has a real list to import |
| Public hosting | Privacy, safety and moderation needs are reviewed |

### Rejected

| Feature | Reason |
| --- | --- |
| LLM features, embeddings, trained ranking | No need, and no behaviour data |
| Graph database, microservices, live sockets | One PostgreSQL database is enough at this size |
| Built-in chat and video | Existing tools do this better |
| Match percentages | Suggest a precision that does not exist |
| Points, credits and streaks | Encourage gaming and do not help learning |
| Reliability scores and "at risk" labels | No valid basis, and could harm students |
| Mandatory exchange | Excludes beginners |
| Decorative graph of everyone | Unreadable at scale and answers no question |

---

## 13. Risks and open questions

| Risk | Response |
| --- | --- |
| The scope is too broad to finish | Fixed matrix, stop points, and a product that is complete at Phase 6 |
| Demand is assumed | Never claim it. Run a small trial before any public launch. |
| Small spaces give few matches | Related skills, open seats and honest gap messages |
| Benchmark reflects its own assumptions | Publish the generator, baselines and unfavourable cases |
| Self-reported levels are wrong | Say so, and let completed sessions add context |
| Backend and interface drift apart | Phase 4 comes before design |

| Open question | Decide by |
| --- | --- |
| Final name, domain and trademark checks | Phase 6 |
| Future of the original folder | Phase 6 |
| Licence. The repository has none at present. | Phase 6 |
| Hosting and privacy requirements | Before any public deployment |

### Known limits and where they belong

Carried forward from finished phases. Naming a milestone here does not authorise the work. Where it would add scope, the owner decides when that phase is authorised.

| Limit | From | Milestone |
| --- | --- | --- |
| A forgotten password can be reset only from the command line, and a new email address is not confirmed | Phases 1 and 4 | Before any public deployment. Needs an email service. |
| Someone can block sign-in from a browser that the person has never used, for up to 15 minutes | Phase 1, reduced in Phase 4 | Before any public deployment |
| A member can work out a helper's free time by asking many times. Leaving the week empty prevents it. | Phases 2 and 3, measured in Phase 4 | The owner's choice, before strangers can share a space |
| Nobody is told about a request, answer or cancellation until they open the interface | Phase 3 | Shown there since Phase 4. Email is deferred. |
| No independent security review | Phase 1 | Phase 6, criterion 6.2 |

---

## 14. Legacy record

The original Skill Sync was built on 21 and 22 November 2025, with README and screenshot changes on 18 March 2026. All 16 commits remain in the history of `main`.

| | |
| --- | --- |
| Commit | `86cd31d75df71b00712a0d854b3fabe8fb1eec63` |
| Tree | `dd03c4cef44e379d68f2aa60a57fcba588b9dc6e` |
| Tag | `legacy-v0` |
| Folder | `skill-sync/`, unchanged by Phase 0 |

The owner published the tag and a release on 28 December 2026. It was checked and points to the commit above. If it ever needs to be recreated:

```bash
git fetch origin main
```

```bash
git tag -a legacy-v0 86cd31d75df71b00712a0d854b3fabe8fb1eec63 -m "Original Skill Sync implementation, before the Peerloom rebuild"
```

```bash
git push origin legacy-v0
```

To view the original project:

```bash
git switch --detach legacy-v0
```

### README claims corrected in Phase 0

| Original claim | What the code does |
| --- | --- |
| "AI-based insights" | No AI. The study plan is one of two fixed sets of values. |
| "Uses Jaccard similarity" | Fixed points per shared skill. Jaccard never appears in any version of the code. |
| "Uses graph algorithms" | None. The graph is a drawing of the top matches. |
| NetworkX and NumPy in the stack | NetworkX is imported but unused. NumPy is not used. |
| Recharts in the stack | Not installed or used |
| `/roadmap`, `/recommend` and `/graph-data` endpoints | There is no roadmap endpoint. The others sit under `/api`. |
| "Generate structured learning roadmaps", "milestone tracking" | Not implemented |
| "Track skill development" | Nothing is saved on the server |
| "Ready for deployment using Docker" | The containers run development servers |
| "Displays match percentage" | A points total shown with a percent sign |
| Screenshots of the current app | They show earlier builds. The image labelled "Dashboard" shows the teacher page. |

### What carries over

The purpose, skill-based discovery, the student-skill graph, the organiser view and the React, Vite and Tailwind set-up. The matching code, server, pages and sample data are replaced.
