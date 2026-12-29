# A. Product and requirements reconciliation

Read-only; code and docs opened on `design/peerloom-v2`; nothing run. Paths are repo-relative. "Original" = `skill-sync/` (tag `legacy-v0`).

## 1. Original requirements
Sources: README revisions `git show e04a9a3:README.md` (first) and `c8a8411:README.md` (second), plus the code. Line numbers for README claims are omitted: cite by commit and section.

| # | Requirement (source) | Verdict | What the code does |
|---|---|---|---|
| O1 | Recommend study partners (README §1; `server/server.py:232-307`) | Partly | Top 3 from 30 random users. Always matches user id 1 (`Dashboard.jsx:18-19`, context has no id); the profile typed in is ignored |
| O2 | "Graph algorithms / Jaccard" (README) | Claimed only | Fixed points (`server.py:184-229`); `networkx` imported, unused (`:8`) |
| O3 | "AI-based insights" | Claimed only | No AI |
| O4 | Match percentage | Worked (misleading) | Points capped at 99, shown with % |
| O5 | Mentor/peer label | Worked | Gap ≥25 = Mentor (`server.py:204`) |
| O6 | Personalised roadmap, days to level up, milestones | Claimed only | Two constant plans (`server.py:296-302`); no `/roadmap` endpoint |
| O7 | YouTube (+"blogs") resources | Partly | Hard-coded dict of 2 videos × 9 skills (`server.py:30-67`), one link per match. No blogs, no curation UI; link validity not checked |
| O8 | Jitsi "Instant Sessions" (`Landing.jsx` cards) | Partly | Opens `meet.jit.si/SkillSync-<id>` in a new tab (`Dashboard.jsx:449-451`). The embedded-modal components (`components/Dashboard/MatchCard.jsx`, `JitsiMeeting.jsx`) are not imported anywhere |
| O9 | Profile: name, department (CSE/ISE/ECE/AIML), skills 0-100, interests (`Landing.jsx`, `Onboarding.jsx`) | Partly | localStorage only (`context/UserContext.jsx`); remove-skill button does nothing |
| O10 | Graph views (network/skill/combined) | Worked | Draws the top 3 only (`server.py:323-448`) |
| O11 | My Stats: counts, average, strongest, class comparison | Partly | About the sample user, not the visitor (`server.py:456-502`, `Stats.jsx`) |
| O12 | Badges (Guru/Specialist/Learner), "Level N" labels | Worked | Derived from the level number; not earned by activity |
| O13 | Streaks, recent sessions | Claimed/mock only | Static "3 Days" and a session list added in a2bafb8; streak removed in 1f3272b ("Removed streak"). `server.py` of 1f3272b had a random `streak` field |
| O14 | Export report | Mock only | Inert button in e057315, later gone |
| O15 | Teacher dashboard | Partly | Client-side `admin/admin123` (`Teacher.jsx:128`); "Sessions Today: 12" constant (`:384`); five invented healthy students; assignments not saved |
| O16 | "Track skill development" | Claimed only | Nothing persisted server-side |
| O17 | Docker "ready for deployment" | Partly | Runs dev servers |

**Never in the original** (searched history of `skill-sync/`): points/XP, leaderboard, spoken/preferred language, country/city, notifications, chat (only the Jitsi toolbar), accounts, guest/demo login. "Guest Mode" is a navbar link to `/` (`Navbar.jsx`), not a feature. Avatars existed only as unused DiceBear URLs in `data/seedData.js`. `server/users.json` and `data.py` are not read by the server. So XP, leaderboards, languages, location, global discovery and guest isolation are **new scope, not restorations**. Already corrected in `docs/PEERLOOM_ROADMAP.md:671-689` and `docs/ORIGINAL_PROTOTYPE.md`.

## 2. Feature coverage matrix
Abbrev: I implemented, P partial, A absent, D deferred, X deliberately excluded. `BE`=`backend/app`, `T`=`backend/tests`.

