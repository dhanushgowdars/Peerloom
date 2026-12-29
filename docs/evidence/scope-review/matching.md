# B. Recommendation engine and academic profiles

Paths are under `backend/` unless noted. **[F]** = verified fact, read or run on `design/peerloom-v2` at `30e9974`. **[P]** = proposal.

## 1. How it works today [F]

**Scope.** One space only. The engine sees that space's active members (`app/discovery/service.py:61-120`).

**Finding** (`engine/suggest.py:72-100`)
1. A *want* is a learning-list skill whose target is above the person's level (`engine/model.py:25`).
2. Follow me → wanted skill → people who teach it.
3. Keep someone who is open to requests, **at least one level above me** (`engine/model.py:58-65`) and below their weekly limit (`engine/suggest.py:76`).
4. Only if a wanted skill has no such person, follow one `related` link under the same rules (`suggest.py:96-99`). The result is labelled related.
5. If nobody teaches it directly, a gap says why: closed, not above, or full (`suggest.py:80-86`).

**Ordering** (`suggest.py:103-152`). Scores are exact integers and never leave the server (D42).

| Factor | Weight | Value |
| --- | --- | --- |
| Goal | 35 | 1 for an active goal, 0.5 for a want, else 0 |
| Level | 25 | 1 for one or two above, 0.7 for three |
| Time | 25 | Shared minutes ÷ 120, up to 1. If either week is empty, a quarter |
| Mutual | 15 | 1 if I can teach something they want |
| Load | −50 | × sessions agreed in the next 7 days ÷ weekly limit |

Sort key: direct before related, score, SHA-256 of (viewer, other), wanted skill, taught skill (`suggest.py:146-148`; `model.py:75`). Each person appears once.

**Levels.** Self-reported: 0 new, 1 basics, 2 working, 3 advanced (`app/profiles/models.py:66`). A person's level is the higher of their teach and learn rows. An unlisted skill counts as 0 (`model.py:22`).

**Can a beginner join and be matched?** Yes, to anyone teaching at level 1 or higher. Teaching nothing is allowed; teaching at level 0 is refused (`app/profiles/service.py:92-99`). **Two beginners are never matched to each other**: neither teaches, so the result is a gap.

**Benchmark.** I re-ran it on an unmodified copy: `raw.csv` and `summary.md` were **byte-identical** to `docs/evidence/phase-2/benchmark-v1` (71 s). I did not re-run `sessions-unknown`. CI fails on any difference in either (`.github/workflows`, job `benchmark`).

**Not built.** Roadmap §6 says "shared interests only break ties". No interest field or code exists in Peerloom. The legacy app added 10 points for each shared interest.

## 2. The three relationships

| Mode | Today [F] | Missing |
| --- | --- | --- |
| Mentor to learner | Complete: find, explain, ask, book, finish | A preference for it, and a label |
| Exchange | Partly. `can_swap` reason, 15-point bonus and atomic swap booking (`app/sessions/asking.py:327-365`) | No way to ask for exchanges only. `can_swap` also appears on *related* matches, where the exchange is not on the wanted skill, and ignores whether **I** have a full week. |
| Peers, similar level | **None** | Candidates, consent, reasons **and booking** |

**The booking gap matters most.** A request needs a recipient who openly teaches the skill, or it fails with `not_offered` (`asking.py:183-186`). `requests.teacher_id` and `sessions.teacher_id` are required, and only non-teachers may record a new level (`app/sessions/service.py:513`). Ranking peers without changing this gives two beginners a dead end.

**Time zones [F].** Members own them.
- Each availability row stores its own zone (`profiles/models.py:112-136`). `users.time_zone` is the default and the display zone.
- Slots become UTC for the current week, including clock changes (`engine/week.py:14-42`). Cross-zone overlap already works and is tested (`tests/engine/test_examples.py:168`).
- The space's zone only chooses which Monday is used (`discovery/service.py:68`) and the week for the teaching limit (`sessions/service.py:241`).
- Changing the account zone does not move saved free time.

