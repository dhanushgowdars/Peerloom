# Security

**Status:** design only, no controls exist yet. **Update when:** access, data, sessions or dependencies change.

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
| Vulnerable packages | Pinned versions and an audit in CI | CI | 1 onwards |

Registration necessarily reveals that an email is taken unless email confirmation exists. That is accepted for the core release, rate limited, and must be reviewed before public hosting.

## Secrets

- No secret is committed. Example settings use obvious placeholders.
- Local demonstration needs no external credentials.
- If a secret is ever committed, revoke it first, then remove it. Removing it from the latest version is not enough.

## Dependencies

Before adding one, check that it is needed, maintained, suitably licensed and free of known serious faults. The same applies to design skills and copied components, which are instructions or code from strangers and must be read before use.

## Before any public deployment

Hosting is not approved. It would first need a privacy notice, data export and deletion, reporting and blocking of people, account recovery, a decision on younger users, and legal advice where relevant.

## Reviews

| Date | Scope | Result |
| --- | --- | --- |
| None yet | | |
