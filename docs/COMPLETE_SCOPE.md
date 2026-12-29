# Complete scope: roadmap amendment

**Status: approved by the owner on 29 December 2026** (D75 to D84), and built on `peerloom-complete`. The [evidence](evidence/complete/README.md) shows how each criterion was met. This page is the plan of record for the work packages. Public deployment is not approved.

Sections 1 to 4 are **verified facts**. Sections 5 to 18 were the proposal, and are now the approved scope. File and line references are in the five [review reports](evidence/scope-review/README.md). Where a report and this page differ, this page is the later decision.

**Contents:** [1 Baseline](#1-verified-baseline) · [2 Original](#2-what-skill-sync-really-did) · [3 Coverage](#3-feature-coverage) · [4 Inputs](#4-what-people-can-enter-today) · [5 Scope](#5-final-scope) · [6 Reversals](#6-earlier-decisions-that-change) · [7 Data and API](#7-database-and-api) · [8 Matching](#8-matching) · [9 Languages](#9-languages) · [10 Discovery](#10-discovery-beyond-a-community) · [11 Guests](#11-guests-and-demo-profiles) · [12 Resources and meetings](#12-resources-and-meetings) · [13 Progress](#13-activity-xp-streaks-and-leaderboards) · [14 Screens](#14-screens) · [15 Work](#15-work-packages-and-parallel-work) · [16 Acceptance](#16-acceptance-criteria) · [17 Risks](#17-risks) · [18 Owner decisions](#18-owner-decisions)

---

## 1. Verified baseline

Checked on 29 December 2026.

| Item | Result |
| --- | --- |
| Backend tests | **1,142 collected, 1,142 passed**, run locally at `30e9974` |
| Frozen benchmark | Both result folders reproduce byte for byte |
| Browser tests | 43 of the earlier screens and 5 of the concepts passed on this branch |
| CI | All seven jobs passed for pull requests 5 (`272241b`) and 6 (`ba97353`). `design/peerloom-v2` has no pull request, so no CI has run on it. |
| `main` | `d530dd8`. Pull requests 5 and 6 are open and not merged. |
| Tag `m3-sessions` | **Not on GitHub.** The owner still has to publish it. |
| Criteria 4.5 and 4.6 | **Still open.** Only the owner can complete them. |

## 2. What Skill Sync really did

| Original promise | What the code did |
| --- | --- |
| Study partner recommendations with a graph | Fixed points over 30 random users. The graph library was imported and never used. The form that people filled in was ignored. |
| Match percentage | Points cut off at 99, shown as a percentage |
| Mentor or peer label | Worked, from a difference in level |
| YouTube resources | Two fixed videos for each of nine skills |
| Jitsi sessions | Opened a room with a name that anyone could guess |
| Personal roadmap, progress tracking, export | Fixed text, or nothing |
| Streaks | A fixed picture of "3 days", later removed |
| Teacher dashboard | A password in the page, and invented numbers |

**XP, leaderboards, languages, location, notifications, accounts and a guest mode were never in Skill Sync.** They are new scope. YouTube resources and same-level partners were in it and are missing from Peerloom, so those two are true restorations.

## 3. Feature coverage

| Feature | Skill Sync | Peerloom today | This plan |
| --- | --- | --- | --- |
| Accounts, sign-in, deletion | None | Complete | Keep |
| Password recovery, confirmed email | None | Command line only | Deferred: needs an email service |
| Private communities, invites, roles | None | Complete | Keep |
| Organiser view | Invented | Gaps and unanswered requests, no labels on people | Keep, add group totals |
| Mentor to learner | Partly | Complete, benchmarked | Keep unchanged |
| Skill exchange | None | Bonus, reason and joint booking. No way to look for exchanges only. | Add the filter |
| Learning together at the same level | Label only | **Missing**, and two beginners cannot book each other | Add |
| Related skills, gaps, graph, list, chain, what-if | Picture only | Complete | Keep, redraw |
| Goals, free time, time zones | None | Complete. Overlap across zones already works. | Keep |
| Department, institution, semester | Department | Missing | Add, optional |
| Languages | None | Missing. "French" and "Hindi" exist as **skills**. | Add, kept apart from skills |
| Country and city | None | Missing | Add, optional |
| Interests | 10 fixed points | Missing, though the roadmap mentions them | Add as a late tie-break |
| Discovery outside a community | None | Excluded by decision | Add, opt-in |
| Requests, swaps, sessions, seats, cancellation | None | Complete | Keep |
| Meeting link | Guessable room | The teacher pastes any `https` link | Add a safe Jitsi button |
| Learning resources | Fixed links | Missing | Add |
| Activity, XP, streaks, achievements, leaderboard | Mock | Points and streaks rejected by decision | Add, limited |
| Notifications | None | A count of things that wait | Add, in the app only |
| Blocking and reporting | None | Missing | Add. Needed before strangers can meet. |
| Demo | None | One shared account for every visitor | A private copy for each guest |
| Portraits | Unused | Initials | Optional drawings |

## 4. What people can enter today

| Area | Fields |
| --- | --- |
| Account | Name, email, password, time zone |
| Skills to teach | Skill, level 1 to 3, open to requests |
| Skills to learn | Skill, level 0 to 2, target level |
| Goals | Text, skill, date. Private. |
| Free time | Day, start, end, time zone. Private. |
| Community | Weekly teaching limit |

A person with no skill at all can already register, and level 0 already means "new to it".

---

## 5. Final scope

**Who it is for.** Students of computing and related subjects who want to learn with someone, in their own class or anywhere. The shared skill list gains computing subjects such as data structures, operating systems, networking, databases, software engineering, deep learning, cybersecurity, cloud and DevOps. Existing skills stay, because the benchmark and the sample use them. Computing skills are listed first.

**The loop, in one line:** say what you want to learn → see who fits and why → agree a time → learn with a plan and good resources → both confirm → see your progress.

**Left out, as before:** match percentages, trained models, built-in chat or video, paid services, reliability scores, "at risk" labels, collecting age, and exact location.

## 6. Earlier decisions that change

The roadmap says that a rejected feature may return only with the owner's approval. Approving this plan does that for these rows and no others.

| Recorded today | Change |
| --- | --- |
| "A learning network for one class, club or cohort" | Communities stay private and stay the default. Discovery beyond them is added as a separate, opt-in part. |
| Public profiles are rejected | A small **discoverable profile**, off by default, visible only to signed-in people who also switched it on |
| Points and streaks are rejected | Allowed with the limits in section 13. Points can never be spent or given, and never affect matching. |
| A helper must be at least one level above | Unchanged for helpers. "Learning together" is a separate kind of partner. |
| D16 and D34: a demo with two shared sample accounts | Each guest gets a private copy |
| D64: a count instead of notifications | A short list in the app. Still no email. |
| D69 and "no profile pictures" | Optional drawn portraits. No uploads. |
| D63: deletion keeps meeting links on past sessions | Links of a deleted teacher are cleared, because a personal room can identify someone |

These do **not** change: weights and rules of ranking version 1, the frozen benchmark, no scores in any answer, a completed session never raising a level by itself, private free time, private goals, and "not found" for anything in another community.

## 7. Database and API

Everything is additive. One person owns all migrations and the API description.

| Migration | Adds |
| --- | --- |
| 0005 Profiles | `institutions`; `learner_profiles` (institution, department, semester, country, city, languages, interests, portrait), all optional; `member_skills.study_together`, default off; `memberships.preferred_relationship` |
| 0006 Learning together | `requests.kind`, `sessions.kind` (`teach` by default, or `together`); `recommendations.kind` |
| 0007 Discovery | `discovery_profiles`, `discovery_skills`, `contacts`, `blocks`, `reports`; `spaces.kind` (`group` by default, or `pair`); `users.suspended_at` |
| 0008 Resources | `resources`, `resource_marks` (saved, finished), `session_resources`, `path_steps` |
| 0009 Activity | `learning_log`, `xp_events`, `notifications`; `memberships.on_leaderboard`, default off |
| 0010 Guests | `sandbox_id` and `expires_at` on spaces and users |

| New endpoints | For |
| --- | --- |
| `GET, PUT /me/learner-profile`, `GET /institutions` | Profile |
| `GET …/suggestions?relationship=` | `any`, `mentor`, `together` or `exchange`. Without it, today's answer. |
| `GET, PUT, DELETE /me/discovery`, `GET /discover`, `GET /discover/{public_id}` | Discovery |
| `POST /contacts`, answer, withdraw; `POST /blocks`, `POST /reports` | Consent and safety |
| `GET …/resources`, `GET …/paths/{name}`, marks, resources of a session | Resources |
| `GET /me/progress`, `PUT /me/learning-log/{date}`, `GET …/leaderboard` | Activity |
| `GET /me/notifications`, mark as read | Notifications |
| `GET /demo/profile`, `POST /auth/guest`, `POST /demo/reset`, `POST /demo/answer` | Guests |

**The frozen API.** Today's description is kept as `openapi-phase4.json`. A new test proves that every old operation, field and error code is still there and that no request gained a required field.

**Sessions without a teacher.** In a `together` session, `teacher` stays filled with the person who accepted, as the host, and `kind` says what it is. The interface never calls that person a teacher. Making `teacher` empty would be tidier, but would break the frozen API.

## 8. Matching

**Nothing in `engine/` or `benchmark/` that exists today is edited.** New files hold the new rules, with their own version number.

| Relationship | Rule | Words |
| --- | --- | --- |
| Mentor to learner | As today | "Ben can teach you Figma" |
| Exchange | A direct helper to whom I can teach a skill that they want, and both of us have room in our week | "You could swap" |
| Together | Both want the same skill, **both** switched on "learn together" for it, levels are at most one apart, and neither has three such sessions in the next seven days | "You are both new to Python". Never "mentor" or "teaches". |

**Order of "together" partners.** Compared one after another, with no weights: common language, same level, serves my goal, shared time, same target, fewer coming sessions, shared interests, then the existing neutral tie-break.

**Showing them in one list.** Scores of different kinds are never compared. By default two helpers are followed by one partner at the same level. If nobody can teach a skill, partners at the same level come before helpers for a related skill. A chosen relationship shows only that kind. With none of the new facts entered, the helpers come out exactly as today.

**Evaluation.** A new, separate benchmark in `benchmark/together/`:

- 20 written cases, among them two complete beginners, one who did not agree, levels too far apart, a one-way "exchange", a full week, time zones, clock changes, no common language, and "teaches French" not counting as speaking French
- Baselines: a random allowed partner, and same level only
- Rules, seeds and limits are committed before the first official run. A small trial has already been seen, so the official run uses new seeds and says so.
- It shows that the rules do what they say on invented people. It says nothing about whether pairs get on or learn. It is never called accuracy.

## 9. Languages

| Rule | Detail |
| --- | --- |
| Entry | Language, and comfort: conversational, comfortable or fluent. Asked as "Which languages can you learn in?" |
| Never guessed | Not from name, country, browser or skills. The browser's language may be offered, but is not saved until chosen. |
| Both comfortable or better | "You both speak Kannada" |
| One is conversational | "You could both manage in Hindi. For one of you it is conversational." |
| One has entered nothing | "Language not listed". Not lowered. |
| Both entered, none in common | "No language in common", shown after everyone else, never as the best match |
| Filter | "Only people who share a language with me", with the number it hides |

It is a limit that is explained, not a hidden filter. Hiding people without saying so would look like a gap.

## 10. Discovery beyond a community

**Two parts that stay apart:** the private communities of today, with every check unchanged, and a network that people join by choice.

The reviews compared one open community for everyone with private **pairs**. Pairs are chosen: an open community would show its members, free time and sessions to strangers, and give one organiser power over all. A pair is a private space for two people. It reuses every existing check, booking rule and deletion rule, and nobody else can see it.

```mermaid
flowchart LR
  A[Switch on discovery] --> B[Search: country, city, college, department, worldwide]
  B --> C[Ask to connect about one skill]
  C -->|agreed| D[Private pair]
  C -->|declined or 7 days| E[Closed]
  D --> F[Request, session, confirm]
  D --> G[End, block or report]
```

| Shown in discovery | Never shown |
| --- | --- |
| Public name, published skills and levels | Email, account name, communities |
| If the person switches each on: languages, country, city, institution, department, usual times | Exact free time, goals, sessions, XP, streaks, semester, when last seen |

- **Usual times** are rough and chosen for this purpose, such as "Tuesday evenings". The exact week stays private.
- **Filters** use only what a person shows. Otherwise, searching would reveal what they hid.
- **College and city are filters, not walls.** Nobody checks what people write, and the page says so.
- **Asking to connect** sends a set sentence and one skill. There is no free text and there are no links before both agree.
- **Limits for each person:** 60 searches an hour, 5 new contacts a day, 5 waiting at once, and 90 days before asking the same person again.
- **Switching off** removes the profile from the next search and closes waiting contacts. Existing pairs stay until ended.
- **Blocking** works at once, both ways, and the other person is not told. **Reporting** keeps a copy of what the reporter could see.
- **Speed:** the database first picks at most 1,000 people, and the existing engine orders them. When that limit cuts anyone off, the page says so.

**A gate for real people.** Contact between strangers, some of whom may be minors, needs confirmed email addresses, a named person who handles reports, and advice on younger users. None exists today. So the feature is built and tested in full, works in the local app and for guests, and **a production server refuses to switch it on** until those three are in place.

## 11. Guests and demo profiles

**Each guest gets a private copy of the sample.** This was measured in a prototype: 575 rows, typically 13 ms each (95 of 100 within 16 ms), 29 MB for 200 guests, and 6 ms to delete one. Real rules, real ranking and real isolation cost almost nothing, so no part of the demo has to be faked in the browser.

| Topic | Rule |
| --- | --- |
| Path | **Try as guest** on the landing and sign-in pages → a scenario that is already filled in → Enter → Find a time → Ask. No form, no email. Target: under one minute. |
| Isolation | Every person and space in the copy carries the guest's mark. The database refuses to mix marks. Guests never appear in search, leaderboards or contacts of real people. |
| Life | Ends after 2 hours without use, or 8 hours. The next guest entry clears old copies. |
| Reset | Deletes the copy and makes the same one again |
| Limits | 20 new guests an hour for each address, 200 at once. When full, the page says so and shows pictures. |
| Answers | Nobody is really there, so "Demo: let Chen answer" runs the real rule for accepting, and is labelled |
| Not available | Password, email, other spaces, invitations to real people |
| Hosting | A separate copy of Peerloom with its own database. Not authorised yet. |

**Auto-fill demo profile.** The server owns six scenarios with two variants each. "Regenerate" moves to the next numbered variant, so results can be repeated. Everything can be edited before entering. Real registration never offers it.

| Scenario | Example | Must show |
| --- | --- | --- |
| Absolute beginner | Tara wants Python and knows nothing yet | Chen: advanced, serves the goal, free on the same evenings |
| Looking for a mentor | Ishaan, algorithms, working to advanced | Chen, then Ibrahim |
| Exchange | Meera teaches Python and wants SQL | Carlos teaches SQL and wants Python |
| Two beginners | Kai is new to machine learning | Yara: also new, same target, same times |
| International | Noah in Toronto wants React | Lukas in Berlin, with both local times |
| Experienced helper | Elena teaches Java and Python | Ibrahim asks for Java, which nobody teaches |

The other variant of each is in the [screens report](evidence/scope-review/screens-and-guests.md). The partners were checked with today's engine for every week of a year. "Two beginners" needs section 8, "experienced helper" needs a "people I can help" view, and "international" needs new invented people. Department, languages, resources and past activity are added to the sample.

## 12. Resources and meetings

**Resources** are a list kept in the repository: title, publisher, link, kind, skill, level, language, and the date on which a person last checked it.

- The review found 31 real candidates in eight subjects and five languages. **None has been opened yet**, because this environment could not reach the sites. Each link is opened by the link checker and by a person before it is added.
- A shared path, "Python from zero, together", has five steps: fundamentals, variables and types, conditions and loops, functions, exercises. Each step has something to do as a pair.
- When nothing suits, a link opens a YouTube search, labelled "Web search, not reviewed".
- People can save a resource, mark it finished, and add up to ten to a session. "Finished" is always described as what the person said. Opening a link records nothing.

**Meetings.** "Create a Jitsi room" makes a link with a long random name in the browser. It uses the existing field, and nothing is sent to Jitsi until someone opens it. According to Jitsi's own announcement, whoever starts a room on `meet.jit.si` must sign in there, so the page says so. Pasted links still work. In pairs, only Jitsi, Google Meet, Zoom and Microsoft Teams are allowed. Both local times are always shown.

## 13. Activity, XP, streaks and leaderboards

**XP shows effort, not skill.** It is written once in a list that is only added to, and it never changes a level or the matching.

| Activity | XP | Counted |
| --- | --- | --- |
| Profile completed | 20 | Once |
| Learning log: what I worked on, at least 15 minutes | 5 | Once a day, for today or yesterday |
| Resource marked finished | 5 | Once for each resource, two a day |
| Goal achieved, at least seven days after it was made | 15 | Once a week |
| Confirmed session, as learner | 20 | Once for each session |
| Confirmed session, as teacher | 30 | Once for each session, however many learners |
| Confirmed session, learning together | 20 each | Once for each session |
| Both halves of a swap confirmed | 20 more each | Once for each swap |

- **Limits:** two sessions a day in each role, 100 XP a day, and XP for the same two people at most twice in seven days. The session itself is never refused.
- **Nothing** for opening the app, clicking a link, sending messages or raising a level.
- A session counts only when both sides confirm it. If a session is not confirmed, was cancelled or did not happen, there is no XP.
- This limits abuse, but cannot detect two accounts owned by one person. The page says that XP is based on what people report.

| Topic | Rule |
| --- | --- |
| Active day | A confirmed session, a learning log or a finished resource, in the person's own time zone. The date is fixed when written, so travel and clock changes cannot alter the past. |
| Streak | Days in a row up to today or yesterday. One missed day in each week is forgiven, and adds nothing. A streak is private, and nobody is told that they lost it. |
| Ranks | 0, 50, 150, 300, 500, 800, 1,200 and 1,700 XP. Called "rank", never "level". |
| Achievements | First session, First taught, Skill exchange, Learning together, Seven-day streak, Four steady weeks, Three partners, Knowledge contributor (5 taught). No XP. |
| Leaderboard | For one community and one week. **Off until a person joins it.** Counts only XP from sessions confirmed in that community. Shown when at least five people take part. Top ten and your own place, equal places shared, never a last place. |
| College and worldwide boards | **Not in this version.** Nobody checks colleges, and accounts are not confirmed, so these boards would reward invention. Personal history covers the rest. |
| Deletion | Removes XP, log, streak and place |

## 14. Screens

Concept A everywhere. B's table and week are redrawn in A's style. Seventeen screens:

| Screen | Contains |
| --- | --- |
| 1 Landing | As approved, with "Try as guest" |
| 2 How it works | Matching, privacy, XP rules, limits of the evaluation |
| 3 Sign in and register | With "Try as guest" |
| 4 Guest entry | Six scenarios, auto-fill, edit |
| 5 Onboarding | Eight short steps. Only the account is required. |
| 6 Home | Next session, one question, people who fit, streak |
| 7 Discover | Community or network, filters, kind of partner, **picture or table** |
| 8 Person | Why you fit, shared path, contact, block and report |
| 9 Agree a time | **Month or week**, learn, swap or together, both local times |
| 10 Sessions | Requests, coming and past, as list or week |
| 11 Session | Link, plan, notes, resources, confirmation, cancellation |
| 12 Connections | Who taught whom, chain, what-if |
| 13 Resources | For each skill, saved, shared path |
| 14 Progress | Activity calendar, streak, XP, achievements, leaderboard |
| 15 My profile | Studies, skills, languages, goals, week, portrait. Each part says who can see it. |
| 16 Community | Members, and organiser tools for organisers |
| 17 Settings | Account, privacy and discovery, blocked people, deletion |

Notifications open from a bell. Every screen has loading, empty, failed, refused and "changed meanwhile" states.

**Navigation.** Desktop: Home, Discover, Sessions, Connections, Progress, bell, portrait menu. Phone: Home, Discover, Sessions, Progress, Me.

**Onboarding order:** account, community, what you want to learn, free time, how you learn and languages, studies and place, what you can teach ("Nothing yet, and that is fine"), portrait and visibility. After the third step a person can already send a request. "I don't know where to start" offers beginner paths.

**Portraits.** Initials by default. A person may choose one of the 24 Open Peeps drawings. Peerloom never suggests or assigns one, because a drawing implies looks, faith or gender.

**The graph** draws only what exists: can teach, both learning, could swap, asked, agreed, learned together. Each kind differs in more than colour. Above 20 people the page opens on the table.

## 15. Work packages and parallel work

Each package has its own branch and worktree, and owns its files. Only the integrator touches migrations, the API description, the permission tables, shared interface files and decision numbers.

| Wave | Backend | Frontend | Can start when |
| --- | --- | --- | --- |
| 0 Contract | **WP0** Decisions, API description, permission registry for routes outside spaces, migration order | **F0** Tokens, navigation, controls, empty route files | Approved |
| 1 | **WP1** Profiles and languages · **WP4** Resources · **WP6a** Guest copies | **F1** Landing and sign-in · **F4** Sessions and scheduling · **F6** Community and settings | Wave 0 |
| 2 | **WP2** Learning together, its benchmark and booking · **WP5** Activity and notifications | **F2** Onboarding and profile · **F5** Home, progress and resources | WP1. Migration 0006 is made in wave 0, so WP5 does not wait for WP2. |
| 3 | **WP3** Discovery, contacts, pairs, blocking · **WP6b** Scenarios | **F3** Discover, table, person · **F1b** Guest entry | WP1 and WP2 |
| 4 | **WP8** Integration, security, measurements | **F7** Remove the old design, critique of every screen | All |
| 5 | **WP9** Documentation, pictures, demo guide, one pull request | | WP8 |

| Worker | Packages | Strength |
| --- | --- | --- |
| Integrator (main agent) | WP0, F0, every merge, WP8 | Strongest model |
| Matching | WP1, then WP2 | Strongest |
| Safety | WP6a, then WP3 | Strongest |
| Learning | WP4, then WP5, then WP6b | Faster model, with review |
| Interface 1 | F1, F2, F1b | Standard |
| Interface 2 | F4, F3 | Standard |
| Interface 3 | F6, F5 | Faster model, with review |

**Integration.** Packages go into one branch, `peerloom-complete`, which starts from this branch. Workers run their own tests. The full suites run once at the end of each wave. A wave ends with a pushed checkpoint. Pull requests 5 and 6 are not touched, and one new pull request is opened at the end.

**If the scope must shrink,** cut in this order: college filter, saved resources, learning log, city, community leaderboard. Never cut: guest isolation, learning together, consent and blocking, deletion.

## 16. Acceptance criteria

| # | Criterion | Shown by |
| --- | --- | --- |
| C1 | Both frozen benchmark results stay byte-identical, and suggestions without new facts stay the same | Benchmark, API |
| C2 | All 1,142 existing tests pass. Only counts of tables, routes and permissions may change, each with a decision. | CI |
| C3 | The Phase 4 API description is contained in the new one | API |
| C4 | Migrations run up, down and up. Existing data survives. Going down stops if pairs exist. | Database |
| C5 | Every route is in one of the two permission tables, or a test fails | API |
| C6 | A person with no skill registers, finds a partner and sends a request | Browser |
| C7 | All 20 matching cases pass in the engine and through the API | Engine, API |
| C8 | No partner who did not agree, and suggestions are symmetric, in 1,000 generated spaces | Engine |
| C9 | A second program that does not use the engine confirms every reason and limit | Engine |
| C10 | Against a random partner: at most half as often without a common language, and at least 5 points more often with shared time | Benchmark |
| C11 | Two beginners complete a session, and neither is called mentor or teacher | Browser |
| C12 | Exchange-only results contain only true, two-way exchanges | Engine, API |
| C13 | No language is ever taken from name, country, browser or a language skill | API |
| C14 | Every scope returns only people inside it. An empty scope offers a wider one and never widens by itself. | API |
| C15 | Partners in different time zones each see the right local time, also when clocks change | Engine, browser |
| C16 | Nobody is discoverable without switching it on, and nobody else can search | API |
| C17 | Discovery answers hold only the allowed fields. Filtering by a hidden field reveals nothing. | API |
| C18 | Two agreements at the same moment make one pair. A block or deletion at that moment leaves none. | Concurrency |
| C19 | A pair refuses a third person, and everyone else gets "not found" | Database, API |
| C20 | Block, report, switching off and every limit work, also with two server processes | API, concurrency |
| C21 | Members learn nothing about another community through search, boards, notifications or errors | API |
| C22 | A production server refuses discovery and guests unless their conditions are met | API |
| C23 | Every listed resource has been opened, matches its title, and has a date | Link checker, person |
| C24 | Jitsi rooms are random, and refused hosts are refused in pairs | API, browser |
| C25 | Two guests and a real person cannot reach one another through any route | Database, API |
| C26 | A guest copy is made within 2 seconds for 95 of 100 with 200 guests present. Reset, expiry and "full" work. Nothing is left after cleaning. | Timed test |
| C27 | All 12 scenario variants are valid and show their named partner for every week of a year | Test |
| C28 | A first-time visitor sends a guest request within a minute, with no typing | Browser, person |
| C29 | Repeated, retried and simultaneous confirmations give XP once, and the limits hold | Concurrency |
| C30 | Streaks are right on days of 23 and 25 hours, at midnight and after a move | API |
| C31 | Leaving the leaderboard works at once. Fewer than five people show no board. Guests never count. | API |
| C32 | Deleting an account removes every new kind of personal data. Only stated report evidence stays, for a stated time. | API |
| C33 | No sideways scrolling or cut-off content at 1534 × 729, 1440 × 900, 1366 × 768, 390 × 844 and 360 × 800 | Browser |
| C34 | At those sizes: no serious axe fault, all journeys by keyboard, reduced motion respected | Browser |
| C35 | The demo works with no network, apart from outside links | CI |
| C36 | First page: largest element within 2.5 seconds, at most 200 kB of compressed script at the start | Lighthouse |
| C37 | Suggestions: 95 of 100 within 300 ms with 500 members, and with 50,000 people in the network | Timed test |
| C38 | The owner accepts the look of the finished screens | Owner |

## 17. Risks

| Risk | Response |
| --- | --- |
| The scope is large | Waves that each end in a working product, and a fixed order for cutting |
| Strangers and minors | Off by default, no text before consent, blocking, and the production gate |
| Points distort honest confirmations | Low limits, private streaks, no spending, no effect on matching |
| New routes escape the isolation tests | The second permission table comes first, in wave 0 |
| Few people use the network at first | Honest empty results. Communities work without it. |
| Resource links go bad | A date on each, a link checker, and a search as fallback |
| Workers collide | One owner for shared files, and a contract before code |
| Phase 4 walkthrough changes the journey | It stays open. Findings go into the wave that is running. |

## 18. Owner decisions

The owner accepted every recommended answer on 29 December 2026.

| # | Question | Recommended |
| --- | --- | --- |
| 1 | Accept the reversals in section 6? | Yes, all eight |
| 2 | How do people without a common community work together? | Private pairs after both agree |
| 3 | When may real strangers contact each other on a public server? | Only after confirmed email, a person who handles reports, and advice on younger users |
| 4 | Which leaderboards? | One for each community, opt-in. No college or worldwide board yet. |
| 5 | XP values, and one forgiven day a week? | As in section 13 |
| 6 | A public guest demo on the internet? | Decide after wave 4. Build it so that it can be hosted separately. |
| 7 | May this environment open the resource sites to check the links? | Yes. The exact hosts will be asked for when needed. |

## 19. Final refinements

Approved by the owner on 29 December 2026, after looking at every screen. This is the last package before acceptance. It changes no matching rule, so the benchmarks are not run again. Nothing that was approved is removed.

| Package | Owns |
| --- | --- |
| R1 YouTube in the API | `backend/app/videos`, its tests, settings, security policy |
| R2 Blocks and names | `backend/app/network`, `accounts`, migration 0015, the screens about blocks, contacts and privacy |
| R3 Resources and navigation | `frontend/src/screens/resources`, `session/resources.tsx`, `src/app` |
| R4 Look and wording | Landing, guest, home, discovery, community, progress, sessions, `src/styles`, `src/ui` |

| # | Criterion | Checked by |
| --- | --- | --- |
| C39 | Anyone signed in can search any subject by level, language and kind, and sees title, picture, channel, length and date as YouTube gives them | API, browser |
| C40 | All 76 checked lessons and both paths are unchanged. What YouTube finds stands apart, names YouTube as its source and says that nobody reviewed it. | API, browser |
| C41 | The key is only on the server. No answer, log, error or built file holds it. | API |
| C42 | A repeated search asks YouTube once, also when two people ask at the same moment. The limits for a person, for guests and for the day hold. | API, concurrency |
| C43 | Without a key, with the quota used up, or when YouTube fails, the lessons and a link to YouTube still work, and the page says why | API, browser |
| C44 | No detail from YouTube is older than 30 days | API |
| C45 | A found video can be saved, finished and attached to a session, only by people who may do so | API, browser |
| C46 | A block made anywhere stops suggestions, contacts, requests, swaps and pairs everywhere. Shared communities and past sessions stay. | API |
| C47 | In a pair, no answer, title, notice or past session holds the name of the other person's account | API |
| C48 | Resources is one press away on a computer and on a phone, and the bar on a phone hides nothing | Browser |
| C49 | The changed screens keep the design, waste less space, and use the approved words | Owner |
| C50 | Requested, agreed, completed and unconfirmed sessions look different and say so in words. A person's own XP rank and their place on the board cannot be confused. | Browser, owner |

Still yours, and separate from this plan: the Phase 4 walkthrough (4.5 and 4.6), merging pull request 5, and publishing the tag `m3-sessions`.
