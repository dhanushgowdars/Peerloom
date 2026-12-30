# Security

**Status:** the controls on this page are built and tested. A demonstration for guests only is public. No independent audit has been made. **Update when:** access, data, sessions or dependencies change.

The [roadmap](PEERLOOM_ROADMAP.md#security-baseline) holds the security baseline, and the [product specification](PRODUCT_SPECIFICATION.md#permissions) holds the permission table. This document lists the threats, their controls and how each is proven.

**On this page:** [Signing in](#signing-in-and-making-a-change) · [Guests](#guests-are-kept-apart) · [Threats](#threats-and-controls) · [Free time](#working-out-someones-free-time) · [YouTube](#searching-youtube) · [Strangers](#discovery-between-strangers) · [What is kept](#what-is-kept-and-for-how-long) · [Limits](#attempt-limits) · [Before deployment](#before-any-public-deployment) · [Reviews](#reviews)

## Signing in, and making a change

The browser holds a random token in a cookie. The server stores only its hash, so a copy of the database cannot be used to sign in.

```mermaid
flowchart TB
    R["A request that changes something"] --> O{"From an allowed<br/>address?"}
    O -->|"no"| E1["403 origin_refused"]
    O -->|"yes"| C{"Valid sign-in<br/>cookie?"}
    C -->|"no"| E2["401 not_signed_in"]
    C -->|"yes"| T{"Right anti-forgery<br/>token?"}
    T -->|"no"| E3["403 csrf_failed"]
    T -->|"yes"| M{"Member of<br/>this space?"}
    M -->|"no"| E4["404 not found"]
    M -->|"yes"| P{"Allowed for<br/>this role?"}
    P -->|"no"| E5["403 not_allowed"]
    P -->|"yes"| OK["The action runs"]
```

| Part | How it works |
| --- | --- |
| Password | Stored with Argon2id. Every failed sign-in gives the same answer. |
| Session token | 256 random bits. Only the SHA-256 hash is stored. It ends after 14 days, or at once when it is revoked. |
| Cookie | `HttpOnly`, so scripts cannot read it, and `SameSite=Lax`. In production also `Secure`, with the `__Host-` prefix. |
| Anti-forgery token | Worked out from the session token, and sent in the header `X-CSRF-Token` with every change |
| Origin check | A change that names an unknown origin is refused, also when signing in, where no anti-forgery token exists yet. A program that sends no origin passes this step, and still needs the other two. |
| Attempts | Counted in PostgreSQL. See [attempt limits](#attempt-limits). |

The tests are in [`test_accounts.py`](../backend/tests/test_accounts.py), such as `test_changes_need_the_anti_forgery_token`, `test_other_sites_are_refused_even_at_sign_in` and `test_only_hashes_are_stored`.

## Guests are kept apart

A guest needs no account. Each one gets a private copy of an invented community, called a sandbox in the code (D80). Everyone in it is invented, except the guest.

```mermaid
flowchart TB
    A["Guest A enters"] --> SA["Private copy A<br/>people, community, sessions"]
    B["Guest B enters"] --> SB["Private copy B<br/>people, community, sessions"]
    SA -->|"opens own space"| OK["Works like<br/>the real product"]
    SA -.->|"opens a space of B"| NF["404 not found"]
    SA --- TR["Database triggers<br/>one row never joins<br/>two different copies"]
    SB --- TR
    SA -->|"2 hours unused,<br/>or 8 hours old"| EX["Expired<br/>sign-in gives 401"]
    EX --> DEL["Copy deleted with<br/>everything in it"]
```

1. **The application** checks the membership on every route. A guest is a member only in their own copy, so another guest's space is "not found".
2. **The database** repeats this. Triggers from [migration `0010`](../backend/migrations/versions/) refuse a membership, contact, block or report between two copies, or between a copy and a real account.
3. **Time ends it.** A copy closes after 2 hours without use, and after 8 hours at most. A closed copy cannot be used, even before it is deleted.
4. **Deletion is complete.** Expired copies are deleted when another guest enters and when the server starts. A daily job is prepared for the hosted demonstration.
5. **Some actions are refused.** A guest cannot change the account, make or join other communities, or manage invites.
6. **Limits:** at most 200 copies at once, and the [guest limits](#attempt-limits) below.

A guest can start again. The copy is then deleted and built again.

**Proof:** [`test_guests.py`](../backend/tests/test_guests.py) has `test_nobody_reaches_a_guest_through_any_route`, `test_a_real_person_cannot_join_a_copy` and `test_nothing_is_left_of_expired_copies`. [`test_separation.py`](../backend/tests/test_separation.py) has `test_guest_copies_never_mix`, which tests the triggers. A wider check made 18,978 reads with 629 identifiers, and none returned anything from the copy. See the [evidence](evidence/complete/README.md#isolation-of-guests).

## The original prototype

`skill-sync/` has no real access control and runs a debug server. Use it only on your own machine. Its issues are listed in the [README](ORIGINAL_PROTOTYPE.md#known-limitations). They are not being fixed, because the code is being replaced.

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
| Taking over an account from a browser left signed in | The current password is needed to change it or delete it, with 10 tries in 15 minutes | `test_lifecycle.py` | 4 |
| Keeping a stolen session after a password change | Every other session ends, and this one gets a new token | `test_lifecycle.py` | 4 |
| Signing in with the old password during a change | The stored password is read again after the check | `test_lifecycle.py` | 4 |
| Blocking someone else's sign-in | Browsers the person has used have their own limit (D62) | `test_lifecycle.py` | 4 |
| Very large or strange input | At most 100,000 bytes, and strict types. About 2,000 spoiled requests never caused an error 500. | `test_security.py` | 4 |
| Private text in PostgreSQL's log | Terse logging in the supplied database, and a check before deployment | CI | 4 |
| Loading code or data from another site | Content security policy. The one exception is the pictures of videos, from `i.ytimg.com`. | Browser tests | 4 |
| Showing the page inside another site | Framing is refused | `test_security.py` | 4 |
| Being found by strangers without wanting it | Discovery is off until switched on. A new random id each time. In production it cannot be switched on, except on a server for guests only (D84). | `test_network.py` | 5 |
| Learning a hidden field by filtering | A hidden field counts as empty everywhere, and a filter needs one's own field to be shown | `test_network.py` | 5 |
| Learning an account name, email or community from discovery | Exact lists of returned fields. The account name is not shown in a pair either (D90). | `test_network.py`, `test_separate_names.py` | 5 |
| Unwanted messages from strangers | Contacts have no free text, end after 7 days, and have limits shared by all server processes | `test_network.py`, `test_network_races.py` | 5 |
| Meeting someone who was blocked | Both disappear from each other's discovery. Waiting contacts close and a pair ends, also when it happens at the same moment. | `test_network_races.py` | 5 |
| Learning that one was blocked | The answers are the same as when someone left, switched off or never existed | `test_network.py` | 5 |
| Copying private facts into a pair | Only published skills are copied. No goals and no free time. | `test_network.py` | 5 |
| Guests and real people meeting | Everything is searched within one demonstration or among real accounts only | `test_network.py` | 5 |
| Vulnerable packages | Pinned versions and an audit in CI | CI | 1 onwards |

Registration necessarily reveals that an email is taken unless email confirmation exists. That is accepted for the core release, rate limited, and must be reviewed before public hosting.

## Working out someone's free time

The approved permissions let members see the hours that both people share. Some of a week can therefore always be learned by asking. This was measured in Phase 4:

- With no free time of one's own, nothing is shown.
- Claiming to be always free shows three times.
- Entering one day at a time shows **the helper's whole week in seven questions.**
- Replacements also use bookings, so a missing hour suggests that the helper is busy then. Only a learner whose teacher cancelled can see them, until the original time.

This applies only to people who offer a skill and accept requests, within one space. A limit on attempts would not help, because so few are needed. Instead:

- An empty week shows nothing, and the person is still suggested.
- Not taking requests also shows nothing.
- The interface explains this where free time is entered.

Hiding it completely would mean showing no times before a request is accepted. That changes an approved permission, so it is the owner's choice. It should be looked at again before strangers can share a space.

## Searching YouTube

How it works, with every limit: [Searching YouTube](YOUTUBE.md).

- **The key** is read from the environment, is sent only in a header to one fixed address, and is never in an answer, a log or the interface. Redirects are refused.
- **What Google learns:** the words, level and language of a search, and the address of the server. Not who searched. The browser loads the small pictures from `i.ytimg.com`, so Google also sees the address of the person's computer then. The interface says so.
- **What Peerloom keeps:** a fingerprint of a search, never its words. The request log leaves out what stands after `?`.
- **What comes back is not trusted.** Only known forms of ids, pictures from one address and plain text are accepted, and links are built from the id.
- **Using up the quota on purpose:** all guests together have 10 of the 90 daily searches, one guest has 3, and a person has 10. Several real accounts could still use up a day. Then the lessons and the link to YouTube remain.
- **Google requires a privacy policy** that names YouTube's services. The page **Privacy** is that policy (D94).

## Discovery between strangers

These limits are known and are not solved:

- **A second account** can compare what it sees with the first one, and so notice a block.
- **City and college are free text.** They are not checked, so someone can claim any place. A public name cannot hold a link, an email address or a telephone number, but a city or a college is not checked for them here.
- **A block works everywhere** (D89): in every community and in discovery, wherever it was made. So someone who blocks a member and then sees a public profile disappear can guess that they are the same person. The owner chose safety over hiding this. The blocked person gets the same answers as for something ordinary, and is never told.
- **Place and time.** The country, city and rough free time that someone chooses to show can be combined. Exact times and time zones are never sent before both agree. A partner in a pair sees the time zone, and otherwise only what the person shows in discovery (D86). The difference in local time, and matching by usual time, are used only for people who show a country or a city.
- **A name in a pair is the public name** (D90), and never the name of the account. It follows a change of the public name, and stays when discovery is switched off. Someone who returns to discovery with a new profile keeps the old name in older pairs, so that nobody learns who the new profile is. In pairs that are older than this rule, someone without a public name is shown as "Study partner" (D92).
- **Blocking does not remove anyone from a community.** Both remain members there and can see each other. The organiser can remove someone.
- **The age of a person is not known.** This needs a decision before any public use.

The server refuses to start in production while discovery is switched on, unless it is for guests only (D84). Such a server holds no real people.

### Reports

A report keeps the reason, the reporter's own words, and what the reporter could see: the public or shown name, contacts, requests, and the agenda, notes and link of shared sessions. The reporter's own request texts are left out. The reported person is not told.

Whoever runs the server handles them in `backend/`:

```bash
uv run python -m app.cli reports list
uv run python -m app.cli reports resolve <id>
uv run python -m app.cli suspend <email>
uv run python -m app.cli unsuspend <email>
```

The list prints email addresses and private text, so it should not be copied elsewhere. A suspended account is signed out everywhere and disappears from discovery. Signing in then gives the same answer as a wrong password. There is no reminder that reports are waiting, so someone must look.

## What is kept, and for how long

| Data | Kept |
| --- | --- |
| Skills, goals, free time, suggestions | Until removed, or until leaving the space |
| Private notes and request messages | Until their author leaves the space |
| Past sessions, with the names of those taking part | As long as the space. After an account is deleted, as "Former member" (D63, D65). |
| Agenda and shared notes | As long as the session, because they belong to everyone taking part |
| Name, email, password | Until the account is deleted |
| Sessions in a browser | 14 days, or until signing out |
| Browsers a person has used | 180 days, ten at most, stored as a hash |
| Repeated-request keys | 24 hours |
| History of changes | Kept. It holds identifiers and no text. |
| Discovery profile | Until discovery is switched off, or the account is deleted |
| Contacts and blocks | Until either account is deleted. A block also ends when it is lifted. |
| Reports | 90 days after they are resolved. They are deleted when a `reports` command next runs. A deleted reporter is no longer named. If the reported person deletes their account, the copy in the report, with their name, stays until then. |
| Backups | Decided by whoever runs the server. They still contain deleted accounts. |

Text that someone wrote in a shared agenda or note, including their own name, is not found and erased automatically.

## Attempt limits

Counted in PostgreSQL. A whole class may share one internet address, so limits by address are generous.

| Attempt | Limit |
| --- | --- |
| Sign-in, one account from one address | 10 in 15 minutes, cleared by a success |
| Sign-in, one account from anywhere | 100 in 15 minutes |
| Sign-in, one known browser and account | 10 in 15 minutes, cleared by a success |
| Current password, one signed-in browser | 10 in 15 minutes |
| Sign-in, one address | 300 in 15 minutes |
| Registration, one address | 100 in an hour |
| Invite codes, one address | 300 in 15 minutes |
| Demo sign-in, one address | 100 in 15 minutes |
| Searches in discovery, one account | 60 in an hour |
| Looking at people in discovery, one account | 200 in a day |
| Reports, one account | 10 in a day |
| New guests, one address | 20 in an hour |
| Starting a guest copy again, one address | 60 in an hour |
| Changes, one guest | 120 in 10 minutes |
| Searches for videos, one account | 120 in an hour |
| Searches sent to YouTube in a day | 90 for the server, 10 for a person, 3 for a guest, 10 for all guests together |

Contacts are counted from the contacts themselves: 5 in a day, 20 in 30 days and 5 waiting for one sender, and 20 waiting for one recipient.

A browser that has signed in to an account before uses its own limit of 10 in 15 minutes. It ignores the first two limits, so strangers cannot use them up to keep the owner out. **What remains:** someone can still block sign-in from a *new* browser for up to 15 minutes. Without email there is no safe way to tell the owner apart from a stranger there.

Behind a proxy, set `PEERLOOM_ADDRESS_HEADER` to a header that the proxy replaces on every request, or everyone will appear to share one address. Never use `X-Forwarded-For` for this, because visitors can write into it (D95). Counters are deleted after about a day, also when a guest enters or the server starts.

## Secrets

- No secret is committed. Example settings use obvious placeholders.
- Local demonstration needs no external credentials.
- If a secret is ever committed, revoke it first, then remove it. Removing it from the latest version is not enough.

## Dependencies

Before adding one, check that it is needed, maintained, suitably licensed and free of known serious faults. The same applies to design skills and copied components, which are instructions or code from strangers and must be read before use.

## Before any public deployment

Run `python -m app.cli check` with the production settings. It checks PostgreSQL's version, its logging, the tables, the database account and that no sample accounts exist. A server with `guests_only` never opens a real account, and must hold guests only. It changes nothing.

A [demonstration for guests only](DEPLOYMENT.md) is live at <https://peerloom.onrender.com> (D93). A server with **real accounts** would first need a privacy notice for that use, data export, confirmation of email addresses, someone who handles reports, account recovery, a decision on younger users, and legal advice where relevant.

## Reviews

| Date | Scope | Result |
| --- | --- | --- |
| 2026-12-28 | Phase 1, by the developer. Not independent. | Two faults were found and fixed: an edit could be saved during a removal, and PostgreSQL messages could put private text in the application's log. See the [evidence](evidence/phase-1/README.md). |
| 2026-12-28 | Phase 2, by the developer. Not independent. | One known limit recorded above. See the [evidence](evidence/phase-2/README.md). |
| 2026-12-28 | Phase 3, by the developer. Not independent. | One more way to infer free time was recorded above. One fault was fixed: a clash caught only by the database gave a general error instead of a clear refusal. See the [evidence](evidence/phase-3/README.md). |
| 2026-12-28 | Phase 4: the whole backend, by the developer. **Not independent.** | Nine findings, all fixed or recorded as limits. See the [evidence](evidence/phase-4/README.md#security-review). |
| 2026-12-29 | Everything added by the complete scope in the backend, by a reviewer who had not written it. An automated review, not a professional one. | Eight faults were found, and all are fixed with tests in `tests/test_separate_names.py`, except that the possible deadlock between renaming and blocking was fixed by the order of locks and has no test. The most serious: a guest who finished a resource could not be deleted, a block could show who is behind a public name, and a partner in a pair saw what was hidden in discovery. |
| 2026-12-30 | The release: dependencies, credentials in the whole history, workflows and their logs, and the live server from outside. By the developer, not independent. | No known vulnerability, no credential, and no open door was found. Two free settings at GitHub are recommended to the owner. See the [evidence](evidence/release/README.md#security-review). |
