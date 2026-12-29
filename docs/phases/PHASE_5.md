# Phase 5: Premium frontend

| | |
| --- | --- |
| Status | Built and verified, but **the owner rejected the visual design** on 29 December 2026 (D71). Concept A of the [second round](../design/v2/README.md) was chosen (D74). |
| Authorised | 28 December 2026, by the owner in the development session, ahead of the Phase 4 walkthrough |
| Branch and pull request | `design/peerloom-frontend`, which builds on pull request 5 |
| Starting commit | `272241b3552246dd0ff257e7c3f7e68f47c2a80f`, the head of pull request 5. All seven of its CI jobs passed. |
| Final commit | `1617628b52b4952e3e149332821f40277603175d` for the code |

## 1. Readiness

- [x] Roadmap, decision log, handoff, Phase 4 evidence, API contract and interface map read
- [x] Starting commit is pushed, and its CI passed
- [x] Working tree clean, and Git author and committer are the owner's identity
- [x] `main` and `phase-4-backend-completion` are not changed by this work

## 2. Scope

**Roadmap section:** [Phase 5](../PEERLOOM_ROADMAP.md#phase-5-premium-frontend), and the [frontend requirements](../PEERLOOM_ROADMAP.md#8-frontend-requirements).

**Included:** two rendered directions, a design system, the public pages, all authenticated pages against the real API, responsive and accessible behaviour, browser verification, a visual critique, and documentation.

**Not included:** any change to the backend, the API, the ranking or the benchmark. No email, chat, live updates, profile pictures, analytics or deployment. Criteria 4.5 and 4.6 stay open for the owner.

### How this differs from the roadmap's gates

The roadmap puts an owner's choice after 5a and an approval after 5b. The owner is away and asked for a provisional choice, so the gates move to the end of the phase (D66). Both directions are kept, so the choice can be reversed. The owner asked for at least two directions instead of three.

## 3. Dependencies

| Needs | State | If it is missing |
| --- | --- | --- |
| Frozen API | Ready | |
| Browser journeys from Phase 4 | Ready | |
| Design guidance | Read from the official repositories. See [research](../design/research/README.md). | Continue without it |

| New package | Why | Licence | Reaches people's browsers |
| --- | --- | --- | --- |
| `@fontsource-variable/podkova` | Headings, without an outside font service | OFL 1.1 | Font files only |
| `@fontsource-variable/atkinson-hyperlegible-next` | All other text | OFL 1.1 | Font files only |
| `@axe-core/playwright` | Accessibility checks in the browser tests (criterion 5.4) | MPL 2.0 | No |

No component, animation, graph or icon library is added.

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | This plan, and the baseline | | Yes |
| 2 | Research, and two directions rendered with the same content | | Yes |
| 3 | Design system: tokens, type, threads, controls, dialogs, states | 5.5, 5.8 | Yes |
| 4 | Public pages: landing, how it works, sign in, register | 5.7 | Yes |
| 5 | Home, discovery, person and graph | 5.1, 5.3, 5.6 | Yes |
| 6 | Spaces, people, organiser tools and connections | 5.1 | Yes |
| 7 | Requests, sessions, profile and account | 5.1 | Yes |
| 8 | Phone layouts, keyboard, motion | 5.2, 5.3, 5.8 | Yes |
| 9 | Browser verification, critique of real screenshots, and refinement | 5.1 to 5.8 | Yes |
| 10 | Documents, screenshots, demo sequence, handoff | | Yes |

## 5. Risks and questions

| Risk or question | Response or answer | Owner needed? |
| --- | --- | --- |
| The walkthrough finds that the journey itself is not useful | The roadmap says to revise the product first. This work stays on its own branch until then. | Yes |
| A restyled page loses a feature | Every Phase 4 browser journey is kept, and a table lists every feature | |
| The design looks generated | Refuse the common defaults listed in the research, and judge real screenshots | Yes, at the end |
| The graph shows more than people may see | It draws only what `graph` returns for the reader | |

## 6. Acceptance

The roadmap's criteria, unchanged.

| ID | Result: passed, failed or not run | Evidence |
| --- | --- | --- |
| 5.1 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.2 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.3 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.4 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.5 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.6 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.7 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |
| 5.8 | Passed | [Evidence](../evidence/phase-5/README.md#acceptance-criteria) |

The owner also asked for these in this phase:

| Request | Result |
| --- | --- |
| Two different rendered directions, compared, with a recorded choice | Done: [directions](../design/directions/README.md), D67 |
| Checked at 1534 × 729, 1366 × 768, 1440 × 900, 390 × 844 and 360 × 800 | Passed |
| At least one refinement pass from real screenshots | Done: [what was found](../evidence/phase-5/README.md#faults-found-by-looking-and-testing) |
| Backend tests, benchmark, API description and backup unchanged | Passed. CI repeats the backup and restore. |
| No button without a function, and no invented numbers, people or claims presented as real | Checked by reading every page. Each button calls the real API. |

### Corrective milestone 5R

The results above are about behaviour, access and speed. They did not make the design acceptable. The owner asked for a different direction, on the branch `design/peerloom-v2`:

- [x] Real products looked at, and a [reference board](../design/v2/README.md#reference-board) written
- [x] Two different concepts, four working pages each
- [x] [Critique and corrections](../design/v2/README.md#critique-and-corrections) from pictures at three sizes
- [x] The owner chose A, with B's table and week (D74)
- [ ] The chosen concept is built on all 22 screens, and every criterion is checked again

## 7. Close-out

- [x] Evidence, screenshots and the table of features saved
- [x] Decision log, frontend roadmap, interface map and handoff updated
- [x] Draft pull request opened, on top of pull request 5
- [ ] The owner completes the [walkthrough](../OWNER_WALKTHROUGH.md) for 4.5 and 4.6, and merges pull request 5
- [x] The owner looked at [the design](../DEMO.md#for-the-owner-accept-or-change-the-design), and rejected it (D71)
- [ ] The owner merges

**Differences from the plan:** the first four frontend commits do not build one by one, because files arrived in several commits. From `9aa0158` onwards every commit builds.
