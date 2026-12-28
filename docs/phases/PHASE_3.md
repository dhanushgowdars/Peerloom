# Phase 3: Connections and sessions

| | |
| --- | --- |
| Status | Built and verified. Awaiting owner approval. |
| Authorised | 28 December 2026. "Phase 2 is accepted, and I have merged PR #3. Proceed with Phase 3 according to the authoritative committed roadmap." |
| Branch and pull request | `phase-3-sessions`, [pull request 4](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/pull/4) |
| Starting commit | `888b5ee16e0a7b2e085fa8d892c1e1db5a877f99` |
| Final commit | Code: `e4b5ff2bb4cb1e54562415682a377a517f2914c0`. Documents: the head of pull request 4. |

## 1. Readiness

- [x] Roadmap, decision log, handoff and technical documents read
- [x] Repository state verified: `main` is the merge of pull request 3 and matches the reviewed commit, `skill-sync/` matches `legacy-v0`, no open pull requests, Git identity correct
- [x] Earlier checks still pass: CI passed on the reviewed commit, and the documentation check reports no problems

## 2. Scope

**Roadmap section:** [Phase 3](../PEERLOOM_ROADMAP.md#phase-3-connections-and-sessions), [booking, swap and cancellation rules](../PEERLOOM_ROADMAP.md#7-booking-swap-and-cancellation-rules), and the Phase 3 endpoints in the [API contract](../API_CONTRACT.md#phase-3)

**Included:** requests, suggesting another time, swaps, sessions, seats, bookings, completion, reflections, cancellation, replacements, unanswered request counts, the completed lens of the graph, what happens to sessions when someone leaves, and session counts in the ranking.

**Not included:** any interface, email, chat, video, repeating sessions, a background worker, new ranking rules or weights, and reliability scores.

## 3. Dependencies

| Needs | State | If it is missing |
| --- | --- | --- |
| Profiles, permissions and events from Phase 1 | Merged | |
| Engine and suggestions from Phase 2 | Merged | |

No new packages.

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | Tables, constraints and state rules | 3.1, 3.3 | Yes |
| 2 | Requests, swaps and safe repeats | 3.1, 3.4, 3.5 | Yes |
| 3 | Sessions, seats, completion and cancellation | 3.1, 3.2, 3.6, 3.8 | Yes |
| 4 | Leaving a space, replacements, session counts in ranking, organiser counts | 3.7, 3.11 | Yes |
| 5 | Simultaneous requests, forced failures and clock changes | 3.2 to 3.5, 3.9, 3.10 | Yes |
| 6 | Workload-aware ranking checked in the real application | 2.7 in the product | Yes |
| 7 | Verification, evidence and documents | All | Yes |

## 5. Risks and questions

| Risk or question | Response or answer | Owner needed? |
| --- | --- | --- |
| Two bookings can deadlock while PostgreSQL checks for overlap | Lock both people in a fixed order just before booking. The constraint stays as the final guarantee. | No |
| "Sessions this week" was never defined, because none existed | Sessions a helper has agreed to teach in the next seven days. A calendar week would ignore next week's bookings on a Friday. Weights and rules do not change. | Reported for approval |
| Weekly limits when booking | Counted for the calendar week of the session, in the space's time zone | Reported for approval |
| Product ranking could differ from the benchmark | Run the benchmark's simulated week through the real API, and require the same choices | No |
| Expiry without a background worker | A request past its time is always treated as expired. The change is stored when its owner next looks. | No |
| Someone leaves while others are booking with them | Both wait for the same membership row | No |

## 6. Acceptance

| ID | Result: passed, failed or not run | Evidence |
| --- | --- | --- |
| 3.1 | Passed | Every action in every state, 175 cases |
| 3.2 | Passed | 100 runs of 50 connections |
| 3.3 | Passed | 100 runs, and 100 more with only the database constraint |
| 3.4 | Passed | Errors and lost connections at every write and at the commit |
| 3.5 | Passed | In a row and at the same moment |
| 3.6 | Passed | Checked on every cancellation in the session tests |
| 3.7 | Passed | 12 random groups. Each replacement was then booked. |
| 3.8 | Passed | No stored value of the other half changes |
| 3.9 | Passed | New York, London and Kolkata |
| 3.10 | Passed | Exact events compared for each action |
| 3.11 | Passed | Hidden text never reaches an organiser |

Details are in the [evidence](../evidence/phase-3/README.md). Criterion 2.7 is unchanged and still passes in the benchmark. The product now makes the same choices as the benchmark in all 40 spaces compared.

## 7. Close-out

- **What changed from the plan, and why:** three endpoints were added, because the approved rules needed them (D58). Finding replacements was made faster after measuring it with 1,000 sessions.
- **Decisions recorded:** D47 to D58
- **Documents updated:** roadmap header and known limits, product specification status, architecture, database, API, recommendation engine, security, testing, frontend roadmap, decision log, handoff and READMEs. Acceptance criteria and the permission table are unchanged.
- **CI status:** see the [evidence](../evidence/phase-3/README.md)
- **Known problems:**
  - Nobody is told about a request or cancellation until they look.
  - Replacement times can suggest when a helper is busy. Listed for the Phase 6 security review.
  - A session stays confirmed if its teacher leaves before saying that it happened.
- **Not verified:** anything about real people, Windows, macOS, and an independent security review
- **Owner approval needed for:** decisions D48 to D58, merging, and the `m3-sessions` tag. Then authorising Phase 4.
