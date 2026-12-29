# D. Frontend, onboarding and guest demo

Read at `30e9974`, branch `design/peerloom-v2`. No test suite, server or browser was run. `src/` means `frontend/src/`, `a/` means `frontend/concepts/a/`.

# PART 1. VERIFIED FACTS

## 1.1 Existing screens

Hash routes; `S` = `#/space/<id>`. Routing: `src/app.tsx:110-149`, `src/workspace.tsx:302-346`. API paths under `S` are shortened to `…`. Every data page also has loading, error and "try again" from `Show` (`src/ui.tsx:40`). "22 screens" in the evidence also counts dialogs, menu and the error page.

| Screen | Route | API | Own states | File |
| --- | --- | --- | --- | --- |
| Landing | `#/` | `POST /auth/demo` | none (static loom) | landing.tsx:101 |
| How it works | `#/how-it-works` | none | none | how.tsx:11 |
| Sign in / Register | `#/sign-in`, `#/register` | `/auth/sign-in`, `/auth/register`, `/auth/demo` | field errors, input kept | entry.tsx:9 |
| Spaces / Join | `#/`, `#/join/<code>` | `GET,POST /spaces`, `/invites/accept` | none yet, one space opens itself | spaces.tsx:11 |
| Home | `S` | requests, sessions ×2, skills, goals, availability, suggestions, waiting | to answer, to confirm, set-up steps, nothing planned, gap | home.tsx:32 |
| Find | `S/find[/skill]` | `…/suggestions`, `/graph`, `/sessions/open`, seats | no skills, no times, gap with reason, related | discover.tsx:23 |
| Ask / Swap (forms) | in Find and Person | `…/requests`, `…/swaps` | refusals by code | asking.tsx:63,99 |
| Person | `S/people/<id>` | member, suggestions, graph/path, sessions; roles, removal | no link, none yet, former member | person.tsx:34 |
| People | `S/people` | members (all pages), leave | no name found, last organiser | people.tsx:9 |
| Connections | `S/connections` | graph by lens, path, what-if | empty text for each lens | connections.tsx:31 |
| Requests | `S/requests` | list; accept, decline, withdraw, counter | 5 statuses, two empties | requests.tsx:38 |
| Sessions | `S/sessions` | upcoming, past | none, to confirm, settled | sessions.tsx:55 |
| Session | `S/sessions/<id>` | session, patch, cancel with preview, keep, reflections, replacements | 5 statuses, conflict, half-swap | sessions.tsx:140 |
| Skills and time | `S/profile` | skills, goals, availability, weekly limit | empties, reach preview | profile.tsx:31, week.tsx:49 |
| Organise | `S/organise` | name, skills, invites, gaps, unanswered | four empties | organise.tsx:6 |
| Account | `#/account` | `/me`, password, email, sign out others, delete | sample account refused | account.tsx:22 |

**Concept A** has four pages only: landing, home, find, schedule. The three signed-in ones use the real API (`concepts/data.tsx:36-79`). Limits to fix: at most 20 suggestions (`data.tsx:51`), no filter in A's list (`a/find.tsx:192`), day marks only for shared time, never existing bookings, and routes fixed to `#/a/…`.

## 1.2 Reuse or redraw

| Keep unchanged | Keep the logic, replace the markup | Discard |
| --- | --- | --- |
| `api.ts`, `types.ts` (only add fields), `icons.tsx` | `ui.tsx`: keep `useLoad`, `useAction`, `Form`, `Confirm`, `say`, `When`; restyle | `loom.tsx`, `weave.tsx` (swatch, thread) |
| `useWaiting` (workspace.tsx:247), router and title in `app.tsx` | `reasons.tsx` (words stay), `week.tsx` (`change()` stays), `asking.tsx` (`nextShared`, `sameClock`) | all of `styles/` (2,843 lines) |
| `concepts/time.ts`, `data.tsx:facts()` | `requests.tsx:group`, state logic of `sessions`, `home` `First` and `SetUp` | Podkova and Atkinson fonts |
| Playwright set-up, movable clock (`backend/tests/browser_server.py`) | `graph.tsx` layout (Connections) | Concept B after its two views are redrawn |