## 3. Existing user inputs [F]

| Table.column | Constraints | Endpoint |
| --- | --- | --- |
| `users.display_name` | 1–80 | `POST /auth/register`, `PATCH /me` |
| `users.email`, password | Unique email; password 10–128 | register, `/me/email`, `/me/password` |
| `users.time_zone` | IANA name, default UTC | register, `PATCH /me` |
| `spaces.name`, `.time_zone` | 1–80; IANA | `POST /spaces`, `PATCH /spaces/{id}` |
| `memberships.weekly_limit` | 1–20, default 3 | `PATCH /spaces/{id}/me` |
| `member_skills.skill_id`, `.direction` | teach or learn; unique per member, skill, direction | `/spaces/{id}/me/skills` |
| `member_skills.level` | teach 1–3, learn 0–2 | same |
| `member_skills.target_level` | learn only, level+1 to 3 | same |
| `member_skills.open_to_requests` | default true; **stored but meaningless on learn rows** | same |
| `goals.text`, `.skill_id`, `.target_date`, `.status` | 1–280; optional date; active, achieved, dropped; 50 max; private | `/spaces/{id}/me/goals` |
| `availability.weekday`, `.start_minute`, `.end_minute`, `.time_zone` | 0–6; no overlap; 70 slots; private | `PUT /spaces/{id}/me/availability` |
| `skills.name`, `.area` | organisers only, 200 per space | `POST /spaces/{id}/skills` |
| `reflections.new_level` | 1–3, learners only, never lowers a level | session reflection |

Absent: languages, interests, preferred relationship, institution, department, semester, city, country, discovery scope.

**Trap:** the shared list has *skills* named French, German, Hindi, Japanese and Spanish (`seeds/skills.py:21`). These must never be read as spoken languages.

## 4. Smallest sound extension [P]

### What stays byte-identical
- All of `engine/` as it exists, all of `benchmark/`, `RULES = "1"`, both result folders.
- New code goes in `engine/together.py` (peers) and `engine/combine.py` (presentation), each with its own version, `t1` and `c1`. New facts travel in a separate `About` record, not in `Member`.
- Bumping `RULES` would itself break reproduction, because `summary.md` prints it (`benchmark/run.py:152`).
- `GET /suggestions` without new parameters keeps today's items and order.

My prototype followed this: engine files unchanged, and with no profile data the combiner left the order unchanged for all 25,200 viewers tried.

### Learn-together candidates
B is a peer of A for skill S when both want S, both switched on "learn together" for S, their levels differ by at most one, and neither has 3 or more study sessions in the next 7 days. This is symmetric, which gives a strong test. Same skill only; no related fallback.

**Order.** Compare in turn, without weights:
1. Language: in common, then unknown, then none in common
2. Same level, then one apart
3. Serves *my* active goal
4. Shared time: 2 hours or more, some, then none *or* not entered (treated alike, as D43 intends)
5. Same target
6. Fewer study sessions coming up
7. Shared interests, counted up to 3
8. The existing hash

Peer cards say "Learning Python too", "You are both new to it". Never "mentor" or "teaches".

### Combining the lists
Scores of different kinds are never compared. Direct helpers keep their order relative to each other, except for the language rule below.

| Preference | Pattern |
| --- | --- |
| None | Two helpers, then one peer, repeated |
| Mentor | Helpers, then peers |
| Peer | Two peers, then one helper |
| Exchange | Direct, truly two-way helpers in v1 order, then the default pattern |

If a wanted skill has no direct helper, its first peer goes before related-skill helpers. Someone eligible as both appears once, as a helper. Choosing one relationship shows only that list.

### Language
**A labelled limitation and an ordering tier, not a hard filter.**

| Case | Treatment |
| --- | --- |
| In common | Reason: "You both speak Hindi" |
| Either has not entered any | "Language not listed", not lowered |
| Both entered, none shared | Limitation: "No language in common". Shown after others, within direct and within related |

