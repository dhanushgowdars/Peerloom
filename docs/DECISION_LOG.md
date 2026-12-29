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
| D30 | 2026-12-28 | A member has one weekly limit for each space, stored on the membership and not on each skill | Approved with Phase 1 | A limit for each skill would triple the load on someone who teaches three |
| D31 | 2026-12-28 | Leaving or being removed deletes that person's skills, goals and free time in the space | Approved with Phase 1 | They could no longer see or delete it themselves. Membership and history remain. |
| D32 | 2026-12-28 | Someone who was removed can return only with an invite made after the removal | Approved with Phase 1 | Otherwise an old code would undo the removal |
| D33 | 2026-12-28 | Attempts are counted in PostgreSQL, in a small `rate_limits` table | Working | Works with several server processes, without adding another service |
| D34 | 2026-12-28 | Sample accounts have no password, cannot be edited, and cannot create or join other spaces | Working | The sample can always be reset without touching real data |
| D35 | 2026-12-28 | A skill added by an organiser stays in that space | Working | Moving it to the shared list would need moderation. Settles an open question in the database design. |
| D36 | 2026-12-28 | Only an organiser can rename a space or change its time zone | Approved with Phase 1 | The API contract already said so, but the permission table did not. A row was added. |
| D37 | 2026-12-28 | Leaving a space, removing someone and anything else that deletes data needs a clear confirmation in the interface | Approved | The owner asked for it when accepting D31. The [frontend roadmap](FRONTEND_ROADMAP.md#confirming-permanent-actions) says what each must show. |
| D38 | 2026-12-28 | Rank with Peerloom rules, version 1, rather than baseline B | Working | It met criterion 2.7 on its first run. Its limits are in the [evidence](evidence/phase-2/README.md). |
| D39 | 2026-12-28 | Order equal scores by a hash of both people, not by identifier | Working | A plain identifier would send everyone with a tie to the same helper |
| D40 | 2026-12-28 | Random-walk ranking was not tried | Working | The simple rules met the target, and the simplest rule of all spreads load best. More complexity has nothing to fix. |
| D41 | 2026-12-28 | Use a related skill only when nobody can be suggested for the wanted one | Working | Keeps results honest and easy to explain |
| D42 | 2026-12-28 | Never return scores. Return the order, the reasons and the warnings. | Working | A number would look like a match percentage |
| D43 | 2026-12-28 | "No times in common" and "no free time entered" give the same answer about someone else | Working | The difference would reveal something about that person's private week |
| D44 | 2026-12-28 | Only the learning list decides what someone wants. A goal raises a skill on it, and never adds one. | Working | Goals are private, and one list is easier to understand. Any skill can still be searched for directly. |
| D45 | 2026-12-28 | Keep only the latest suggestion for each person and skill, for 30 days, without goal text or times | Working | Enough to trace a result. Settles an open question in the database design. |
| D46 | 2026-12-28 | `organiser` may call `discovery` | Working | Both need the same picture of a space |
| D47 | 2026-12-28 | The Phase 2 ranking weights, confirmation requirements and recorded limits are accepted | Approved | The owner said so when authorising Phase 3. Applies to D37 and D38. |
| D48 | 2026-12-28 | In the ranking, "sessions this week" means sessions a helper has agreed to teach in the next seven days | Working | It had no definition while every count was zero. A calendar week would ignore next week's bookings on a Friday. No weight or rule changed. |
| D49 | 2026-12-28 | A weekly limit is enforced when booking, for the calendar week of the session in the space's time zone | Working | It is easy to explain, and gives the same answer whenever it is checked. An extra learner in an open seat adds nothing. |
| D50 | 2026-12-28 | Idempotency keys are kept for 24 hours, and deleted when someone leaves the space | Working | Long enough for a lost connection, and the stored answers contain private text. Settles an open question in the database design. |
| D51 | 2026-12-28 | Leaving or being removed cancels sessions the person would teach, gives up their seats and closes their waiting requests, all with the removal | Working | Nobody is left with a session that cannot happen. Past sessions stay, without the person's own notes and messages. |
| D52 | 2026-12-28 | A session becomes `not_held` when the teacher and every learner still in the space say that it did not happen | Working | The roadmap defines only completion. This is stricter, so one silent learner keeps the question open. |
| D53 | 2026-12-28 | A new level is applied only when the session is completed. It never lowers a level. Reaching the target ends the wish to learn, and the skill is kept as closed to requests. | Working | Levels stay the learner's own statement, and nobody starts receiving requests without choosing to |
| D54 | 2026-12-28 | A request may be for a time outside someone's listed free time. The other person's bookings are checked only when they accept. | Working | Free time is a guide. Checking earlier would let anyone test when another person is busy. |
| D55 | 2026-12-28 | Expiry is applied when read, and stored when someone involved next looks, as an event with no actor | Working | Correct at every moment without a background worker |
| D56 | 2026-12-28 | Replacements that keep the original time come first, then open seats before people, then the usual ranking order. The teacher who cancelled is not suggested again. | Working | Keeps the learner's plan, and an open seat needs no answer from anyone. Ranking weights are not used differently. |
| D57 | 2026-12-28 | A deadlock is retried twice, then reported as `try_again` | Working | The locking order should prevent them, so this is a second line of defence |
| D58 | 2026-12-28 | Three endpoints were added to the contract: withdraw a swap, keep half a swap, and preview leaving | Working | Section 7 of the roadmap and D37 need them, but the list of endpoints did not have them |
| D59 | 2026-12-28 | D48 to D58 are accepted | Approved | The owner accepted Phase 3 with them |
| D60 | 2026-12-28 | Changing a password or email, or deleting an account, needs the current password. A change signs the person out everywhere else and gives this browser a new token. | Working | A stolen session cannot take over the account. There is no email service, so a new address is not checked. That must change before public hosting. |
| D61 | 2026-12-28 | A session that is still `confirmed` 14 days after it ended becomes `unconfirmed`, which is final. Adds one state to section 7 of the roadmap. | Approved | Nobody can say for certain what happened, so it is neither completed nor "not held". Conflicting answers stay visible. Stored when someone involved looks, like D55. The owner asked that people see the deadline, and that an unconfirmed session adds nothing to completion or skills. |
| D62 | 2026-12-28 | A browser that has signed in to an account before has its own limit on wrong passwords, and ignores the limit shared by everyone else | Working | Strangers could use up the shared limit to block someone. A new browser can still be blocked for up to 15 minutes. |
| D63 | 2026-12-28 | Deleting an account leaves every space, then erases the name, email, password and sign-ins. Past sessions and history remain as "Former member". It is refused while others depend on the person as their only organiser. A space with nobody else is closed. | Approved | Other people keep their own learning history, without the identity of the person who left. The owner asked for clear guidance on handing a space over first. |
| D64 | 2026-12-28 | Show what is waiting for someone with one read-only count, instead of notifications | Working | The roadmap asks for this in the interface only. Nothing is sent or stored. |
| D65 | 2026-12-28 | Someone who leaves a space keeps their name in past sessions, for the people who took part | Working | They already knew it. Only deleting the account removes it. |
| D66 | 2026-12-28 | Phase 5 starts provisionally before the walkthrough for 4.5 and 4.6, on its own branch. The gates after 5a and 5b move to the end of the phase. | Approved | The owner authorised it while away. Nothing is merged, both directions are kept, and the walkthrough stays open. |
| D67 | 2026-12-28 | Direction A, "Warp and weft", over direction B, "Lines" | Provisional | The [comparison](design/directions/README.md) gives the reasons. Two colours replace the single thread colour that the roadmap suggested: saffron for what is offered, petrol for what is wanted. Madder red stays reserved for change and warnings. The owner decides at the end. |
| D68 | 2026-12-28 | Members are shown with a woven swatch, worked out from their identifier | Working | There are no profile pictures, by decision. A swatch helps people recognise each other, and reveals nothing. "Former member" has none. |
| D69 | 2026-12-28 | Fonts are bundled with the interface, and no component, icon or animation library is added | Working | The demonstration must work without a network. Icons are 33 drawings copied from Lucide under its ISC licence. |
| D70 | 2026-12-28 | The browser remembers only that someone has signed in before, as one word without a name | Working | A new visitor sees the first page at once, and someone who returns does not see it flash. It is removed at sign-out. |
| D71 | 2026-12-29 | "Warp and weft" is rejected, with its serif type, checked swatches and woven strips. This ends D67 and D68. | Approved | The owner looked at it and found it basic and dated. The code stays on `design/peerloom-frontend`, because its behaviour and tests are kept. |
| D72 | 2026-12-29 | Two new concepts of four pages each are built, and no other screen is restyled until the owner chooses one | Approved | The [second round](design/v2/README.md) has the reference board and the comparison. Passing tests do not count as visual acceptance. |
| D73 | 2026-12-29 | The concepts may use small, maintained component packages. This replaces that part of D69. Fonts stay bundled. | Provisional | The owner asked for professional components. Each is pinned, has a licence that allows it, and ran no install script. Only the chosen concept's packages stay. |
| D74 | 2026-12-29 | Concept A, "Portraits", is the visual identity. B's comparison table becomes A's list view, and B's week an extra view for agreeing a time. | Approved | The owner chose it. The wider product scope is a [proposal](COMPLETE_SCOPE.md) and waits for approval. |
| D75 | 2026-12-29 | The [complete scope](COMPLETE_SCOPE.md) is the plan of record, with its 38 criteria. It is built on `peerloom-complete` in waves by parallel workers. | Approved | The owner approved it with the recommended answers. Public deployment stays a separate decision. |
| D76 | 2026-12-29 | Replaces "a learning network for one class, club or cohort". Communities stay private and stay the default. Discovery beyond them is a separate part that people switch on. | Approved | The owner wants people to find partners in other colleges and countries. |
| D77 | 2026-12-29 | Replaces the rejection of public profiles. A discoverable profile is off by default and visible only to signed-in people who also switched it on. People who both agree get a private pair. | Approved | A pair reuses every existing check, and shows nothing to anyone who has not agreed. |
| D78 | 2026-12-29 | Replaces the rejection of points and streaks. XP is limited, counted once, never spent and never used in matching. Streaks are private. Leaderboards are for one community and joined by choice. College and worldwide boards are deferred. | Approved | The limits are in section 13 of the complete scope. XP shows effort, not skill. |
| D79 | 2026-12-29 | Adds to "a helper must be at least one level above". That rule is unchanged for helpers. Learning together is a separate kind of partner with its own rules and benchmark. | Approved | Two beginners had no way to find or book each other. |
| D80 | 2026-12-29 | Replaces the two shared sample accounts of D16 and D34 for visitors. Each guest gets a private copy. The shared accounts stay for developers, in demo mode only. | Approved | Visitors could read and change what others wrote. |
| D81 | 2026-12-29 | Replaces "a count instead of notifications" in D64. There is a short list in the app. No email. | Approved | People need to see an answer without searching for it. |
| D82 | 2026-12-29 | Replaces "no profile pictures". A person may choose one of 24 drawings. Initials are the default, nothing is suggested, and nothing is uploaded. | Approved | A drawing implies looks, faith or gender, so only the person can choose it. |
| D83 | 2026-12-29 | Replaces the part of D63 that keeps meeting links. The links of a teacher who deletes their account are cleared. | Approved | A personal meeting room can identify someone. |
| D84 | 2026-12-29 | A production server refuses discovery and guests, unless it states that it holds only guests. | Approved | The safeguards for strangers do not exist yet: confirmed email, someone who handles reports, and advice on younger users. |
| D85 | 2026-12-29 | A block works where it was made: in discovery or in communities. It works everywhere only between people who were in a pair, because they know both names. | Replaced by D89 | Otherwise anyone could find out who is behind a public name by blocking and looking who disappears (independent review). |
| D86 | 2026-12-29 | A private pair shows a partner only what the person shows in discovery, and the time zone. | Approved, extended by D90 | Agreeing to connect is not agreeing to show what was hidden. Two people cannot agree on times without the time zone. |
| D87 | 2026-12-29 | Anyone signed in can search YouTube for any subject, through the official YouTube Data API. The 76 checked lessons stay as they are and stay apart. What YouTube finds is labelled as not reviewed. | Approved | The owner asked for it. YouTube's rules forbid mixing its results with others or changing them. |
| D88 | 2026-12-29 | One key serves everyone, so searches are shared, kept for 7 days and limited: 90 a day for the server, 10 for a person, and 10 for all guests together. Details of a video are read again or cleared before 30 days. | Working | YouTube allows a project 100 searches a day and 30 days of storage ([evidence](evidence/complete/README.md#final-refinements)). Without a key or quota, the checked lessons and a link to YouTube still work. |
| D89 | 2026-12-29 | Replaces D85. A block works for the whole account, wherever it was made: no suggestions, no contact, no requests, swaps or private pairs. Both stay in the communities they share, and past sessions remain. | Approved | The owner chose safety over hiding that a public name and a member are the same person. The dialog says what a block does. |
| D90 | 2026-12-29 | Extends D86. In a private pair, each person has the name they chose for discovery, and never the name of their account. The time zone stays. | Approved | Agreeing to connect is not agreeing to give a real name. |
| D91 | 2026-12-29 | Finishing a video from YouTube is remembered but gives no XP | Working | The XP rules stay as approved. Anyone could otherwise find endless videos to finish. |
| D92 | 2026-12-29 | Completes D86 and D90. In pairs older than D90, someone without a public name is shown as "Study partner", and no longer with the name of their account. | Approved | The owner asked for this limit to be closed. The partner may remember the old name, but it is not shown again. |
| D93 | 2026-12-29 | The first public server is a demonstration for guests only, on one free Render service with a free Neon database. Vercel is not used. | Approved | The owner approved it. Everything for real accounts stays in the code and is switched off there. Creating anything at a host still needs approval. Real accounts need email confirmation, moderation and advice that do not exist. One image already serves the pages and the API. See the [guide](DEPLOYMENT.md). |
| D94 | 2026-12-29 | Peerloom has a public page about privacy, linked wherever someone enters or searches YouTube. The owner has to agree with its text. | Proposed | YouTube's rules ask for one from every site that uses its API |
| D95 | 2026-12-29 | Behind a proxy, limits on attempts use one named header that the proxy always replaces, and never `X-Forwarded-For` | Working | Otherwise every visitor shares one limit, or anyone can invent an address |
| D96 | 2026-12-29 | A daily job at GitHub cleans the demonstration's database directly. The server is never kept awake or woken for it. | Working | The owner's free hours at Render are shared with other projects, and cron jobs there cost money. Google's 30 days also count while the server sleeps. |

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
