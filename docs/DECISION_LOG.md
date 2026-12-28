# Decision log

**Status:** active. **Update when:** a decision affects scope, architecture, data, security, method or process.

Decisions D1 to D20 are in the [roadmap](PEERLOOM_ROADMAP.md#2-decision-log) and are not repeated here. **New decisions are recorded here, starting at D21.**

## Rules

- **Approved** means the owner decided it. **Working** means it may be refined with a stated reason.
- Entries are not rewritten. To change a decision, add a new one and mark the old one "Replaced by D…" in its status.
- Minor choices that are easy to reverse belong in the phase plan, not here.
- Only the owner can approve a change to scope, an acceptance threshold, cost or an external service.

## Decisions

| # | Date | Decision | Status | Reason and effect |
| --- | --- | --- | --- | --- |
| D21 | 2026-12-28 | The master roadmap is authoritative for scope, phases and acceptance criteria. Supporting documents refer to it. | Approved | Avoids conflicting copies. If two documents disagree, the roadmap wins until a decision changes it. |
| D22 | 2026-12-28 | Every phase follows the same steps before and after implementation | Approved | See the [phase procedure](phases/README.md) |
| D23 | 2026-12-28 | Phase 5 follows a fixed order: visual research, branding, isolated prototypes, owner visual approval, implementation, Playwright verification | Approved | See the [frontend roadmap](FRONTEND_ROADMAP.md) |
| D24 | 2026-12-28 | The intended design toolkit is Anthropic Frontend Design, Impeccable, Emil Kowalski's skills, Taste Skill, Playwright, and selected components from 21st.dev and React Bits | Approved | Nothing is installed yet. Each item is checked before use. |
| D25 | 2026-12-28 | Commits use the owner's Git identity, without unnecessary co-author trailers | Approved | Applies to new commits. Published history is not rewritten. |
| D26 | 2026-12-28 | Stable milestones are tagged. Where the working environment cannot push tags, the owner creates them. | Replaced by D27 | The owner published `legacy-v0` this way |
| D27 | 2026-12-28 | Tags and releases mark major milestones only: backend completion after Phase 3, and the final release. Other phases are preserved by commits, branches, pull requests and documents. Replaces D26. | Approved | Less work at each phase. The owner still creates tags where the environment cannot. |
| D28 | 2026-12-28 | Routine implementation choices inside an authorised phase need no separate approval | Approved | They are recorded in the phase plan or here |
| D29 | 2026-12-28 | Commits and pull requests also leave out session links | Approved | Extends D25 |
| D30 | 2026-12-28 | A member has one weekly limit for each space, stored on the membership and not on each skill | Working | A limit for each skill would triple the load on someone who teaches three |
| D31 | 2026-12-28 | Leaving or being removed deletes that person's skills, goals and free time in the space | Working | They could no longer see or delete it themselves. Membership and history remain. |
| D32 | 2026-12-28 | Someone who was removed can return only with an invite made after the removal | Working | Otherwise an old code would undo the removal |
| D33 | 2026-12-28 | Attempts are counted in PostgreSQL, in a small `rate_limits` table | Working | Works with several server processes, without adding another service |
| D34 | 2026-12-28 | Sample accounts have no password, cannot be edited, and cannot create or join other spaces | Working | The sample can always be reset without touching real data |
| D35 | 2026-12-28 | A skill added by an organiser stays in that space | Working | Moving it to the shared list would need moderation. Settles an open question in the database design. |
| D36 | 2026-12-28 | Only an organiser can rename a space or change its time zone | Working | The API contract already said so, but the permission table did not. A row was added. |

## Template for larger decisions

Use this below the table when one row is not enough.

```markdown
### D__: Title

- **Date and status:**
- **Context:** what forced the decision
- **Options:** what was considered
- **Decision:**
- **Consequences:** what becomes easier, harder or riskier
- **Evidence:** links to results
- **Replaces:** decision number, or none
```
