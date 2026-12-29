# E. Authorization, safety, privacy and acceptance

Branch `design/peerloom-v2`, read only. `app/` = `backend/app/`. Sections 1a to 1e are **VERIFIED FACTS**, read in source; no test was run. Everything from section 2 on is a **PROPOSAL**, unless marked "Fact".

## 1. VERIFIED FACTS

### 1a. How access works today

- Every space route depends on `require(action)` (`app/deps.py:48-64`). It loads the caller's *active* membership (`accounts/service.py:192-206`), then checks the role in one table (`permissions.py:40-54`). 51 of the 66 API operations are under `/spaces/{space_id}`.
- **404** means missing *or* not visible (outsider, former member, another space's object). **403** means a member with the wrong role or side (`deps.py:60`, `asking.py:277`, `sessions/service.py:400`). **401** means not signed in.
- Services check participation again: `get_request` `asking.py:75`, `get_swap` `:88`, `_mine` `sessions/service.py:116`.
- Members see each other's name, role, skills and levels. Nobody sees another's goals. At most three shared time windows are shown.
- People are identified by **membership id**, which differs per space (`accounts/schemas.py:116`), so ids cannot link one person across spaces.
- Sessions are random tokens stored as hashes. Sign-in always issues a new one and ends the old one (`accounts/routes.py:60-72`). The CSRF token is an HMAC of the session token (`security.py:53`); foreign origins are refused (`web.py:51-63`).
- `rate_limits` covers sign-in, password, registration, invites and demo only (`ratelimit.py:25-34`). **No limit exists on signed-in reads or writes.**
- Emails are not verified (D60). Registration allows 100 accounts per hour per address.

### 1b. What assumes a shared space

| Kind | Where |
|---|---|
| `space_id` NOT NULL | `requests`, `swaps`, `sessions` (`sessions/models.py:62,102,133`), `memberships`, `invites` (`accounts/models.py:79,99`), `idempotency_keys` (`idempotency.py:51`) |
| `space_id` nullable | `skills` (null = shared list), `events` |
| People stored as **membership** ids: 10 foreign keys | `requests` sender, recipient, teacher; `swaps` proposer, partner; `sessions` teacher; `seats` learner; `reflections` author; `recommendations` viewer, suggested (`discovery/models.py:24-29`) |
| Profile stored per membership | `member_skills`, `goals`, `availability`, and `weekly_limit` |
| Constraints and indexes | `uq_memberships(user_id, space_id)`; `uq_requests_waiting`; `ix_*_space_id_*` on requests, sessions, events, memberships |
| 23 equality filters on a space | `accounts/service.py:197,215,266,285,293,339,442`; `profiles/service.py:36,52,64,69,303,308`; `sessions/service.py:122,190,232,266,347`; `asking.py:79,91,122,491`; `idempotency.py:116` |
| Weekly limit | Counted per space, in the space's time zone (`sessions/service.py:239`) |
| Waiting-request limit (20) | Per membership (`asking.py:202`) |
| Suggestions, graph, path, what-if, replacements, gaps | All start from `take_snapshot`, which loads one whole space (`discovery/service.py:61`) |
| Connections | Not stored. Derived from requests and sessions (`asking.py:466`, `sessions/service.py:667`) |
| Already cross-space | `bookings` use `user_id` (`sessions/models.py:195`), so nobody is double-booked anywhere |
| Endpoints | All 51 space operations; those that matter here: `/suggestions`, `/graph*`, `/requests*`, `/swaps*`, `/sessions*`, `/waiting`, `/members*` |

**Gap:** the database does not require a request's people to belong to its `space_id`. Only `lock_members` does (`accounts/service.py:209`).

### 1c. Blocking, reporting, export

None exists: no table, route or code. `SECURITY.md:123` lists reporting, blocking, data export, email confirmation and a decision on younger users as required before hosting. There is no platform-wide moderator role.

### 1d. Leaving and deletion

- Leaving cancels coming sessions, closes requests, wipes the leaver's request messages and reflection notes, and deletes skills, goals, free time, suggestions and stored answers (`accounts/routes.py:318-325`).
- Account deletion does this for every space, then erases identity; past sessions show "Former member" (`lifecycle.py:126-144`). Shared agenda and notes stay.
- **Effect on reports:** a reported person who leaves destroys their own messages.
- `events` rows cannot be deleted unless their space is a sample (trigger, `migrations/0001:19-29`), and `events.actor_id` has no cascade. A user with any event whose `space_id` is null can never be deleted as a row.

### 1e. Demo and tests

- `/auth/demo` puts **every visitor into the same two accounts** (`accounts/service.py:60-72`). Visitors read each other's text.
- The demo organiser can rename the space, change roles, remove people and create invites. **A real account can join the sample space with such an invite**; `test_sample.py:88-95` does exactly this.
- Demo mode is refused in production (`settings.py:46`), and `check` fails if sample accounts exist (`readiness.py:49-56`). A public guest demo therefore needs a deliberate policy change.
- Contract test: `test_security.py:344` compares `app.openapi()` with `docs/api/openapi.json` exactly. `:332` requires every error code in the contract document. `test_migrations.py` expects exactly 21 tables.
- The isolation suite covers only paths containing `{space_id}` (`test_permissions.py:200-207`), and `:331` asserts outsiders are always "No". **New person-level routes would escape it.**
- The roadmap rejects public profiles and "points, credits and streaks" (sections 3 and 12). New decisions must replace those rows.

## 2. PROPOSAL: working together without a common space

| | (a) Nullable space | (b) Pair space | (c) One public space |
|---|---|---|---|
| Changed checks | Highest: 10 membership keys, most of the 23 filters, idempotency, weekly limit | Lowest: `space.kind`, list filter, weekly limit, ending. Access checks unchanged | Low in code, but every query needs limits on visibility |
| Leak risk | High. "Null" becomes a second access rule everywhere | Low. Two people see only each other | Highest. Member list, open sessions and shared times go to strangers |
| Organiser powers | Undefined | None: both have role `member`; existing code allows leaving | One person rules everyone |
| Limits | Rewrite | Per-space limits multiply, so add totals | Work as they are |
| Deletion | New code | Reuses leaving | Leaving loses all contacts at once |
| Speed | Unknown | Two-person reads | Loads everybody; tested only at 500 |

**Recommendation: (b).** New tables: `discovery_profiles`, `discovery_skills`, `contacts`, `connections`, `blocks`, `reports`. Add `spaces.kind` (`group` by default, or `pair`).

Rules for pair spaces:

1. One function creates them. A database trigger refuses a third member or an organiser.
2. Copy only the skills the person published. Never copy goals or free time. Only shared-list skills are usable.
3. `GET /spaces` hides pairs **in the route**. Filtering inside `list_my_memberships` would make account deletion skip them.
4. Pair teaching has one weekly total per person across all pairs (default 3), in the teacher's own time zone. At most 20 active pairs.
5. Waiting requests across all pairs: 20. Seats are fixed at one.
6. No replacements or gaps in a pair. The interface links to discovery.

### Flow

| Step | What happens |
|---|---|
| Discoverable profile | Off by default. Needs a verified email, a public name and one published skill. Only people who opted in can search. |
| Contact request | Names one skill and picks a preset sentence. **No free text and no links before consent.** Expires after 7 days. |
| Consent | Lock both users in id order. Check again: both active, both opted in, no block. Create pair, two memberships and copied skills in one transaction. Account names are now visible, and the consent screen says so. |
| Session | Existing request, accept, cancel and reflect code. Meeting links only from an approved list of hosts. |
| End | That person leaves the pair through the existing path. The other keeps read-only history. A new contact makes a new pair. |
| Block | In a pair, both memberships end and links to coming sessions are cleared. Lock both memberships *before* requests and sessions to respect the locking order. In a group space, hide each from the other's suggestions and open sessions, and refuse at `_lock_people`, `_open_request`, `_open_swap` and `join` with the existing `not_offered`. The blocked person is never told. |
| Report | Save a copy of the evidence the reporter can see **before** blocking, because leaving wipes messages. |

**No organiser means the site operator handles reports.** Smallest version: CLI commands `reports list`, `resolve` and `suspend`, plus `users.suspended_at` checked in `find_session_user`. Blocking works at once without waiting. Without a named operator, cross-space contact must stay off.

### What a discoverable profile shows

| Field | Rule |
|---|---|
| Public name, published skills and self-reported levels | Shown once opted in |
| Languages, country, institution, department, time difference | Each off by default. Institution is labelled "not checked". |
| City | Off, with a warning if institution is also on |
| Semester | Own profile and chosen spaces only. Never in discovery or filters. |
| Email, account name, shared spaces, goals, **any free-time information**, sessions, XP, streak, last seen, join date, free-text bio | Never |

**A filter may use only fields the person shows.** Otherwise searching reveals hidden values. The same applies to ranking reasons.

**"College", "city" and "country" are search filters, not access boundaries**, because anyone can claim an institution. The interface must not promise "only my college can see me". Only space membership is a checked boundary.

**Opting out** deletes the profile, removes it from the next search and closes pending contacts in both directions. The sender sees "closed", as for a decline or an expiry. Existing pairs stay until ended.

### Limits

| Action | Limit per account |
|---|---|
| Search | 60 per hour, 20 results per page, 5 pages, no total count |
| Profile views | 200 per day. Random public id, replaced at each opt-in. |
| Contacts sent | 5 per day, 20 per 30 days, 5 waiting |
| Contacts received | 20 waiting; then new ones get a neutral refusal |
| Same person again | After 90 days |
| New account | No contacts for 24 hours |
| Reports | 10 per day |

These limits mean little while one address can create 100 unverified accounts an hour. Email verification is the real control. It needs an email service, which the owner has not approved. Until then, a setting that `check` refuses in production may skip it for local and sample use.

## 3. PROPOSAL: guest isolation

| Threat | Control |
|---|---|
| Guests read each other | A private copy of the sample per guest, with new ids and no shared accounts |
| Guests reach real people or rankings | `sandbox_id` on users and spaces. A trigger requires both to match for a membership. Every cross-space query filters on it. For public hosting, use a **separate database**. |
| Resource exhaustion | 20 new guests per hour per address (IPv6 by /64), 30 per minute overall, 200 live, 120 changes per 10 minutes each |
| Stale guests | 2 hours idle, 8 hours at most, checked on every request |
| Cleanup | No worker exists, so each new guest removes up to 5 expired copies (skipping locked ones). A CLI command clears the rest. |
| Session fixation | Keep issuing a new token on entry, reset and registration. Carry nothing into a real account. |
| A real session silently ended by the demo | Fact today. Ask first. |

A copy is roughly 550 rows (estimate, 64 people), so 200 guests are about 110,000 rows. Measure creation time; a smaller cast is the remedy. When full, answer `demo_full` and offer screenshots.

**Testable invariants**

- I1: every membership joins a user and a space with the same `sandbox_id`.
- I2: no contact, block, report, XP or notification row crosses sandboxes.
- I3: no real leaderboard or search returns a sandboxed user.
- I4: guests never create an event without a space; otherwise cleanup fails (1d).
- I5: after cleanup, no row anywhere refers to the sandbox, and all others are unchanged.
- I6: guest A gets 404 for every id belonging to guest B.

## 4. PROPOSAL: gamification and re-identification

| Risk | Control |
|---|---|
| Two accounts farm XP | Only sessions both sides confirmed. Two counted per pair per week. No XP for claimed levels, messages or free text. |
| XP rewards false "it happened" answers, which also raise levels | Same limits. Say that XP is not proof of skill. |
| Double awards | Unique `(user_id, source_type, source_id)`, saved with the completion |
| Community board reveals activity elsewhere | It counts only XP earned **in that space** |
| Board reveals when someone studies | Weekly totals, updated daily, no times |
| Small groups | No board under 5 participants. Never show how many are hidden or leave a gap in rank. |
| Pressure and shame | Never list people with zero. Never announce a lost streak. Streaks are private. |
| College board trusts an unchecked claim | Label it. Off by default, like global. |
| Opt-out | Takes effect at the next read; stored rankings must be filtered or deleted |
| City + department + language identifies someone | Per-field choice, public name, semester never public |

Notifications hold a type and an id, never text; delete them on leaving, blocking and account deletion. Avatars: presets only. Uploads bring photo metadata, moderation and pictures of minors. Curated links: reviewed list in the repository, `https`, `noopener noreferrer`, never fetched by the server.

## 5. PROPOSAL: migrations and contract

- One integrator owns `backend/migrations/versions/`, `docs/api/openapi.json`, the permission table and D-numbers. Lanes hand over models and wishes, not migration files.
- One straight line from `0005`; never edit `0001` to `0004`. New columns are nullable or have a default. No table is renamed or dropped.
- Going backwards must stop if a pair space exists, as `0004` stops for `unconfirmed`. Otherwise pairs would become groups without an organiser.
- Keep the current description as `openapi-phase4.json` and add a test: every old operation, response field and error code remains, and no request gains a required field. Regenerate the current file only with a history line and a decision.
- Add a second registry for person-level routes. A test must fail when any route is in neither registry.
- `erase()` and its search test must cover every new table.

## 6. Acceptance criteria

Layers: DB = database test, API, CON = concurrency, ENG = engine or benchmark, BR = browser, CI, MAN = person.

| # | Criterion | Layer |
|---|---|---|
| 1 | Benchmark output is byte-identical, and suggestions in a space without blocks are unchanged | ENG, API |
| 2 | Every existing backend test passes. Only the table count, permission rows and description change, each with a decision. | CI |
| 3 | The Phase 4 description is a subset of the new one | API |
| 4 | Migrations go up, down and up from empty; up with Phase 4 data keeps every row; down stops if a pair exists | DB |
| 5 | Every route is in one permission registry, and outsiders get 401 or 404 | API |
| 6 | A new or existing account is not discoverable; someone not opted in cannot search | API |
| 7 | Search and profile answers contain exactly the allowed fields; hidden ones appear in no answer, reason or error | API |
| 8 | Filtering by a hidden field gives the same answer as when it is empty | API |
| 9 | No discovery answer reveals free time, shared spaces, or user or membership ids | API |
| 10 | Opting out removes the person from the next search and closes pending contacts | API |
| 11 | Every limit in section 2 refuses the next attempt, and works across two server processes | API, CON |
| 12 | Two simultaneous accepts, or contacts crossing each other, make one pair | CON |
| 13 | Consent racing a block, opt-out or deletion never leaves a pair | CON |
| 14 | A pair refuses a third member, an organiser and an invite | DB, API |
| 15 | An outsider, including an organiser elsewhere, gets 404 for every pair route | API |
| 16 | The pair weekly total holds across pairs, and no double booking occurs across pairs and groups | CON |
| 17 | Block works in both directions in pairs and groups, cancels coming pair sessions and tells the other nothing | API, CON |
| 18 | Report evidence survives when the reported person leaves; only the operator reads it; suspension ends sessions | API |
| 19 | Members of one community learn nothing about another through search, boards, notifications or errors | API |
| 20 | Account deletion ends pairs and removes discovery, contacts, blocks, XP, streaks and notifications; a search of all tables finds no identity, except stated report evidence | API |
| 21 | Invariants I1 to I6 hold for every route, using two guests and one real account | DB, API |
| 22 | Guest limits, expiry, reset and `demo_full` work; the global limit holds under simultaneous entry | API, CON |
| 23 | Guest creation takes under 2 seconds at the 95th percentile with 200 live guests | API (timed) |
| 24 | Production refuses guests unless the approved setting is on and `check` passes | API |
| 25 | Repeated, retried or simultaneous confirmation awards XP once; the pair limit holds | CON |
| 26 | Unconfirmed, cancelled and not-held sessions give no XP | API |
| 27 | Streaks are right on 23 and 25 hour days, at local midnight and after changing time zone, with no second credit for one day | API (moved clock) |
| 28 | Leaderboard opt-out acts at the next read; groups under 5 show no board; no count of hidden people | API |
| 29 | A community board counts only that community's XP | API |
| 30 | Notifications and preset avatars hold no private text and no outside address | API, BR |
| 31 | Curated and meeting links are `https`, show their host and use `noopener`; other hosts are refused in pairs | API, BR |
| 32 | At 1534x729, 1440x900, 1366x768, 390x844 and 360x800: no sideways scrolling, nothing cut off, main action reachable | BR |
| 33 | At those sizes: no serious axe fault, full keyboard use, visible focus, reduced motion respected | BR |
| 34 | Consent, block, report, opt-out and deletion say plainly what will happen | BR, MAN |
| 35 | Two people who never met complete contact, consent, session, reflection and end in a browser | BR |
| 36 | The existing journeys pass with no network | BR, CI |
| 37 | A person outside the project tries to find hidden data and to reach other people as a guest | MAN |

## 7. Risks and owner decisions

| Risk | Level | Response |
|---|---|---|
| Adults contacting minors, with no age known | High | Default off, no text before consent, operator, blocking. Do not open to the public without legal advice. |
| Fake accounts | High | Email verification first |
| Nobody handles reports | High | Keep contact off until someone is named |
| Guest data mixes with real data | High | Separate database and database triggers |
| New routes escape isolation tests | Medium | Criterion 5, built first |
| Pair spaces appear in old screens or are skipped at deletion | Medium | Rule 3, criterion 20 |
| Points distort honest confirmation | Medium | Limits, private streaks |
| Free time can be inferred | Medium | Never used in discovery; empty in new pairs |

**The owner must decide**

1. Reverse "no public profiles" and "no points or streaks". *Both are explicit rejections.*
2. Pair spaces as the model. *Recommended.*
3. Public launch of worldwide contact. *Recommended: build and test it with sample people; keep it off for real accounts until email verification, an operator and advice on minors exist.*
4. Who handles reports, how fast, and how long evidence is kept. *Suggested: 3 days; 90 days after closing.*
5. Community leaderboard: on with opt-out, or opt-in. *Recommended: opt-in everywhere, because users may be minors. If opt-out is kept, use it only inside a community and give notice first. College and global stay opt-in.*
6. Show city and institution at all in the first version. *Recommended: country and languages first.*
7. Guest demo in its own deployment and database. *Recommended.*
8. Preset avatars only. *Recommended.*
