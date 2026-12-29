# C. Sessions, remote collaboration, resources, gamification

Branch `design/peerloom-v2`. Read-only; no tests run (test names are cited, not results).

## 1. VERIFIED FACTS

### 1.1 Sessions (paths under `backend/app/`)
| Area | What exists | Where |
|---|---|---|
| Tables | `requests`, `swaps`, `sessions`, `seats`, `bookings`, `reflections` | `sessions/models.py:39-211`, migration `0003` |
| States | `confirmed` → `completed`/`cancelled`/`not_held`/`unconfirmed`; final | models.py:28-31; D61 |
| Endpoints | `GET/PATCH …/sessions[/{id}]`, `…/open`, `…/seats`, `…/cancellation-preview`, `…/cancel`, `…/keep`, `…/reflections`, `…/waiting` | `sessions/routes.py:264-373` |
| Meeting link | Free text the **teacher** pastes (`PATCH`). Starts `https://`, length ≥12, ≤500, printable ASCII, no spaces; DB check `LIKE 'https://%'`. **No host allow-list. No generation.** | `sessions/schemas.py:18-52`; models.py:126; service.py:399 |
| Who sees it | Teacher, and learners with an `active` or `released` seat (so also after cancellation), from the moment it is set; a learner who gave up the seat loses access. Open-seat lists omit it. | service.py:116-124; routes.py:284-303 |
| Link display | New tab, `rel="noreferrer noopener"`, hostname shown | `frontend/src/sessions.tsx:289-298` |
| Agenda, notes | Shared, ≤2000 chars; any participant edits while `confirmed`/`completed`; version-checked | schemas.py:170-181; service.py:392-405 |
| Confirmation | `happened` per participant after `ends_at`. Completed = teacher true + ≥1 learner true. `not_held` = teacher false + all remaining learners false. Unsettled 14 days → `unconfirmed` (stored lazily) | service.py:494-543, 70-97 |
| Reflection | `happened`, private `note`, learner `new_level`. Others see only who said yes/no | models.py:201-211; routes.py:120-122 |
| Disagreement | `answers_conflict`; stays `confirmed`. After completion nobody can change their own yes/no, **but another learner answering late can still say "no"** | routes.py:121; service.py:517-521 |
| Progress | No progress table. Completion alone never changes a level; a learner's own `new_level` can raise it on a completed session (D53) | `profiles/service.py:127-150`; `tests/test_settling.py:137` |
| History | `events` (append-only by trigger) holds types and ids, no content | `events/models.py`; migration 0001 |

Tests: `test_sessions.py` (every action in every state :75, what answers decide :133, link must be https :288, set/remove :294, leaving :424), `test_settling.py` (:38-:161), `test_permissions.py:111`, `test_security.py:193-231`.

Note on the standing decision "completing a session never raises a declared level": true for completion itself; the learner's explicit `new_level` does raise it.

### 1.2 Account deletion and leaving
- `lifecycle.erase` replaces name ("Former member") and email, clears password and time zone, deletes sign-ins; the `users` row stays (`accounts/lifecycle.py`, D63).
- Leaving cancels coming sessions the person teaches, gives up seats, nulls their private reflection notes (service.py:582-595). `happened`/`new_level` rows stay.
- **Agenda, shared notes and `meeting_link` on past or cancelled sessions stay.** A personal room URL can identify a deleted person. I found no test of the link after deletion.
- Tests: `test_lifecycle.py:260-470`.

### 1.3 Original app (`skill-sync/`)
- **Jitsi as wired:** `pages/Dashboard.jsx:449-451` opens `https://meet.jit.si/SkillSync-${match.id}` in a new tab. The id is the *other* user's, so the room is guessable and shared by everyone matched with them.
- **Embed code is not imported:** `components/Dashboard/MatchCard.jsx` (loads `external_api.js`, modal, new-tab fallback) and `components/JitsiMeeting.jsx`.
- **YouTube:** hard-coded `YOUTUBE_DB` (`server/server.py:42-79`), 9 skills × beginner/"expert" `youtu.be` links; "expert" if the other person is >20 points higher; UI button "Recommended Content". Not checked for validity. `server/users.json` also holds `youtube.com/results?search_query=` links.
- **Points/streaks:** no streak or XP code found. "Points" is the match score; badges Learner/Specialist/Guru derive from self-levels (`server.py:491-503`). Screenshots' streaks are not in the code (`docs/ORIGINAL_PROTOTYPE.md:119`).