**Tests:** 22 `test()` blocks in three files. They mostly use roles and labels, so they survive redrawing if **wording and accessible names stay**. Only 11 lines use a CSS class; the central ones are `header.side` and `.side-of` in `tests/people.ts:26,50`. The loom and graph checks (`quality.spec.ts:317-385`) need rewriting.

## 1.3 Today's demo

| Question | Answer |
| --- | --- |
| Which account? | Always the first active member by email: Asha; or the first organiser: Olu (`accounts/service.py:60-73`) |
| Shared? | **Yes, by every visitor.** Each gets a new sign-in to the same person. The code says so: "Several visitors can share one" (`accounts/lifecycle.py:56`) |
| Effect of a write | Real and visible to all: free text in requests, notes, meeting links. A second visitor asking the same person for the same skill gets `already_asked` (`sessions/asking.py:242`). An organiser visitor can rename the space or remove members; if "Asha" leaves, the next visitor becomes someone else. |
| Refused | Changing or deleting the account, own spaces, other spaces (`accounts/service.py:141,161-168`) |
| Reset | Only on container start or `python -m app.cli sample` (`compose.yaml:24-27`). It deletes all sample users, so visitors are signed out (`seeds/sample.py:214-219`). |
| Expiry | None for data; sign-in 14 days (`settings.py:18`) |
| Limit | 100 entries per address in 15 minutes (`ratelimit.py:33`) |
| Reply | Nobody answers for the invented people, unless the visitor also opens Olu |
| **Public hosting** | **Impossible today:** production refuses demo mode (`settings.py:46`), sample loading (`cli.py:54`) and sample rows (`readiness.py:52`) |

**Sample size, counted by running the generator in memory:** 64 people, 221 skill rows, 39 goals, 186 free-time rows. With 64 users, 64 memberships and 1 space: **575 rows**. All in `Asia/Kolkata`; no languages, activity or sessions.

**Accounts already work with no skill.** Registration needs name, email and password; skills are optional, and Find explains the next step (`discover.tsx:101`).

---

# PART 2. PROPOSALS

## 2.1 Final screens

17 full screens, plus overlays. "New" API names are placeholders for the backend packages.

| # | Screen | Route | Contains (what is merged, and why) | API | Special states | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Landing | `#/` | A's crowd, reasons, guest button | existing | signed in | S (built) |
| 2 | How it works | `#/how-it-works` | Ranking, privacy, XP rules, benchmark | existing | – | S |
| 3 | Sign in / Register | `#/sign-in`, `#/register` | One screen, two forms | existing | errors, invite kept | S |
| 4 | **Guest entry** | `#/demo` | Six scenarios, autofill, edit, enter. One screen: choosing and editing are one decision. | **new** guest | full, limit, expired | M |
| 5 | **Onboarding** | `#/welcome/<step>` | Section 2.3 | existing + **new** academic, language fields | skip, resume | L |
| 6 | Home | `S` | Next session, one question, helpers, small streak. **Notifications live here and in the bell**, because each needs an action. | existing + **new** progress | new, quiet, busy | M (built in part) |
| 7 | Discover | `S/find` | Scope (my communities, nearby, global), filters, **Picture / Table**, open seats. One result set, two views. | existing + **new** scopes, filters | no skill, gap, no result, >20 people | L |
| 8 | Person | `S/people/<id>` | Facts, why, **shared path**, shared resources, history, organiser actions | existing + **new** fields | former, private, blocked | M |
| 9 | Agree a time | `S/ask/<id>` | **Month / Week** (B), learn, swap, study together, both time zones | existing + **new** peer session | no shared time, clash, sent | M (built in part) |
| 10 | Sessions | `S/sessions` | **Requests + upcoming + past**, as list or week calendar. Requests become sessions, so one place. | existing | expired, to confirm, cancelled | M |
| 11 | Session | `S/sessions/<id>` | Link, plan, notes, resources, confirmation, cancel, replacements | existing + **new** resources | all 5 statuses, conflict | L |
| 12 | Connections | `S/connections` | Three lenses, chain, what-if, as picture or list | existing | empty for each lens | M |
| 13 | **Resources** | `S/resources[/skill]` | Learning steps for a skill, links, "shared with me" | **new** | none for this skill | M |
| 14 | **Progress** | `S/progress` | Activity calendar, streak, XP, achievements, opt-in leaderboard as last section | **new** | new, not joined | L |
| 15 | My profile | `S/profile` | Academic, skills, goals, languages, week, avatar; "seen by" beside every field | existing + **new** | empty parts, reach preview | L |
| 16 | Community | `S/community` | **People + organiser tools as tabs** (tools only for organisers), leave | existing | sole organiser, no invites | M |
| 17 | Settings | `#/settings/<part>` | Account, **privacy**, notifications, devices, deletion | existing + **new** privacy | guest, wrong password | M |

