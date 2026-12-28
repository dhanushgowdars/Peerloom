# Phase 4: Plain walkthrough and backend completion

| | |
| --- | --- |
| Status | Built and verified. Awaiting the owner's walkthrough and approval. |
| Authorised | 28 December 2026. "Phase 3 is accepted, and I have merged PR #4. Proceed with Phase 4 according to the authoritative committed roadmap." The owner also authorised account management, a security review, and work on the recorded limits. |
| Branch and pull request | `phase-4-backend-completion`, [pull request 5](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/pull/5) |
| Starting commit | `d530dd8055fcdef4c97082579a822a3f20e37be4` |
| Final code commit | `b600af8c19bbb441a3d3b280d8da01ada313d3e2` |

## 1. Readiness

- [x] Roadmap, decision log, handoff, architecture, security and earlier evidence read
- [x] Repository state verified: `main` is the merge of pull request 4 and matches the reviewed commit, `skill-sync/` matches `legacy-v0`, no open pull requests, Git identity correct
- [x] Earlier checks still pass: CI passed on the reviewed commit
- [ ] The tag `m3-sessions` is **not published yet**. It belongs on `d530dd8`. This does not block the work.

## 2. Scope

**Roadmap section:** [Phase 4](../PEERLOOM_ROADMAP.md#phase-4-plain-walkthrough)

**Included:**

- Changing a password or email, signing out other devices, and deleting an account
- The recorded limits: sign-in blocked by someone else, private text in logs, inferring free time, sessions never settled, history after leaving, levels, and session tokens
- An internal security review, with attack tests
- A committed API description, with a check in CI
- Installation, migration, backup and restore checks
- **The plain interface that criteria 4.1 to 4.3 need.** It has no visual design. It exists to prove the API in a browser and to let the owner try the journey for 4.5.
- A map from the interface to the API, for Phase 5

**Not included:** any design work, new ranking rules or weights, email, messaging, live updates, data export, hosting, and an independent security audit.

## 3. Dependencies

| Needs | State | If it is missing |
| --- | --- | --- |
| Backend from Phases 1 to 3 | Merged | |
| The owner's own walkthrough, for 4.5 | After this work | 4.5 and 4.6 stay "not run" |

New packages, all in `frontend/`: React (interface, D5), Vite and TypeScript (build), Playwright (browser tests, D24). MIT or Apache 2.0. No new backend packages.

## 4. Work steps

| Step | Result | Criteria | Done |
| --- | --- | --- | --- |
| 1 | Plan and proposed decisions, before any code | | Yes |
| 2 | Account changes, deletion, sign-in protection and session tokens | | Yes |
| 3 | Sessions that nobody settles, and what is waiting for someone | 3.1, 3.10 again | Yes |
| 4 | Security review, attack tests and fixes | | Yes |
| 5 | API description, correct error descriptions, check in CI | 4.4 | Yes |
| 6 | Installation, upgrade, backup and restore | | Yes |
| 7 | Plain interface and browser tests, with no outside network | 4.1 to 4.3 | Yes |
| 8 | Map for Phase 5, evidence and documents | All | Yes |

## 5. Risks and questions

### Decisions D48 to D58 against the approved requirements

All fit the roadmap. One gap was found: **D52 lets a session stay `confirmed` for ever** when someone does not answer. D61 proposes how to close it. D53 is examined below, and stays.

### Proposed changes to approved behaviour

Written before the code. The owner has since approved both decisions in the [decision log](../DECISION_LOG.md).

| Topic | Today | Proposed |
| --- | --- | --- |
| Sessions nobody settles | `confirmed` for ever | After 14 days without a decision, a session becomes `unconfirmed`, which is final (D61). It never counts as completed. |
| Deleting an account | Not possible | Everything private is deleted. Past sessions stay for the other people, with "Former member" in place of the name (D63). |
| A space with one person | Its only organiser cannot leave | Leaving is still refused. Deleting the account closes the space (D63). |

### Limits reviewed

| Limit | Response |
| --- | --- |
| Someone can block another person's sign-in | A browser that has signed in before gets its own allowance, so strangers cannot use it up (D62) |
| PostgreSQL can quote a refused row in its log | Set in the supplied database, and checked by a new command before deployment |
| Free time can be inferred | The permission table lets members see the hours they share, so repeated questions will always reveal some. Measure how much, check that nobody reveals anything by default, and explain it in the interface. |
| Is completing a session enough evidence for a higher level? | No. Completion alone never changes a level. Only the learner's own statement does, it is always labelled self-reported, and a new offer starts closed. No change to D53. |
| Notifications | The roadmap puts these in the interface. One read-only count of what is waiting is enough. No new table, worker or message (D64). |

## 6. Acceptance

| ID | Result: passed, failed or not run | Evidence |
| --- | --- | --- |
| 4.1 | Passed | [Evidence](../evidence/phase-4/README.md#acceptance-criteria) |
| 4.2 | Passed | [Evidence](../evidence/phase-4/README.md#acceptance-criteria) |
| 4.3 | Passed | [Evidence](../evidence/phase-4/README.md#acceptance-criteria) |
| 4.4 | Passed | [Evidence](../evidence/phase-4/README.md#acceptance-criteria) |
| 4.5 | Not run | Needs the owner |
| 4.6 | Not run | Follows 4.5 |

## 7. Close-out

- [x] Evidence saved, including the faults that were found
- [x] Technical documents, roadmap, decision log and handoff updated
- [x] Pull request opened, and CI passed on the code commit
- [ ] The owner completes the [walkthrough](../OWNER_WALKTHROUGH.md) (4.5), and each issue is handled (4.6)
- [x] The owner approved D61 and D63 on 28 December 2026
- [ ] The owner merges

**Differences from the plan:** none in scope. The deployment check, and the backup test in CI, are new commands that the plan described only as checks.