### 1.4 Constraints that affect the proposals
- Roadmap §12 **rejects** "Points, credits and streaks" and built-in chat/video. Gamification needs an explicit owner reversal.
- **Two absolute beginners cannot book a session together:** a teacher needs level ≥1 (`ck` on `member_skills`) and suggestions require a helper above the learner.
- The skill list has no "programming fundamentals" (`backend/seeds/skills.py`).

## 2. PROPOSALS

### 2.1 Remote collaboration (smallest change)
- Teacher button **"Create a Jitsi link"**: `https://meet.jit.si/peerloom-` + 128 random bits, saved through the existing `PATCH`. **Zero backend change** using `crypto.getRandomValues`. If it must be server-made: `POST …/sessions/{id}/meeting-link {version}` using `secrets.token_urlsafe(16)`, no API call.
- Never derive the room from names or ids. Do not embed (keeps local demo offline and CSP unchanged). Keep "paste your own link" for Meet/Zoom/Teams etc.
- Text beside it: "Whoever starts the room must sign in to meet.jit.si (Google, GitHub or Facebook). Anyone with the link can ask to join." Sign-in rule since Aug 2023: [Jitsi blog](https://jitsi.org/blog/authentication-on-meet-jit-si/) (seen via search; direct fetch blocked). Jitsi's [iframe page](https://jitsi.org/iframe) says meet.jit.si embedding is for testing, not production (search summary).
- Sample/guest space: show the link as a demo, needs internet; do not let shared sample accounts save arbitrary URLs if hosted publicly (phishing).
- Owner choice: also clear `meeting_link` on a deleted teacher's sessions (amends D63).

### 2.2 Curated resources
**Tables** (seeded from a file in Git; no user-submitted URLs in v1):
- `resources(id, url https, title, publisher, kind: docs|course|tutorial|interactive|book|video, skill_id, level: beginner|intermediate|advanced, language BCP-47, checked_on date null, active)`, unique `(url, skill_id, level)`.
- `saved_resources(user_id, resource_id)` unique; `session_resources(session_id, resource_id, added_by)` unique, participants only, max ~10.
- `path_steps(path, position, title, resource_id null, pair_exercise text)`.

**Verification:** `cli check-links`, run by hand or an opt-in CI job: one HTTP request per URL, status and redirect host only; a person checks title and publisher; writes `checked_on`. Never at request time, never in the offline tests (those check https, uniqueness, fields). Show "Checked <date>" or "Not checked". No watched/completed claims.

**Search fallback**, built in the browser and labelled "Web search, not reviewed": `https://www.youtube.com/results?search_query=<encoded "skill level tutorial">`. Only the skill and level go in the query. (Pattern appears in `server/users.json`; not re-checked live.)

**Candidates.** Page fetches were blocked (proxy/DNS: docs.python.org, developer.mozilla.org, cs50.harvard.edu, youtube.com, jitsi.org). **S** = URL appeared in a web search result, page not opened. **None is fully verified**; run the link check and a human review before seeding.

| Skill | Level | Lang | Title / publisher | URL | Status |
|---|---|---|---|---|---|
| Python | B | en | CS50's Introduction to Programming with Python / Harvard | https://cs50.harvard.edu/python | S |
| Python | I | en | Python track / Exercism | https://exercism.org/tracks/python | S |
| Python | A | en | Descriptor Guide / Python docs | https://docs.python.org/3.15/howto/descriptor.html | S |
| Python | I | es | El tutorial de Python / Python docs | https://docs.python.org/es/3/tutorial/ | S |
| Python | I | ja | Python チュートリアル / Python docs | https://docs.python.org/ja/3/tutorial/ | S |
| Python | B | hi | Python Tutorials For Absolute Beginners In Hindi / CodeWithHarry (channel not confirmed) | https://www.youtube.com/playlist?list=PLu0W_9lII9agICnT8t4iYVSZ3eykIAOME | S |
| JavaScript | B | en | The Modern JavaScript Tutorial / javascript.info | https://javascript.info/ | S |
| JavaScript | I | en | Closures / MDN | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Closures | S |
| JavaScript | A | en | JavaScript execution model / MDN | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop | S |
| JavaScript | B | fr | Guide: Introduction / MDN | https://developer.mozilla.org/fr-FR/docs/Web/JavaScript/Guide/Introduction | S |
| JavaScript | A | fr | Gestion de la concurrence et boucle des événements / MDN | https://developer.mozilla.org/fr/docs/Web/JavaScript/Concurrence_et_boucle_des_%C3%A9v%C3%A9nements | S |
| Java | B | en | Java Programming MOOC / Univ. of Helsinki (**legacy, unmaintained**) | https://java-programming.mooc.fi/ | S |
| Java | I | en | Storing Data Using the Collections Framework / dev.java | https://dev.java/learn/api/collections-framework/intro/ | S |
| Java | A | en | Virtual Threads / dev.java | https://dev.java/learn/api/virtual-threads/ | S |
| C++ | B | en | Learn C++ / learncpp.com | https://www.learncpp.com/ | S |
| C++ | I | en | C++ documentation / Microsoft Learn (title to confirm) | https://learn.microsoft.com/cpp/cpp | S |
| C++ | A | en | C++ Core Guidelines / Standard C++ Foundation | https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines | S |
| SQL | B | en | SQLBolt | https://sqlbolt.com/ | S |
| SQL | I | en | 3.5 Window Functions / PostgreSQL docs | https://www.postgresql.org/docs/current/tutorial-window.html | S |
| SQL | A | en | Use The Index, Luke | https://use-the-index-luke.com/ | S |
| Git | B | en | Pro Git / git-scm.com | https://git-scm.com/book/en/v2 | S |
| Git | B | es | Pro Git (Español) / git-scm.com | https://git-scm.com/book/es/v2 | S |
| Git | I | en | Basic Branching and Merging / Pro Git | https://git-scm.com/book/en/v2/Git-Branching-Basic-Branching-and-Merging | S |
| Git | A | en | Plumbing and Porcelain / Pro Git | https://git-scm.com/book/en/v2/Git-Internals-Plumbing-and-Porcelain | S |
| React | B | en | Quick Start / react.dev | https://react.dev/learn | S |
| React | B | es | Inicio rápido / es.react.dev | https://es.react.dev/learn | S |
| React | I | en | Thinking in React / react.dev | https://react.dev/learn/thinking-in-react | S |
| React | A | en | Escape Hatches / react.dev | https://react.dev/learn/escape-hatches | S |
| Algorithms | B | en | Week 3 Algorithms, CS50x / Harvard | https://cs50.harvard.edu/x/weeks/3/ | S |
| Algorithms | I | en | Algorithms, 4th Edition / Sedgewick & Wayne | https://algs4.cs.princeton.edu/home/ | S |
| Algorithms | A | en | 6.006 Fall 2011 syllabus / MIT OCW | https://ocw.mit.edu/courses/electrical-engineering-and-computer-science/6-006-introduction-to-algorithms-fall-2011/syllabus/ | S |

**Shared path "Python from zero, together"** (exercise text is new, ours):
| Step | Resource | Pair exercise (swap who types) |
|---|---|---|
| 1 Fundamentals | CS50P (above) | Run a program that greets you both; each explains one line |
| 2 Variables and types | CS50P; Python Tutorial §3 https://docs.python.org/3/tutorial/ (S; assumes some programming) | Predict `type()` of five values, then check |
| 3 Conditions and loops | Python Tutorial §4 (same URL) | Number guessing game with fixed secret |
| 4 Functions | CS50P; Tutorial §4 | Turn step 3 into two functions; partner calls them |
| 5 Exercises | Exercism Python track | Solve one alone, then review each other's |

Needs a **"study together" session with no teacher** (owner decision; small version: a `kind` column on `sessions`, both seats as learners, excluded from teaching rank). Without it the path is solo, or needs a level-1 helper.

### 2.3 Gamification
One new table: `xp_events(id, user_id, space_id null, session_id null, kind, points, unique_key UNIQUE, activity_date, time_zone, created_at)`. Append-only in application code (account deletion may delete). Totals, levels, streaks, achievements are derived. Plus column `memberships.leaderboard_opt_in` (default false). Awards happen inside the `reflect` transaction; no scheduler.

**XP**
| Event | XP | Unique key | Conditions |
|---|---|---|---|
| Completed session, learner | 20 | `s:{session}:{user}:learn` | Own `happened=true`; answered ≤14 days after end; ≥30 min |
| Completed session, teacher | 30, once however many learners | `s:{session}:{user}:teach` | Same; ≥1 confirming learner within pair limit |
| Self-logged practice ("I practised", ≥15 min) | 5 | `p:{user}:{date}` | Today or yesterday; never on leaderboards |
| Achievement | 0 | `a:{user}:{code}` | Below |

Nothing for requests, messages, notes, saved or opened links, or level changes.

**Caps:** session XP counts for ≤2 learning and ≤2 teaching sessions per local day; total ≤100/day and ≤300/week (Mon–Sun). An over-cap event is written with 0 points, so it still counts for activity.

**Anti-collusion:** per unordered pair, XP for at most 2 sessions in any rolling 7 days and 6 in 28 days (whoever teaches). Computed from `seats`; no partner stored. Limit: this cannot detect one person with two accounts, or invented meetings. State that XP is self-reported.

**Activity day:** a local date with a completed session the user confirmed (date of session *start*) or a practice log.

**Streak**
- `activity_date` is fixed when written, using the account's time zone then; changing zone never rewrites history.
- "Today" uses the current zone. Current streak counts back from the latest activity date if it is yesterday or later (so travelling west is harmless).
- **One grace day per Mon–Sun week**, automatic: bridges one missed day, adds nothing to the count. Two missed days in a row can be bridged only across a week boundary. This also covers skipping a date when flying east.
- DST: no effect (dates, not 24-hour periods).
- Late confirmation (≤14 days) restores the streak for the session's date. Practice cannot be backdated beyond yesterday.

**Levels** (call them "XP rank" so they are not read as skill level): 1:0, 2:50, 3:150, 4:300, 5:500, 6:800, 7:1200, 8:1700.

**Achievements** (once each, confirmed sessions only, pair limit applies): First lesson (1 as learner); First taught (1 as teacher); Both sides (≥1 each); Three partners (3 different people); Ten sessions (10 either role); Guide (5 taught); Four weeks (a session in each of 4 consecutive weeks); Range (3 different skills).

**Leaderboard**
- Per space; windows: this week and last 4 weeks, on the space's week (`clock.week_of`). No all-time.
- Session XP from that space only. Opt-in, off by default; only opted-in members can view; opt-out removes at once. Leaving a space clears it.
- Shown only with **≥5 opted-in members having >0 XP** in that window; else "Not enough people yet", with no names or counts.
- Ties share a rank (1, 1, 3), listed by name. Top 10 plus own rank; never a bottom list.
- Organisers get nothing extra.

**Disputes:** a confirmer cannot retract, so nobody's XP is taken because another learner later says "no". The person saying "no" gets none. `kind=reversal` with negative points (`r:{event}`) is reserved for an operator correction.

**Deletion:** delete the person's `xp_events` and opt-in; others keep theirs (session history remains as "Former member"). Extend the erase test.

### 2.4 Additive endpoints
| Endpoint | Access |
|---|---|
| (optional) `POST …/sessions/{id}/meeting-link` | Teacher, `version` |
| `GET …/resources?skill_id&level&language` | Member |
| `GET /me/resources`, `PUT/DELETE /me/resources/{id}` | Own |
| `GET`, `PUT/DELETE …/sessions/{id}/resources[/{rid}]` | Participant |
| `GET …/paths/{slug}` | Member |
| `GET /me/progress` (XP, rank, streak, achievements) | Own |
| `POST /me/practice` | Own, idempotent by date |
| `PUT …/me/leaderboard`, `GET …/leaderboard?window=week or 4weeks` | Member |

### 2.5 Dependencies and order
1. Owner decisions, then roadmap §12 amendment and D-entries.
2. Meeting-link button (independent; frontend only).
3. Migration `0005`: resources; seed after link check (needs network access for those hosts).
4. Migration `0006`: `xp_events`, opt-in; hook in `reflect`; backfill none (or seeded sample data only).
5. Frontend after contract; regenerate OpenAPI/types; new routes into the permission table (`test_permissions.py:200` fails otherwise).
6. Coordinate with guest isolation: sample/guest XP must be per-copy and never mix with real spaces.
