# Product specification

**Status:** built. The later requirements are in the [complete scope](COMPLETE_SCOPE.md). **Update when:** behaviour, permissions or wording change.

The [master roadmap](PEERLOOM_ROADMAP.md) holds the [product definition](PEERLOOM_ROADMAP.md#1-product-definition), [feature matrix](PEERLOOM_ROADMAP.md#3-feature-matrix) and [deferred features](PEERLOOM_ROADMAP.md#12-deferred-and-rejected-features). This document adds the detail needed to build and test them: requirements, permissions and terms.

## Requirements

| ID | Requirement | Phase | Roadmap criteria |
| --- | --- | --- | --- |
| R1 | Register, sign in and sign out without an external service | 1 | 1.1, 1.4 |
| R2 | Create a space, invite people with a code, and join with one | 1 | 1.3, 1.4 |
| R3 | Record skills to teach and learn, levels, goals and weekly free time | 1 | 1.5, 1.6 |
| R4 | Enter a labelled sample space in one click, in demo mode only | 1 | 1.7, 1.8 |
| R5 | See ranked people for a skill, with true reasons | 2 | 2.1 to 2.4, 2.7 |
| R6 | See a related skill or a stated gap when nobody teaches the skill | 2 | 2.5 |
| R7 | Trace how you are connected to a person or skill | 2 | 2.3 |
| R8 | Preview what learning a new skill would change | 2 | 2.6 |
| R9 | Organisers see skills wanted but not offered | 2 | 3.11 |
| R10 | Request, accept, decline, withdraw or suggest another time | 3 | 3.1, 3.5 |
| R11 | Agree an optional swap that confirms both halves or neither | 3 | 3.4, 3.8 |
| R12 | Open one to three seats and join an open one | 3 | 3.2 |
| R13 | Never be booked twice at the same time | 3 | 3.3, 3.9 |
| R14 | See who is affected before cancelling, and replacements after | 3 | 3.6, 3.7 |
| R15 | Confirm that a session happened and record what changed | 3 | 3.1, 3.10 |
| R16 | Organisers see unanswered requests without their contents | 3 | 3.11 |
| R17 | Complete the whole loop in a browser | 4 | 4.1 to 4.3 |
| R18 | Do everything the graph offers from a list, by keyboard | 5 | 5.3 |
| R19 | Change a password or email, sign out elsewhere, and delete an account | 4 | Authorised with Phase 4 |
| R20 | See what is waiting for an answer or decision | 4 | Authorised with Phase 4 |

## Permissions

This is the permission table named in criterion 1.4. "Own" means the member's own records, or sessions and requests they take part in.

| Action | Member | Organiser | Someone outside the space |
| --- | --- | --- | --- |
| See the space, its members, and the skills they offer or want | Yes | Yes | No |
| Edit a profile, goals or free time | Own | Own | No |
| See another member's goals | No | No | No |
| See another member's free time | Only the hours both share | Same as member | No |
| Request a session or join an open seat | Yes | Yes | No |
| Accept, decline or cancel | Own | Own | No |
| Read request text, notes or reflections | Own | Own | No |
| Create, list or cancel invites | No | Yes | No |
| Change roles or remove a member | No | Yes, but never the last organiser | No |
| Add a skill to the space | No | Yes | No |
| Rename the space or change its time zone | No | Yes | No |
| See skill gaps and unanswered request counts | No | Yes | No |
| Leave the space | Yes | Yes, unless they are the last organiser | No |

The sample space uses the same rules.

## Terms

Use these words in the interface, API and code.

| Term | Meaning |
| --- | --- |
| Space | One class, club or cohort |
| Member, organiser | The two roles in a space |
| Suggestion | A ranked person, with reasons |
| Request | One person asking another for a session |
| Swap | Two linked requests, accepted together |
| Session | A scheduled meeting with one teacher and one to three learners |
| Seat | A learner's place in a session |
| Gap | A skill someone wants and nobody offers |
| Unconfirmed | A session that nobody settled within 14 days. It counts for nothing. |
| Former member | Someone who deleted their account |

## Wording rules

- Say why someone is suggested. Never show a match percentage or call the ranking accurate.
- Describe levels as self-reported.
- Label related-skill results and sample data clearly.
- Never call a person "at risk", "unreliable" or "inactive".
- Do not claim users, demand or learning gains without evidence.
