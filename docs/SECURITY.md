# Security

**Status:** the controls for Phases 1 to 3 are built and tested. **Update when:** access, data, sessions or dependencies change.

The [roadmap](PEERLOOM_ROADMAP.md#security-baseline) holds the security baseline, and the [product specification](PRODUCT_SPECIFICATION.md#permissions) holds the permission table. This document lists the threats, their controls and how each is proven.

## The original prototype

`skill-sync/` has no real access control and runs a debug server. Use it only on your own machine. Its issues are listed in the [README](../README.md#known-limitations). They are not being fixed, because the code is being replaced.

## What needs protecting

- Passwords and session tokens
- Request text, session notes and reflections
- Goals and free time, which show where someone may be and when
- Membership of a space

## Threats and controls

| Threat | Control | Proof | Phase |
| --- | --- | --- | --- |
| Reading another space's data | Membership checked on every space route | Isolation suite, 1.3 | 1 |
| Acting above one's role | One permission table, used by every route | Role tests, 1.4 | 1 |
| Discovering that something exists elsewhere | Same "not found" answer, and neutral booking messages | API tests | 1, 3 |
| Guessing passwords or invite codes | Rate limits and long random codes | API tests | 1 |
| Learning which emails are registered | Same sign-in failure message for every cause | API tests | 1 |
| Stealing a stored password or token | Argon2id, and only token hashes stored | Database tests | 1 |
| Forged requests from another site | SameSite cookie, anti-forgery header, origin check | API tests | 1 |
| Demo access left on in production | Start-up check | 1.8 | 1 |
| Harmful text in names or notes | Escaped output, no raw HTML | Browser tests | 4 |
| Unsafe meeting links | Only `https` links are accepted, shown with their domain | API and browser tests | 3, 4 |
| Organisers reading private content | Separate summaries that never load it | 3.11 | 2, 3 |
| Undoing a removal with an old invite | An invite must be newer than the removal | API tests | 1 |
| Private text in logs | Only error codes are logged, never PostgreSQL's message | Error tests | 1 |
| Edits saved after someone is removed | Membership is locked during edits | Concurrency tests | 1 |
| Learning someone's goals from suggestions | Other people's goals are never read. A test shows that they change nothing. | API tests | 2 |
| Learning someone's free time from suggestions | Only shared times are sent, three at most, and only for people suggested | API tests | 2 |
| Seeing people after they leave | Nothing is cached, and stored suggestions are deleted | API tests | 2 |
| Reading another person's session or request | Only those taking part can load it. Others get "not found". | Isolation suite | 3 |
| Reading someone's reflection | Only its author ever receives the note | API tests | 3 |
| Learning about bookings in another space | Only "not available", and only after both people agreed to try | API tests | 3 |
| Cancelling unseen effects | The version in the preview must still be current | API tests | 3 |
| Keeping access after giving up a seat or leaving | Access depends on the present seat and membership | API tests | 3 |
| Vulnerable packages | Pinned versions and an audit in CI | CI | 1 onwards |

Registration necessarily reveals that an email is taken unless email confirmation exists. That is accepted for the core release, rate limited, and must be reviewed before public hosting.

**Known limit.** Someone who enters many different free times can work out more of a helper's week, one shared time at a time. This works only on people who are open to teaching them. Phase 3 adds a smaller version: a learner whose session was cancelled sees replacement times, and a shared free hour that is missing from them suggests that the helper is booked then. The owner has asked for both to be examined in the approved Phase 6 security review. They are accepted until then.

## Attempt limits

Counted in PostgreSQL. A whole class may share one internet address, so limits by address are generous.

| Attempt | Limit |
| --- | --- |
| Sign-in, one account from one address | 10 in 15 minutes, cleared by a success |
| Sign-in, one account from anywhere | 100 in 15 minutes |
| Sign-in, one address | 300 in 15 minutes |
| Registration, one address | 100 in an hour |
| Invite codes, one address | 300 in 15 minutes |
| Demo sign-in, one address | 100 in 15 minutes |

The second limit means that someone could deliberately block another person's sign-in for up to 15 minutes. That is accepted for the core release, because the alternative is unlimited guessing. Behind a proxy, the server must be told which proxy to trust, or everyone will appear to share one address.

## Secrets

- No secret is committed. Example settings use obvious placeholders.
- Local demonstration needs no external credentials.
- If a secret is ever committed, revoke it first, then remove it. Removing it from the latest version is not enough.

## Dependencies

Before adding one, check that it is needed, maintained, suitably licensed and free of known serious faults. The same applies to design skills and copied components, which are instructions or code from strangers and must be read before use.

## Before any public deployment

PostgreSQL's own server log can quote a refused row. Set `log_error_verbosity` to `terse` on any hosted database.

Hosting is not approved. It would first need a privacy notice, data export and deletion, reporting and blocking of people, account recovery, a decision on younger users, and legal advice where relevant.

## Reviews

| Date | Scope | Result |
| --- | --- | --- |
| 2026-12-28 | Phase 1, by the developer. Not independent. | Two faults were found and fixed: an edit could be saved during a removal, and PostgreSQL messages could put private text in the application's log. See the [evidence](evidence/phase-1/README.md). |
| 2026-12-28 | Phase 2, by the developer. Not independent. | One known limit recorded above. See the [evidence](evidence/phase-2/README.md). |
| 2026-12-28 | Phase 3, by the developer. Not independent. | One more way to infer free time was recorded above. One fault was fixed: a clash caught only by the database gave a general error instead of a clear refusal. See the [evidence](evidence/phase-3/README.md). |
