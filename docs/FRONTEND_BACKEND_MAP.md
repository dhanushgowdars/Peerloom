# From interface to API

**Status:** complete for everything built, including the [complete scope](COMPLETE_SCOPE.md). **Update when:** an endpoint, permission or journey changes.

What each part of the interface needs from the backend. Exact fields are in the [OpenAPI file](api/openapi.json). Refusals are in the [API contract](API_CONTRACT.md#every-refusal), and design stages in the [frontend roadmap](FRONTEND_ROADMAP.md).

The interface in `frontend/` does everything below. Its addresses are in [`routes.ts`](../frontend/src/app/routes.ts). Paths below `/spaces/{space_id}` are shortened to `…`.

## User journeys

| Journey | Steps | Proven by |
| --- | --- | --- |
| Start | Register, then join with a code or create a space, then add skills and free time | Browser test 4.1 |
| Learn something | Choose a skill, read the reasons, ask for a time, wait, meet, say what happened | Browser test 4.1 |
| Help someone | See a request, then accept, decline or suggest another time | Browser tests 4.1 and "another time" |
| Swap | Propose two sessions, one answer for both, and decide about one half if the other is cancelled | Browser test 4.2 |
| Recover from a cancellation | See that it was cancelled, compare replacements, ask or take a seat | Browser test 4.2 |
| Nobody teaches it | See the gap and the reason, or a related skill that is labelled as such | Browser test 4.2 |
| Join a small group | Find a session with a free seat, take it, or leave it | Browser test "open seat" |
| Organise | Invite, change roles, remove, add skills, see gaps and unanswered counts | Browser tests "leaving" and 4.2, and the API tests |
| Manage an account | Change name, password or email, sign out elsewhere, delete | Browser test "password" and the API tests |
| Look around | Enter the sample space without an account | Browser test "sample" |
| Try as guest | Choose a situation, enter, use everything, start again | Browser tests `demo.spec.ts` and `entry.spec.ts` |
| Learn together | Find someone who is also new, agree a time, follow a path | `test_together.py`, and browser tests `scheduling.spec.ts` |
| Meet someone beyond the community | Switch discovery on, ask to connect, get a private space, agree a time | `test_network.py`, and browser test `discover.spec.ts` |
| See progress | Points, streak, log, achievements, and a board by choice | Browser test `progress.spec.ts` |

## Pages

The eight pages in the [roadmap](PEERLOOM_ROADMAP.md#8-frontend-requirements) are the target. This table shows what each part reads and changes.

| Part | Reads | Changes | Who |
| --- | --- | --- | --- |
| Entry | None | `POST /auth/register`, `/auth/sign-in`, `/auth/demo` | Anyone |
| Spaces | `GET /spaces` | `POST /spaces`, `POST /invites/accept` | Signed in |
| Overview | `GET …`, `GET …/waiting` | None | Member |
| Own profile | `GET …/skills`, `…/me/skills`, `…/me/goals`, `…/me/availability`, `…/me` | `POST`, `PATCH`, `DELETE` on skills and goals, `PUT …/me/availability`, `PATCH …/me` | Member, own only |
| Discover | `GET …/suggestions`, `…/graph`, `…/graph/path`, `…/sessions/open` | `POST …/requests`, `…/swaps`, `…/sessions/{id}/seats`. `POST …/graph/what-if` saves nothing. | Member |
| Person | `GET …/members/{id}` | As for Discover | Member |
| Requests | `GET …/requests` | `/accept`, `/decline`, `/withdraw`, `/counter`, and the same on `…/swaps/{id}` except `/counter` | The two people |
| Sessions | `GET …/sessions?when=` | None | Those taking part |
| One session | `GET …/sessions/{id}`, `…/cancellation-preview`, `…/replacements` | `PATCH`, `/cancel`, `/keep`, `/reflections` | Those taking part |
| People | `GET …/members` | `DELETE …/members/{own id}` to leave | Member |
| Organiser tools | `GET …/invites`, `…/organiser/gaps`, `…/organiser/unanswered`, `…/members/{id}/leaving-preview` | Invites, roles, removal, `POST …/skills`, `PATCH …` | Organiser |
| Account | `GET /me`, `GET /me/deletion-preview` | `PATCH /me`, `POST /me/password`, `/me/email`, `/auth/sign-out-others`, `/me/delete` | Signed in |

| First steps | `GET /me/learner-profile`, `/institutions` | `PUT /me/learner-profile`, and as for Own profile | Signed in |
| Guest entry | `GET /demo/scenarios`, `/demo/profile` | `POST /auth/guest`, `/demo/reset`, `/demo/answer` | Anyone. The last two only for guests. |
| Beyond the community | `GET /discover`, `/discover/{public_id}`, `/contacts` | `POST /contacts`, and `/accept`, `/decline`, `/withdraw` | Who switched discovery on |
| Privacy | `GET /me/discovery`, `/blocks` | `PUT` and `DELETE /me/discovery`, `POST /blocks`, `/reports`, `DELETE /blocks/{id}` | Signed in |
| Lessons | `GET /resources`, `/paths` | `PUT /resources/{id}/mark`, `PUT …/sessions/{id}/resources` | Signed in |
| Progress | `GET /me/progress`, `…/leaderboard` | `PUT /me/learning-log/{date}`, `…/leaderboard/me` | Own only. The board for those who joined it. |
| Notifications | `GET /me/notifications` | `POST /me/notifications/read` | Own only |

`my_role` in `GET …` says whether to show organiser tools. Hiding them is only for clarity, because the server checks every request again.

## Rules for talking to the API

[`frontend/src/lib/api.ts`](../frontend/src/lib/api.ts) follows all of these.

1. Keep `csrf_token` in memory, and send it with every change. Replace it whenever an answer contains a new one.
2. Give each action one `Idempotency-Key`, and use the same key when repeating it after a lost connection or `try_again`.
3. On `csrf_failed`, read `GET /me` once and repeat. This happens when another tab has signed in again.
4. On `not_signed_in`, show sign-in and keep the address.
5. Send times with an offset. Show a session in the reader's own time zone.
6. Never trim or change a password.
7. Compare time zones by their clocks, not their names. Browsers call Asia/Kolkata "Asia/Calcutta".
8. Decide by `code`, never by the words of `title`.

## States for every part

| State | What to do |
| --- | --- |
| Loading | Keep the layout still. Announce it for screen readers. |
| Success | Show the new state from the server, not a guess. Announce it. |
| Failed | Show `title`, keep what was typed, and offer to try again |
| Field refused | Show each entry of `errors` beside its `field` |
| Changed meanwhile | On `out_of_date`, show the new state and ask again. Never repeat it silently. |
| No longer possible | On `already_…`, `expired`, `session_full`, `not_available` or `already_booked`, read again and offer the next best step |

### Empty states

An empty part should say what to do next. These differ, and the API tells them apart.

| Part | Empty means | Next step |
| --- | --- | --- |
| Spaces | Not in one yet | Enter a code, or create one |
| Suggestions, hint `add_skills_to_learn` | No skill listed to learn | Add one |
| Suggestions, hint `add_free_time` | Works, but without times | Add free time |
| Suggestions, gap with no teachers | Nobody offers it | A related skill if there is one. The organiser sees the gap. |
| Suggestions, gap with `closed`, `not_above` or `full` | People teach it, but none can be suggested | Say which reason applies, with counts and never names |
| Graph | No links in this view | Try another view, or complete the profile |
| Waiting | Nothing to do | Say so |
| Requests, sessions | None yet | Go to Discover |
| Replacements | Nobody else fits | Look for a related skill later |

## Explaining a suggestion

The server sends facts and the interface puts them into words. Never show a score, a percentage or the word "match" with a number.

| `code` | Fields | Example |
| --- | --- | --- |
| `teaches_skill` | `skills` | Teaches SQL |
| `related_skill` | `skills`: theirs, then the one wanted | Teaches Java, related to Kotlin |
| `level_above` | `levels` | 2 levels above you, by their own account |
| `serves_goal` | `goals`: the reader's own | Fits your goal: … |
| `shared_time` | `times`: three at most, in `time_zone` | Both free: Tuesday 18:30 to 20:00 |
| `can_swap` | `skills` | Wants to learn what you teach: SQL |
| `no_shared_time` | None. A warning, not a fault. | No shared free time is known. You can still suggest a time. |

- Keep the order. The first person fits best by these reasons, and that is all it means.
- A related skill is always labelled, and never mixed with exact results without saying so.
- Levels are self-reported, everywhere they appear.

## The graph

| Part | Meaning |
| --- | --- |
| `lens` | `help_me`, `help_others` or `completed`. Each is a separate question. |
| `people_total` | More than `people` when the limit left some out. Say so. |
| `links` | `teaches`, `wants`, `related`, `needed_first`, `learned`. Each has a direction. |
| `connections` | What really exists with someone: `requested`, `confirmed` or `completed`, and whether you teach |
| `graph/path` | The shortest chain, from you to a person or skill. `connected: false` is a normal answer. |
| `graph/what-if` | People you could help, and swaps that would appear or end. Saves nothing. |

Only people in the reader's own view are included, never a map of everyone. Every link must also be readable as a list and by keyboard (criterion 5.3). **Connections** has that list.

## Life of a request

| Status | Shown to the sender | Shown to the person asked |
| --- | --- | --- |
| `pending` | Waiting, until `expires_at`. Can withdraw. | Can accept, decline or suggest another time |
| `accepted` | Go to the session | Go to the session |
| `declined`, `withdrawn`, `expired` | Finished. Can ask again. | Finished |

- Suggesting another time closes the request and sends a new one back. `previous_id` links them.
- Two requests with the same `swap_id` are one proposal with one answer. Never show buttons on each half.
- For a swap, another time cannot be suggested. Decline, and propose a new one.

## Life of a session

| Status | When | What people can do |
| --- | --- | --- |
| `confirmed`, before it starts | Agreed | Edit agenda and notes, cancel. The teacher also sets the link and one to three seats. |
| `confirmed`, running | Started | Edit. It can no longer be cancelled. |
| `confirmed`, ended | Until `answer_by`, 14 days later | Say whether it took place, add a private note, and as a learner record a new level |
| `completed` | The teacher and a learner said that it took place | Read |
| `not_held` | People agreed that it did not | Read |
| `unconfirmed` | Nobody settled it in time | Read. It counts for nothing. |
| `cancelled` | Someone cancelled | A learner who lost a seat sees replacements until the original time |

- If `answers_conflict` is true, show both answers without taking sides.
- A finished session does not raise a level. Ask the learner, and always offer "no change".
- If `other_half.decision_needed` is true, ask whether to keep this half or cancel it.

### Cancelling

1. Read `cancellation-preview` when the question opens, not before.
2. Name everyone in `affected`. If `session_ends` is false, say that only the seat is given up.
3. If `other_half_continues`, say that the other half is not cancelled.
4. Send the `version` from that preview.
5. On `out_of_date`, read the preview again, show it, and ask again.
6. For each affected learner, replacements show whether `time_changes`, and are either a person to ask or a seat to take now.

Other permanent actions are in [confirming permanent actions](FRONTEND_ROADMAP.md#confirming-permanent-actions).

## What is waiting

`GET …/waiting` gives four counts. Read it when a space opens and when the window becomes active again. Do not read it more than about once a minute. Nothing is sent to anyone, so do not suggest that people have been notified.

## Privacy that the interface must keep

| Information | Who may see it | In the interface |
| --- | --- | --- |
| Goals | Only the person | Say so beside the form |
| Free time | Only shared hours, in a suggestion or replacement | Explain, before it is entered, that someone could work out most of a week by asking many times, and that an empty week prevents it |
| Request message | The two people | |
| Agenda and notes | Those taking part | Say that they are shared |
| Reflection note | Only its author | Say so beside the form |
| Email address | Only the person | Never shown to others |
| Another space | Nobody else | `not_available` must not be explained further |
| Who asked and was not answered | Not even organisers | Counts only |
| Someone who deleted their account | Nobody | "Former member", without a link |

Do not put names, messages or codes in addresses, browser storage, analytics or error reports. Never call anyone unreliable or inactive.

## Not available

Design none of these without a decision: email or push messages, chat, live updates, profile pictures, ratings, attendance scores, public profiles, search across spaces, and data export.