Hiding people would create unexplained gaps, and written or code-based work can still succeed. A member may switch on "only people who share a language"; the page then says how many it hid. The question is "languages you are comfortable learning in", so no proficiency scale is needed. Never prefilled from name, country, browser or skills.

### Interests, semester and scope
- **Interests:** a fixed computing-focused list. A late tie-break for peers; a visible fact only for helpers.
- **Semester, department:** shown as things in common. They do not change order in `t1`.
- **Scope is a filter the member chooses**, never widened silently: "Nobody in your department. 4 in your college."
- A person appears only if the search scope *and* their own discoverability allow it. Default: this space only.
- Institution must come from a reference table. Free text cannot match "IISc" with "Indian Institute of Science".

**Reaching beyond a space.** Skills, goals, free time, requests and sessions all hang on a *membership*. The smallest route is one opt-in **open network space**: joining creates an ordinary membership, so booking, permissions and the engine are reused. It needs special handling: no browsable member list, no whole-graph queries, an operator as organiser, and sample accounts kept out.

**Conflicts to resolve.** Roadmap §1 defines Peerloom for "one class, club or cohort"; §3 rejects public profiles. §13 says free-time probing must be settled "before strangers can share a space". There is no block or report feature. In the open network, show only weekday and part of day until booking.

## 5. Evaluation amendment [P]

A **separate** set: `benchmark/together/`, seeds `t1-…`, its own results folder and CI step. Rules, seeds and thresholds are committed before the first official run.

### Representative cases

| # | Case | Expected |
| --- | --- | --- |
| 1 | Learner 0, teacher 2 | Helper; same as v1 |
| 2 | Teacher full, another free | Free helper; v1 reasons |
| 3 | Java wanted, only Kotlin taught | Labelled related |
| 4 | Two at level 0, both opted in, no teacher | Peers; gap still stated; no "mentor" |
| 5 | Two at level 0, one not opted in | Not suggested, either way |
| 6 | Levels 0 and 1 | Peers, "one level apart", after an equal level |
| 7 | Levels 0 and 2, both learning | Not peers |
| 8 | Same person can teach me and also learns it | Once, as helper |
| 9 | SQL for Figma, both open | Exchange |
| 10 | They teach mine; I teach nothing they want | Helper, not exchange |
| 11 | Two-way, but my week is full | Not offered as an exchange |
| 12 | Related skill one way, direct the other | Helper, not a true exchange |
| 13 | Kolkata evening and Berlin afternoon | Correct shared window for each viewer |
| 14 | Same local hours, no real overlap | "No shared time" |
| 15 | Overlap lost after a clock change | Follows the week shown |
| 16 | No common language, best otherwise | Shown lower, with the limitation |
| 17 | One person entered no language | "Not listed", not "none" |
| 18 | Teaches French, has listed no spoken language | Not treated as a French speaker |
| 19 | Department empty, college has four | Empty result plus an offer to widen |
| 20 | No new data anywhere | Output identical to v1 |

**Baselines:** v1 alone; random eligible peer; same level only.

**Pilot, exploratory only.** 60 spaces of each size, 30% complete beginners, 70% opted in, invented language shares. First peer shown:

| Size, method | Same level | Shared time | No common language |
| --- | --- | --- | --- |
| 60 random | 54.9% | 43.9% | 48.4% |
| 60 same level only | 88.8% | 44.0% | 47.4% |
| 60 proposed | 73.5% | 51.7% | 14.3% |
| 120 random | 53.4% | 45.5% | 47.8% |
| 120 proposed | 80.6% | 58.9% | 6.1% |

The proposal gives up some level equality for language. It does not spread load better than random (busiest tenth: 16.5% against 16.1% at size 60). In spaces of 30 to 120, 42–65% of skills without a direct helper had an eligible peer.

### Acceptance