Overlays: community switcher (create, join by code; full page only with no community), notification panel, confirm dialog, person sheet on phones, menu, error page. Old addresses `requests`, `people`, `organise` redirect.

**Routes stay under one space** for the member's community. Global discovery needs a decision on which space owns a session between strangers; the frontend must not assume one.

**Desktop (A's top bar):** logo and community switcher · Home · Discover · Sessions (count) · Connections · Progress · bell · portrait menu (Profile, Resources, Community, Settings, Sign out).
**Phone (A's floating bar):** Home · Discover · Sessions · Progress · Me. "Me" opens the rest. Bell at the top.

## 2.2 States every screen needs

Loading (layout stays still), empty with one next step, failed with retry, offline, field refused, changed meanwhile, no longer possible, not allowed, long names, one person, more than 20 people. A's picture shows the first 20 in order, says "20 of N", and offers the table.

## 2.3 Onboarding

Only the account is required. Each step saves on its own, has "Skip", and can be resumed from Home.

| Step | Fields | Required | Default | Afterwards the person can |
| --- | --- | --- | --- | --- |
| 0 Account | name, email, password | **yes** | time zone from browser | browse open sessions and resources |
| 1 Where you are | community code, create, or "not now" | no | invite link | see members |
| 2 What you want to learn | skill, level now, target | no | **New to it → Basics** | see suggestions with reasons, **send a request** |
| 3 When you are free | painted week, or "evenings", "weekends" | no | empty, never guessed | see shared times |
| 4 How you learn | languages, one-to-one or small group, online | no | browser language *suggested*, not saved | filter by language |
| 5 About your studies | field, level of study, institution, country | no | hidden from others until chosen | scope "nearby" |
| 6 What you can teach | skill, level | no | **"Nothing yet, and that is fine"** | be found, swap |
| 7 Portrait, visibility | initials or a drawing | no | initials, community only | finish |

Order matters: benefit appears after step 2, and teaching comes last so it never reads as a requirement. **No skill at all?** "I don't know where to start" lists beginner paths (for example Python, Git), each adding one learning skill at level 0. The API already accepts this. "Not now" in step 1 needs a backend answer, because all discovery today sits inside a space.

## 2.4 Guest

### Path to a request: four presses, target under 60 seconds

1. Landing: **Try it now** (no form) → `#/demo`, one scenario already filled in.
2. **Enter as Tara** → a private club is made, Home names the best partner.
3. **Find a time with Chen** → first shared time already chosen.
4. **Ask Chen** → sent.

Then a button marked **"Demo: let Chen answer"** runs the real accept rule as Chen. It must be labelled as simulated. One past session, already confirmed by the invented partner, is seeded for the guest to confirm, so Progress shows real rules without moving the clock.

### Six scenarios

Profiles and names are fictional. Times are local. **Checked against the real engine, in memory:** each variant's named partner was correct in all 52 weeks of a year, with three random guest identifiers each time; scenarios 1–4 and 6 also in four time zones. For 1, 2, 3 and 5 the partner was ranked first. For 4 and 6 the check was only that the need and shared time exist.

| Scenario | Profile A | Must match, and why | Variant B |
| --- | --- | --- | --- |
| 1 Absolute beginner | **Tara**, first-year, no skills to teach. Python, new → working. Goal "Write my first program". Mon, Tue, Thu 19:00–20:30 | **Chen**: Python advanced, goal, all three evenings | JavaScript, new → basics, Wed 9–11, Sun 10–12 → **Jia** |
| 2 Seeks a mentor | **Ishaan**, third-year. Algorithms, working → advanced; teaches Git, basics. Goal "Prepare for interviews". Wed 18:30–21:00, Sat 17–18 | **Chen**, then Ibrahim: both advanced; Chen shares more time | Statistics, working → advanced; teaches Testing 1; Sat 19–21 → **Zain** |
| 3 Reciprocal | **Meera**. Teaches Python, working; wants SQL, new → working, as a goal. Wed 10–12, Sat 18–20 | **Carlos**: teaches SQL, wants Python, free Wed 10–12 | Teaches React 2, wants Linear algebra; Fri 14–17 → **Jamal** |
| 4 Two beginners | **Kai**. Machine learning, new → basics, as a goal. Wed 18:30–20:30, Sun 16–18 | **Yara**: also new to it, same target, free at both times | React, new → working, Thu 18–20 → **Nadia** |
| 5 International | **Noah**, Toronto. Teaches Python 2; wants React, basics → advanced, as a goal. Tue 12–14, Sat 9–12 | **Lukas** (new, Berlin): React advanced, wants Python; Tue and Sat overlap | London; teaches Machine learning 2, wants REST APIs 1 → 3; Sat 11–16 → **Thiago** (new, São Paulo) |
| 6 Experienced helper | **Elena**. Teaches Java and Python, advanced; learns nothing. Wed 18–20, Sat 16–19 | **Ibrahim** asks for Java, Sat 16–19. Seven people want Java and nobody teaches it. | Teaches Testing 3; Sat 18–20 → **Mira** |

**Gaps this exposes:**
- **4 does not work today.** The engine needs a teacher at a higher level (`engine/model.py:can_teach`), and requests need someone who teaches. It needs the peer-study rule; until then it shows Isha and Tomas as teachers.
- **6 has no suggestions today** (learning list is empty). Discover must open on "People I can help", and a waiting request is seeded.
- **5 needs invented people abroad.** Checked cast: Lukas (React 3; wants Python 0→2; Tue 17–20, Sat 14–18, Berlin); Thiago (JavaScript 3, REST APIs 3; wants Machine learning 1→2; Wed 18–21, Sat 9–12, São Paulo). Also tried: Naledi (Python 2, Git 3, Johannesburg) and Haruto (Machine learning 3, Tokyo). Load these only in scenario 5, to keep other results stable. Languages are extra data.
- **Avoid ties.** Equal scores are settled by identifiers (`engine/suggest.py`), which differ per guest. Shared time must therefore separate the top two, as above. Add a test that asserts this table.

### Autofill

- The server owns the scenarios: `GET /demo/profile?scenario=&variant=` returns a normal profile. **Regenerate** is `variant + 1`, chosen by a fixed seed: it changes name, portrait and wording, and alternates A and B. The number is in the address, so a demo can be repeated.
- Everything can be edited before entering. After an edit, say "Your changes may lead to other people".
- `POST /auth/guest` validates with the same rules as real profiles. **Reset** deletes this guest's club and makes the same one again.
- Outside scenario 5, load the invented week in the visitor's own time zone. Otherwise an Indian evening appears as morning in America.

### Isolation

| | **Private copy per guest** | Transaction overlay | Browser only |
| --- | --- | --- | --- |
| Speed to enter | One bulk insert of ~600 rows; target under 500 ms, **to be measured** | Instant | Instant |
| Database | ~0.2–0.3 MB each (estimate) | None, but one open connection and transaction per visitor | None |
| Cleanup | Delete one space and its users | Automatic, also on any lost connection | Automatic |
| Real logic | **All**: constraints, permissions, ranking | Cannot last across requests, workers or restarts | None; ranking and booking rules would be rewritten in TypeScript |
| Separation | By the existing space checks | Strong but fragile | Complete |

**Recommend the private copy.** Details that matter:

- **Rows:** 575 sample + ~10 profile + ~15 seeded activity ≈ **600** (about +15 with cast). Reading suggestions adds up to one row per person shown. 200 guests ≈ 120,000 rows, roughly 40–60 MB.
- **Copy users too.** Double-booking is prevented per *user* across all spaces (`sessions/models.py`, `ex_bookings_no_overlap`), so shared invented users would let guests block each other.
- Today's loader flushes per person. Use one bulk insert, with identifiers derived from the guest space.
- Mark copies `is_sample`: account limits and the history-deletion exception already depend on it (`0001_foundation.py:18-30`). Never record guest events without a space, because those cannot be deleted.
- **Migration:** `spaces.expires_at`. `/auth/demo` must select the original space by its identifier. Reloading the sample currently deletes *every* sample space, guests included.
- **Expiry:** 24 hours, sign-in the same. No worker exists, so each new guest deletes a few expired copies, and a CLI command does the rest. Cap 200 live guests; suggest 10 per address per hour. Behind a proxy the real address must be configured, or all visitors share one limit.
- Guests never appear in global discovery or leaderboards, and never see real members.
- **Hosting:** a separate demo deployment and database, with secure cookies. Do not simply relax the production check.

## 2.5 Portraits

Initials on one of four grounds by default. In Profile a member may pick from the 24 Open Peeps drawings (CC0, 270 kB in total, load only what is shown). Store a short key such as `peeps-07`; no uploads. Keep the 24 Notionists drawings out: two styles weaken A.

| Risk | Rule |
| --- | --- |
| A drawing implies skin, faith, gender or age | Never assign, suggest or preselect; neutral labels ("Drawing 7"); initials equally prominent |
| 24 do not represent everyone | Say they are drawings; add plain shapes later |
| Two members choose the same | Name always beside it; never identify by portrait alone |
| Invented people look real | "Sample" label stays on every guest page |
| A looks empty with initials only | Test the picture with 20 initials before building the rest |

This replaces "no profile pictures" (D68, already ended by D71, and "Not available" in the backend map), so it needs a recorded decision.

## 2.6 Component sources

Copy source, pin versions, no install scripts (D73).

| Need | Source |
| --- | --- |
| Month calendar, toggle, sheet | In use: DayPicker, Radix. Keep. |
| Portrait menu, community switcher, notification panel | shadcn/ui dropdown and popover (Radix) |
| Skill search in ~40+ items, languages, country | shadcn/ui combobox (`cmdk`); Origin UI for multi-select tags |
| Tabs, tooltip in tables | shadcn/ui (Radix) |
| Activity calendar, level ladder, week | **Own code**: small, and a table for screen readers is needed |
| Headline | React Bits Rotating Text, in use. MIT + Commons Clause: fine in the product, not to be resold as a component. |
| 21st.dev | Reference only: its installer needs an account |

No other React Bits effects, chart library or GSAP. Licences of newly copied parts were not checked here.

## 2.7 Work packages

F0 first and alone. F1–F6 then run together; each owns its files, its stylesheet and its test file.

| Package | Owns | Needs | Size |
| --- | --- | --- | --- |
| **F0 Foundation** | `app`, `workspace`, `ui`, `api`, `types`, `icons`, `portrait`, `styles/base`, `tests/people.ts`; tokens, navigation, **empty route files for all screens** | approval | M |
| F1 Public and guest | `landing`, `how`, `entry`, `demo` | guest API | M |
| F2 Onboarding and profile | `welcome`, `profile`, `week` | profile fields | L |
| F3 Discovery | `find`, `picture`, `table`, `person`, `connections`, `reasons` | scopes, peer rule | L |
| F4 Scheduling and sessions | `ask`, `calendar`, `sessions`, `session`, `requests` | peer session, resources | L |
| F5 Home, progress, resources | `home`, `progress`, `resources`, `bell` | XP, resources | L |
| F6 Community and settings | `community`, `organise`, `spaces`, `settings` | privacy fields | M |
| F7 Integration | removes `concepts/`, old styles and fonts; full checks and critique | F1–F6 | M |

Rules: only F0's owner changes shared files; new types come from the agreed `openapi.json`; no invented responses in the product. F3 owns `reasons` and exports it to F1, F4 and F5. F1, F3, F4 and F6 can start on existing endpoints before new ones land.

**Accept when:** the existing journeys pass at 360, 768 and 1280 px; axe has no serious fault; a new person with no skill can send a request; two guests cannot see each other; the scenario table passes as a test; the owner accepts by looking.

## 2.8 Owner decisions

1. A private copy per guest with a 24-hour life, and a **separate public demo deployment**?
2. A clearly marked simulated answer from invented people?
3. Optional drawn portraits for real members, initials by default?
4. Peer study without a teacher (scenario 4)? It changes the matching and session rules.
5. Requests merged into Sessions, and People plus Organise into Community?