| Feature | Original | Peerloom | Evidence | Decision |
|---|---|---|---|---|
| Auth (email/password, sessions) | none | I | `BE/accounts/routes.py`; `users`, `user_sessions`; `POST /auth/*`; T/test_accounts, test_security | D15 |
| Password recovery, email check, Google sign-in | none | D (CLI reset only) | `BE/cli.py:61` | D15, roadmap:177, 589 |
| Account lifecycle / deletion | none | I | `BE/accounts/lifecycle.py`; `/me/password`, `/me/email`, `/me/delete`; T/test_lifecycle | D60, D63 |
| Sample demo, one click | none | P: two **shared** accounts; no per-visitor copy, autofill or in-app reset | `POST /auth/demo`; `service.find_demo_user`; `seeds/sample.py`; reload on container start `backend/compose.yaml:24-27`; T/test_sample | D16, D34 |
| Isolated guest | none | A | — | — |
| Name, time zone | name | I | `users` | — |
| Department, college, year, bio | dept | A | no column | — |
| Interests | yes | A (roadmap says interests break ties; no table) | roadmap:123, ~261 | — |
| Skills to teach/learn | one list | I | `member_skills`, `skills`, `…/me/skills`; T/test_profiles | — |
| Levels | 0-100 | I (0-3, self-reported) | `profiles/models.py` | D18, D53 |
| CS skill catalogue | 9 tech skills | P: broad list incl. design, media, spoken languages | `backend/seeds/skills.py:12-23` | D1 |
| Goals | none | I | `goals`, `…/me/goals` | D44 |
| Availability | none | I | `availability`, `…/me/availability` | D43, D54 |
| Matching: mentor (higher level) | yes | I, with reasons | `backend/engine/suggest.py`; `…/suggestions`; `recommendations`; T/engine, test_discovery | D38, D42, D47 |
| Matching: swap | none | I | `swaps`; `…/swaps`; T/test_requests | D4 |
| Matching: related skill / gap | none | I | `skill_links`; `engine/suggest.py:80-100` | D41 |
| Matching: same-level / beginner study partner | peer bonus | **X** (helper must be ≥1 level above) | `docs/RECOMMENDATION_ENGINE.md:28` | roadmap:249 |
| Graph + list view, path, what-if | graph only | I | `…/graph`, `/graph/path`, `/graph/what-if`; `engine/graph.py` | D8 |
| Spoken/preferred language | none | A | only skills named French, Hindi etc. | — |
| Country/city | none | A | only `time_zone` | — |
| Discovery scope beyond one space / public directory | none (one cohort) | **X** | every query space-scoped; T/test_permissions.py:200-270 | D-none; roadmap:40, 66, 123 |
| Spaces, invites, roles | none | I | `spaces`, `memberships`, `invites` | D30-D32, D36 |
| Organiser tools | teacher page | I (gaps, unanswered counts; no "at risk") | `BE/organiser/routes.py` | D10, roadmap:606 |
| Persistent connections (friends/follows) | random ids in users.json | A; graph shows requested/confirmed/completed state only | `…/graph` `connections` | — |
| Requests (accept/decline/counter/expiry) | none | I | `requests`; T/test_requests | D55 |
| Sessions, 1-3 seats, agenda/notes, completion, cancellation, replacements | none | I | `sessions`, `seats`, `bookings`, `reflections`; T/test_sessions, test_concurrency, test_booking_safety, test_replacements | D9, D49-D53, D56, D61 |
| Meeting link | auto Jitsi | P: teacher pastes any https link; no auto-room, no embed | `sessions.meeting_link` (`sessions/models.py:126`), `frontend/src/sessions.tsx:289` | roadmap:128, 603 |
| Built-in chat/video | Jitsi tab | X | — | roadmap:603 |
| Resources / YouTube | fixed links | A (dropped in rebuild; no decision records why) | no table/endpoint | — |
| Progress | fake stats | P: levels updated on completion, `completed` graph lens; no "My learning" page in the router (`frontend/src/workspace.tsx:310-340`) although roadmap:345 requires one | `reflections`, `…/graph?lens=completed` | D53 |
| Calendar (export / weekly view) | none | export D; week editor exists (`frontend/src/week.tsx`) | roadmap:128 | — |
| XP, streaks, achievements, leaderboard | mock streak; level badges | **X** (XP/streaks); achievements/leaderboard A | — | roadmap:605-606 |
| Notifications | none | P: count only (`GET …/waiting`); email D; nothing stored | See the sessions review | D64; roadmap:639 |
| Avatars / pictures | unused | X in product; CC0 portraits are fixtures in `frontend/concepts` only | v2 README "What is real" | D68 (ended by D71), PHASE_5:24 |
| Public hosting | none | X for now; demo mode refused in production | `BE/settings.py:43-49` | D14, D16 |

