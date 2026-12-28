# Phase 2: Discovery engine

| | |
| --- | --- |
| Status | In progress |
| Authorised | 28 December 2026. "Phase 1 is accepted, and I have merged PR #2. Proceed with Phase 2 according to the authoritative master roadmap." |
| Branch and pull request | `phase-2-discovery` |
| Starting commit | `9c338dd12198511d7286d1245ca1bb9eaab3b94a` |
| Final commit | Added at the end |

## 1. Readiness

- [x] Roadmap, decision log, handoff and technical documents read
- [x] Repository state verified: `main` is the merge of pull request 2 and matches the reviewed commit, `skill-sync/` matches `legacy-v0`, no open pull requests, Git identity correct
- [x] Earlier checks still pass: CI passed on the reviewed commit, and the documentation check reports no problems

## 2. Scope

**Roadmap section:** [Phase 2](../PEERLOOM_ROADMAP.md#phase-2-discovery-engine), [method](../PEERLOOM_ROADMAP.md#6-recommendation-and-graph-methodology), and the Phase 2 endpoints in the [API contract](../API_CONTRACT.md#phase-2)

**Included:** suggestions with reasons, related skills, gaps, the graph around a member, shortest paths, two-way swaps, "what if", organiser skill gaps, and the benchmark.

**Not included:** requests, sessions, completed links and unanswered requests (Phase 3), any interface, random-walk ranking, shared interests (not collected), and any learned model.

## 3. Dependencies

| Needs | State | If it is missing |
| --- | --- | --- |
| Profiles, spaces and permissions from Phase 1 | Merged | |
| Number of sessions each helper already has | Arrives in Phase 3 | It counts as zero in the product. The engine and benchmark support it now. |

New package: NetworkX, for tests only (D20, BSD licence).

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | Rules, weights and benchmark protocol written down | 2.4, 2.7 | |
| 2 | Engine: week, graph, suggestions, what-if and gaps | 2.1 to 2.6 | |
| 3 | Independent checker and generated spaces | 2.1 to 2.4, 2.6 | |
| 4 | Benchmark code committed, then run | 2.7, 2.9 | |
| 5 | Endpoints, permissions and stored suggestions | 2.5, 2.8 | |
| 6 | Verification, evidence and documents | All | |

## 5. Risks and questions

| Risk or question | Response or answer | Owner needed? |
| --- | --- | --- |
| Ranking could be tuned until it passes | Rules are committed before the first run. Any later change uses new seeds and keeps the old results. | No |
| A weak baseline would flatter Peerloom | Baselines use the same eligibility rules and spread ties fairly. A third one also avoids busy helpers. | No |
| Breaking ties by identifier sends everyone to the same person | Break ties by a fixed hash of both people | No, recorded as a decision |
| Goals are private | Only the goals of the person asking are ever loaded | No |
| "Hours both share" can be widened by claiming to be always free | Show at most three times. Recorded as a known limit. | No |

## 6. Acceptance

| ID | Result: passed, failed or not run | Evidence |
| --- | --- | --- |
| 2.1 | Not run | |
| 2.2 | Not run | |
| 2.3 | Not run | |
| 2.4 | Not run | |
| 2.5 | Not run | |
| 2.6 | Not run | |
| 2.7 | Not run | |
| 2.8 | Not run | |
| 2.9 | Not run | |
| 2.10 | Not run | |

## 7. Close-out

Completed at the end of the phase.
