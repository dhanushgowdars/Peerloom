# Phase 5: Premium frontend

| | |
| --- | --- |
| Status | In progress. **Provisional** until the owner accepts Phase 4 and approves this frontend. |
| Authorised | 28 December 2026, by the owner in the development session, ahead of the Phase 4 walkthrough |
| Branch and pull request | `design/peerloom-frontend`, which builds on pull request 5 |
| Starting commit | `272241b3552246dd0ff257e7c3f7e68f47c2a80f`, the head of pull request 5. All seven of its CI jobs passed. |
| Final commit | Added at the end |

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
| 1 | This plan, and the baseline | | |
| 2 | Research, and two directions rendered with the same content | | |
| 3 | Design system: tokens, type, threads, controls, dialogs, states | 5.5, 5.8 | |
| 4 | Public pages: landing, how it works, sign in, register | 5.7 | |
| 5 | Home, discovery, person and graph | 5.1, 5.3, 5.6 | |
| 6 | Spaces, people, organiser tools and connections | 5.1 | |
| 7 | Requests, sessions, profile and account | 5.1 | |
| 8 | Phone layouts, keyboard, motion | 5.2, 5.3, 5.8 | |
| 9 | Browser verification, critique of real screenshots, and refinement | 5.1 to 5.8 | |
| 10 | Documents, screenshots, demo sequence, handoff | | |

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
| 5.1 | Not run | |
| 5.2 | Not run | |
| 5.3 | Not run | |
| 5.4 | Not run | |
| 5.5 | Not run | |
| 5.6 | Not run | |
| 5.7 | Not run | |
| 5.8 | Not run | |

The owner also asked for these in this phase:

| Request | Result |
| --- | --- |
| Two different rendered directions, compared, with a recorded choice | Not run |
| Checked at 1534 × 729, 1366 × 768, 1440 × 900, 390 × 844 and 360 × 800 | Not run |
| At least one refinement pass from real screenshots | Not run |
| Backend tests, benchmark, API description and backup unchanged | Not run |
| No button without a function, and no invented numbers, people or claims presented as real | Not run |

## 7. Close-out

Completed at the end of the phase.
