# Phase procedure

Every phase follows these steps. Scope and acceptance criteria come from the [master roadmap](../PEERLOOM_ROADMAP.md#10-phases-and-acceptance-criteria).

## Status

| Phase | Status | Plan | Evidence | Tag |
| --- | --- | --- | --- | --- |
| Legacy | Preserved | None needed | [Phase 0 evidence](../evidence/phase-0/README.md) | `legacy-v0`, published |
| 0. Honest baseline | Complete, merged as `471d6af` | [Record](PHASE_0.md) | [Evidence](../evidence/phase-0/README.md) | `m0-baseline`, published |
| 1. Foundation | Complete, merged as `9c338dd` | [Plan](PHASE_1.md) | [Evidence](../evidence/phase-1/README.md) | None |
| 2. Discovery engine | Complete, merged as `888b5ee` | [Plan](PHASE_2.md) | [Evidence](../evidence/phase-2/README.md) | None |
| 3. Connections and sessions | Complete, merged as `d530dd8` | [Plan](PHASE_3.md) | [Evidence](../evidence/phase-3/README.md) | `m3-sessions`, not published yet |
| 4. Plain walkthrough and backend completion | **Awaiting the owner** in pull request 5: approval, and the walkthrough for 4.5 | [Plan](PHASE_4.md) | [Evidence](../evidence/phase-4/README.md) | None |
| 5. Premium frontend | **Design rejected** (D71). [Concept A](../design/v2/README.md) chosen (D74). Built with the complete scope, below. | [Plan](PHASE_5.md) | [Evidence](../evidence/phase-5/README.md) | None |
| Complete scope (D75) | **Built, awaiting the owner:** the look (C38), and the pull request | [Plan](../COMPLETE_SCOPE.md), [progress](COMPLETE_SCOPE_PROGRESS.md) | [Evidence](../evidence/complete/README.md) | None |
| 6. Core release | Not authorised | | | `v1.0.0` |
| 7. Round planner | Separate approval needed | | | `v1.1.0` |

## Before implementation

- [ ] The owner has authorised this phase in writing.
- [ ] Read the [master roadmap](../PEERLOOM_ROADMAP.md), [decision log](../DECISION_LOG.md) and [handoff](../HANDOFF.md).
- [ ] Verify the repository: branch, latest `main`, clean working tree, Git identity, open pull requests, and that earlier checks still pass.
- [ ] Create `PHASE_<number>.md` from the [template](TEMPLATE.md), or update it.
- [ ] Confirm scope, dependencies and acceptance criteria in the plan. Ask the owner about anything that would change them.

No code is written until all five are done.

## After implementation

- [ ] Run the relevant tests and check the behaviour in the running product.
- [ ] Save actual results and the commands to repeat them in the [evidence folder](../evidence/README.md), including failures.
- [ ] Update the roadmap header and the status table above.
- [ ] Update the technical documents that the work affected.
- [ ] Record important decisions in the [decision log](../DECISION_LOG.md).
- [ ] Update the [handoff](../HANDOFF.md).
- [ ] Commit and push the verified work.
- [ ] Report exact commit hashes, CI status and anything not verified.
- [ ] Stop at the owner approval checkpoint.

## Git rules

- One branch and one pull request for each phase, with small commits that each make sense alone.
- Commits use the owner's configured identity, without unnecessary co-author trailers or session links.
- Published history is never rewritten. Mistakes are corrected with new commits.
- Only the owner merges to `main`.
- Tags and releases mark major milestones only, as shown in the status table. If the working environment cannot push tags, give the owner the exact commit and commands.