## 3. CONFLICTS between the new wishes and recorded decisions
**Each needs a new decision entry by the owner.** `docs/DECISION_LOG.md:9-12`: only the owner can approve scope changes; entries are replaced, never rewritten. Roadmap wins over other docs (D21).

| # | Existing text (file:line) | New wish it contradicts | Note / option |
|---|---|---|---|
| C1 | "**Peerloom is a learning network for one class, club or cohort.**" (`docs/PEERLOOM_ROADMAP.md:40`); README "Learn it from someone in the room." | Global discovery | Core definition; also the premise at :44 |
| C2 | Member "Cannot: See anything outside their spaces" (roadmap:66); "Something in another space returns \"not found\"" (:180); permission table: outsiders "No" (`docs/PRODUCT_SPECIFICATION.md:40-55`); criterion 1.3 (roadmap:424) | Global discovery | Authorisation boundary enforced by tests. Additive route: separate opt-in public profile and endpoints; keep space rules intact |
| C3 | "Profiles … Rejected: Public profiles, age gate" (roadmap:123) | Global opt-in discovery | Explicit rejection |
| C4 | D3 "No age restriction… Safety for a public deployment is a separate decision" (roadmap:96); "Hosting is not approved. It would first need a privacy notice, data export, confirmation of email addresses, reporting and blocking of people, account recovery, a decision on younger users…" (`docs/SECURITY.md:123`) | Global network of students | Global discovery among strangers triggers all these prerequisites; reporting/blocking and email verification do not exist |
| C5 | "Whether members may still see shared hours before a request is accepted — Before strangers can share a space" (`docs/HANDOFF.md`, Waiting on owner); "A member can work out a helper's free time by asking many times" (roadmap:638; SECURITY.md:~60-71) | Global discovery | Open privacy decision becomes blocking |
| C6 | "Points, credits and streaks — Rejected: Encourage gaming and do not help learning" (roadmap:605); "Exchange … Rejected: Points, credits, balances" (:127) | XP, streaks | Direct reversal. XP must stay non-spendable so D4 holds |
| C7 | "Reliability scores and \"at risk\" labels — Rejected" (:606); "No reliability score is calculated or shown" (:328); "Never call a person … \"inactive\"" (PRODUCT_SPECIFICATION.md:76); D42 "Never return scores" (DECISION_LOG.md:39) | Leaderboards, XP totals, streaks | Public ranking of people is a person score. D42 concerns match scores; say so explicitly. Suggest opt-in leaderboards, XP never an input to ranking |
| C8 | "Every feature must serve this loop. Anything that does not is deferred or rejected." (roadmap:59) | Achievements, resources, avatars | Each addition needs a stated loop role |
| C9 | "**Filter.** … at least one level above" (roadmap:249; `docs/RECOMMENDATION_ENGINE.md:28`); D38/D47 weights and rules approved | Absolute-beginner peer matching | New match type and a new `RULES` version, new benchmark seeds, old results kept (HANDOFF "Things to know"; RECOMMENDATION_ENGINE.md:71). A separate "study together" lane avoids touching the accepted ranking. Data: teach level must be 1-3 (`member_skills` check), so a level-0 person is only a learner |
| C10 | D14 "No production deployment yet" (roadmap:107); D16 "Sample accounts can be entered in one click in demo mode only" (:109); "the service refuses to start with demo mode on in a production configuration" (:181, criterion 1.8 :429, `settings.py:46`); D11 local demo (:104) | Instant recruiter/portfolio demo | A hosted demo is impossible without deployment approval and a changed rule |
| C11 | D34 "Sample accounts have no password, cannot be edited, and cannot create or join other spaces … can always be reset" (DECISION_LOG.md:31); criterion 1.7 "identical on every load" (roadmap:428) | Isolated guests with autofill/reset, randomised data | Per-guest spaces break "one fixed sample" and `tests/test_sample.py` fingerprint; randomisation should be seeded. Note: code lets sample members edit skills and sessions (only account and space changes refused), so visitors share state |
| C12 | D68 "There are no profile pictures, by decision" (DECISION_LOG.md:65, marked ended by D71); "Not included: … profile pictures" (`docs/phases/PHASE_5.md:24`); v2 README "A real member shows an initial" | Optional licensed avatars | D71 ended D68, so no current numbered ban; approved Concept A needs "a portrait that they choose, or their initial". Needs a decision; chosen-from-set avoids uploads/moderation |
| C13 | D64 "instead of notifications … Nothing is sent or stored" (DECISION_LOG.md:61); "Email reminders … Deferred" (roadmap:589); criterion: "no background worker" (roadmap:137); D55 | Notifications, streak expiry | In-app stored notifications are compatible with "no worker" if written in the event transaction; reminders are not |
| C14 | "Built-in chat and video — Rejected" (:603) | Only if "learn together" implies embedded video/chat | External link stays compliant |
| C15 | D7 "No LLMs, model training, microservices or graph database" (:100); "learned models, embeddings" rejected (:124) | Only if resource recommendation were AI-driven | Curated list is compliant |
| C16 | D1 "Keep the broad student discovery and peer learning identity" (:94) | CS-only audience with department/college | Narrowing; broad skill list (`seeds/skills.py`) would need pruning or re-labelling, which changes sample data and benchmarks |
| C17 | "Nothing… without approval: … bring back a rejected feature" (roadmap:571) | XP/streaks/public profiles | Roadmap itself demands separate owner approval to revive rejected features |
| C18 | Phase gates: 4.5/4.6 pending, "if the owner does not find the plain journey useful, revise the product before starting design" (roadmap:482); D72 no other screen restyled until concept chosen | New feature scope | Choice of A is reported by the owner but not yet logged as a decision in DECISION_LOG.md |

No recorded conflict: YouTube curated resources (absent, never rejected); country/city and languages (absent, never rejected, but privacy-relevant once public); calendar weekly view; comparison table (v2 README recommendation matches the owner's choice).

## 4. Facts not verified
- Test count 1,142 (README claim) and all CI/evidence results: no suites run.
- PRs #5 and #6 state, and CI status: not queried. HANDOFF says PR 5 awaits the owner.
- `m3-sessions`: an annotated tag **exists locally** (on d530dd8, tagger is the owner, 2026-12-28) but `git ls-remote --tags origin` shows only `legacy-v0` and `m0-baseline`. It is not published.
- Branch `claude/beautiful-lamport-l7m1om` not inspected.
- YouTube links and Jitsi behaviour in the original not exercised; "worked" verdicts come from reading code.
- Whether any hosted deployment exists (docs say none).
- Frontend screen-by-screen coverage (see the screens review), test-level proof per feature (test files named by area, not opened).
- Licences of portraits (README says CC0) not checked.