| ID | Threshold |
| --- | --- |
| T1 | No ineligible peer, and full symmetry, in 1,000 or more generated spaces |
| T2 | Every reason and limitation confirmed by a checker that does not import the engine |
| T3 | Both v1 result folders reproduce byte for byte; `test_workload.py` passes unchanged |
| T4 | With no language data, helper order equals v1 in every space |
| T5 | Against random at 60 and 120: "no common language" at least halved, shared time at least 5 points higher, same level at least 10 points higher |
| T6 | Busiest-tenth share at most 2 points above random |
| T7 | All 20 cases pass, including through the API |
| T8 | Suggestions: 95% under 300 ms with 500 members and with a 50,000-person network |

T5 and T6 were set after seeing the pilot, so the official run needs fresh seeds and must say so.

**Limits.** This shows that rules behave as written on invented people. It cannot show that pairs get on, learn, turn up or prefer these suggestions. Language, scope and beginner proportions are assumptions. Never call it accuracy.

## 6. Worldwide performance

**[F]** Every request loads the whole space: all skills, free time and links (`profiles/service.py:300`). Published 95% times at 500 members: 97 ms, and 128 ms with 1,000 sessions. Engine-only timings I measured, without database or JSON:

| People | Convert weeks | Index | Suggest, slowest of 20 | Shortest path |
| --- | --- | --- | --- | --- |
| 500 | 6 ms | 1 ms | 2 ms | 2 ms |
| 10,000 | 133 ms | 21 ms | 32 ms | 61 ms |
| 50,000 | 557 ms | 119 ms | 458 ms | 603 ms |

Loading everyone cannot meet 300 ms at 50,000, even before database time.

**[P]** Spaces keep the exact path. The open network selects candidates first:
1. For each wanted skill, SQL applies openness, level, scope and discoverability.
2. Keep up to 200 per skill and 1,000 in all, ordered by common language, level fit and a per-viewer hash. Reserve half for people in nearby time zones, so overlap is not lost by chance.
3. Load free time and counts for those people only, then run the unchanged engine.
4. If the pool was cut, return `pool_limited: true` and say "from a selection of people".

Indexes: partial `member_skills (skill_id, level, membership_id)` for open teaching, and for learn-together; `learner_profiles (institution_id, department)` and `(country_code, city_key)`. Disable `graph/path`, organiser gaps and the full member list there. The SQL plan is untested.

## 7. Schema and API [P]

| Change | Detail |
| --- | --- |
| New `institutions` | name, city, country_code; unique by normalised name and country |
| New `learner_profiles` | One per user, all optional: institution_id, department (code), semester 1–12, city, country_code, `languages text[]`, `interests text[]`, discoverable_in, only_shared_language. Must be erased on account deletion (D63) |
| `member_skills.study_together` | boolean, default **false**; learn rows only |
| `memberships.preferred_relationship` | null, mentor, peer or exchange; private |
| `memberships.study_limit` | Not needed; fixed at 3 |
| `spaces.kind` | `private` (default) or `open` |
| `requests.kind`, `sessions.kind` | `teach` (default) or `together` |
| `recommendations.kind` | `helper` (default) or `peer`; add it to the unique constraint |

Values are text with checks, following the project's convention.

**Peer sessions.** Keep `teacher_id` internally as the host (the person who accepted). For `together`: skip the teaching limit and `teaching_counts`, let both record a level, and show no teacher. A nullable `teacher_id` is purer but touches far more code.

| API | Change |
| --- | --- |
| `GET`, `PUT /me/learner-profile` | New |
| `GET /institutions?query=` | New |
| `GET /spaces/{id}/suggestions` | New optional `relationship` (`any`, `mentor`, `peer`, `exchange`) and `scope`. Items gain `relationship` and `limitations`; new reasons `same_level`, `near_level`, `both_learning`, `shared_language`, `shared_interest`, `same_department`, `same_institution` |
| `POST /spaces/{id}/requests` | Optional `kind`, default `teach` |
| Session and request output | Add `kind`. **`teacher` and `teacher_id` become nullable: the only change that is not purely additive** |

The API is frozen by a test, so `docs/api/openapi.json` and the contract history change with it. Version `t1`, `c1` and the open network each need a decision-log entry.

**Order of work:** profile fields → peer engine and its benchmark → peer booking → combined list → open network last, after its safety decisions.
