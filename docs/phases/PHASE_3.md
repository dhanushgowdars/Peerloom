# Phase 3: Connections and sessions

| | |
| --- | --- |
| Status | In progress |
| Authorised | 28 December 2026. "Phase 2 is accepted, and I have merged PR #3. Proceed with Phase 3 according to the authoritative committed roadmap." |
| Branch and pull request | `phase-3-sessions` |
| Starting commit | `888b5ee16e0a7b2e085fa8d892c1e1db5a877f99` |
| Final commit | Added at the end |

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
| 1 | Tables, constraints and state rules | 3.1, 3.3 | |
| 2 | Requests, swaps and safe repeats | 3.1, 3.4, 3.5 | |
| 3 | Sessions, seats, completion and cancellation | 3.1, 3.2, 3.6, 3.8 | |
| 4 | Leaving a space, replacements, session counts in ranking, organiser counts | 3.7, 3.11 | |
| 5 | Simultaneous requests, forced failures and clock changes | 3.2 to 3.5, 3.9, 3.10 | |
| 6 | Workload-aware ranking checked in the real application | 2.7 in the product | |
| 7 | Verification, evidence and documents | All | |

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
| 3.1 | Not run | |
| 3.2 | Not run | |
| 3.3 | Not run | |
| 3.4 | Not run | |
| 3.5 | Not run | |
| 3.6 | Not run | |
| 3.7 | Not run | |
| 3.8 | Not run | |
| 3.9 | Not run | |
| 3.10 | Not run | |
| 3.11 | Not run | |

Criterion 2.7 is also checked again, in the product.

## 7. Close-out

Completed at the end of the phase.
