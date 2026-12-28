# Phase 2: Discovery engine

| | |
| --- | --- |
| Status | Complete. Approved and merged on 28 December 2026 as `888b5ee16e0a7b2e085fa8d892c1e1db5a877f99`. |
| Authorised | 28 December 2026. "Phase 1 is accepted, and I have merged PR #2. Proceed with Phase 2 according to the authoritative master roadmap." |
| Branch and pull request | `phase-2-discovery`, [pull request 3](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/pull/3) |
| Starting commit | `9c338dd12198511d7286d1245ca1bb9eaab3b94a` |
| Final commit | Code: `bcc3257951fed1687e01b9784b2c1686c9e8f761`. Documents: the head of pull request 3. |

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
| 1 | Rules, weights and benchmark protocol written down | 2.4, 2.7 | Yes |
| 2 | Engine: week, graph, suggestions, what-if and gaps | 2.1 to 2.6 | Yes |
| 3 | Independent checker and generated spaces | 2.1 to 2.4, 2.6 | Yes |
| 4 | Benchmark code committed, then run | 2.7, 2.9 | Yes |
| 5 | Endpoints, permissions and stored suggestions | 2.5, 2.8 | Yes |
| 6 | Verification, evidence and documents | All | Yes |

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
| 2.1 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.2 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.3 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.4 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.5 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.6 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.7 | Passed, in the benchmark. Not yet true in the product, because sessions are not counted until Phase 3. | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.8 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.9 | Passed | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |
| 2.10 | Does not apply. Random-walk ranking was not tried (D40). | [Evidence](../evidence/phase-2/README.md#acceptance-criteria) |

## 7. Close-out

- **What changed from the plan, and why:** an extra benchmark run was added after the first, to show what happens while session counts are unknown. It is labelled as an addition.
- **Decisions recorded:** D37 to D46. The owner also approved D30, D31, D32 and D36.
- **Documents updated:** roadmap header and known limits, product specification, architecture, database, API, recommendation engine, security, testing, frontend roadmap, decision log, handoff and README. Acceptance criteria are unchanged.
- **CI status:** passing. See the [evidence](../evidence/phase-2/README.md).
- **Known problems:**
  - Load is not spread better than baseline B until Phase 3 counts sessions.
  - A member can learn more of a helper's week by entering many different free times.
  - Both are in the roadmap's list of [known limits](../PEERLOOM_ROADMAP.md#known-limits-and-where-they-belong).
- **Not verified:** anything about real people, Windows, macOS, and an independent security review
- **Owner approval needed for:** the ranking rules, then authorising Phase 3
