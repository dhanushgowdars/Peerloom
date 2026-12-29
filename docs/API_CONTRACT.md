# API contract

**Status:** frozen in Phase 4, and only extended since. Every change needs an entry in the history below. **Update when:** an endpoint is added or changed.

The committed [OpenAPI file](api/openapi.json) is the exact contract. This document says how to call the API, what each endpoint does, and what each refusal means. The original prototype's API is described in the [README](ORIGINAL_PROTOTYPE.md#api).

**Contents:** [Calling the API](#calling-the-api) · [Conventions](#conventions) · [Errors](#errors) · [All endpoints](#all-endpoints) · [Rules for each area](#endpoints) · [Every refusal](#every-refusal) · [Change history](#change-history)

## Calling the API

The examples use the [Docker demo](../backend/README.md#try-it-with-docker), where the sample needs no account. They need curl 7.82 or later, for `--json`.

**1. Sign in.** The answer sets a cookie and gives a `csrf_token`. `POST /auth/sign-in` with `email` and `password` answers in the same form.

```bash
curl -c jar.txt --json '{"role": "member"}' http://localhost:8000/api/v1/auth/demo
```

**2. Read.** The cookie is enough.

```bash
curl -b jar.txt http://localhost:8000/api/v1/spaces
```

**3. Change something.** This also needs the token. Actions that book, or lead to a booking, need an `Idempotency-Key` as well. Put your own values where the capital letters are.

```bash
curl -b jar.txt -H "X-CSRF-Token: TOKEN" -H "Idempotency-Key: NEW-RANDOM-TEXT" \
  --json '{"to": "MEMBERSHIP", "skill_id": "SKILL", "starts_at": "2027-01-18T18:00:00+05:30"}' \
  http://localhost:8000/api/v1/spaces/SPACE/requests
```

| Needed | For |
| --- | --- |
| Cookie `peerloom_session`, or `__Host-peerloom_session` in production | Everything except the rows marked *Anyone* |
| `X-CSRF-Token` | Every `POST`, `PUT`, `PATCH` and `DELETE` by someone who is signed in |
| `Idempotency-Key` | Sending, accepting or countering a request. Proposing or accepting a swap. Taking a seat. Cancelling. |
| An `Origin` that the server allows | Changes from a browser. Browsers send it by themselves, and curl does not need it. |

The cookie is HttpOnly and `SameSite=Lax`, and lasts 14 days unless the server is set otherwise. In production it is sent over HTTPS only.

### A request and its answer

The people and identifiers are invented. The form was checked against the schemas.

`GET …/suggestions?skill_id=…&limit=1` answers:

```json
{
  "items": [
    {
      "person": {
        "id": "7d0c1c52-6c0f-4f3e-9d55-0f2b8f0a1a02",
        "display_name": "Nila",
        "portrait": null
      },
      "wanted": {"id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01", "name": "SQL"},
      "taught": {"id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01", "name": "SQL"},
      "related": false,
      "reasons": [
        {
          "code": "teaches_skill",
          "skills": [{"id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01", "name": "SQL"}],
          "levels": null,
          "goals": [],
          "times": [],
          "languages": [],
          "interests": []
        },
        {
          "code": "level_above",
          "skills": [{"id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01", "name": "SQL"}],
          "levels": 2,
          "goals": [],
          "times": [],
          "languages": [],
          "interests": []
        },
        {
          "code": "shared_time",
          "skills": [],
          "levels": null,
          "goals": [],
          "times": [{"weekday": 0, "start": "18:00", "end": "20:00", "minutes": 120}],
          "languages": [],
          "interests": []
        }
      ],
      "warnings": [],
      "relationship": "mentor",
      "exchange": false
    }
  ],
  "total": 1,
  "gaps": [],
  "hints": [],
  "time_zone": "Asia/Kolkata",
  "rule_version": "1",
  "hidden_by_language": 0
}
```

The order is the answer: there is no score and no percentage. [Reasons](RECOMMENDATION_ENGINE.md#reasons) lists every code.

`POST …/requests` with this body:

```json
{
  "to": "7d0c1c52-6c0f-4f3e-9d55-0f2b8f0a1a02",
  "skill_id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01",
  "starts_at": "2027-01-18T18:00:00+05:30",
  "minutes": 60,
  "message": "Could you show me how joins work?",
  "kind": "teach"
}
```

answers `201`:

```json
{
  "id": "c2a4f7d8-91be-4d0a-b6f3-6e1f0a7b2d01",
  "sender": {
    "id": "7d0c1c52-6c0f-4f3e-9d55-0f2b8f0a1a01",
    "display_name": "Ravi",
    "portrait": null
  },
  "recipient": {
    "id": "7d0c1c52-6c0f-4f3e-9d55-0f2b8f0a1a02",
    "display_name": "Nila",
    "portrait": null
  },
  "teacher_id": "7d0c1c52-6c0f-4f3e-9d55-0f2b8f0a1a02",
  "skill": {"id": "3b9f1e60-2a77-4c1b-8a0e-5d4c7e9b0c01", "name": "SQL"},
  "starts_at": "2027-01-18T12:30:00Z",
  "ends_at": "2027-01-18T13:30:00Z",
  "expires_at": "2027-01-14T09:00:00Z",
  "message": "Could you show me how joins work?",
  "kind": "teach",
  "status": "pending",
  "previous_id": null,
  "swap_id": null,
  "created_at": "2027-01-11T09:00:00Z"
}
```

A request is open for 72 hours, or until the session would start if that is sooner.

### Interactive description

A server that runs with `PEERLOOM_ENVIRONMENT=local`, which is the default, has two more addresses. The Docker demo is one of them.

- `/docs` lets you read and try every endpoint in the browser. The page loads its own code from the internet.
- `/api/v1/openapi.json` is the description for tools.

**A production server has neither.** Use the [committed file](api/openapi.json) instead.

## Conventions

- Base path `/api/v1`. JSON in and out. Field names use `snake_case`.
- Times are ISO 8601 in UTC. Weekly hours also carry a time zone name.
- Sign-in uses an HttpOnly cookie. State-changing requests also need the `csrf_token` from sign-in or `GET /me`, sent in the `X-CSRF-Token` header.
- Lists of members, skills, requests and sessions use `limit` and `cursor`, and return `next_cursor`. Other lists are short, have a maximum, and return `items` only.
- Unknown fields are refused, so a spelling mistake is never ignored.
- The actions named under [Calling the API](#calling-the-api) need an `Idempotency-Key` header of 8 to 100 characters. Use a new random value for each action, and the same one to repeat it. It is remembered for 24 hours. Using it for something else gives `key_reused`.
- Changes to a session, and cancellations, send the `version` last read. If it is out of date, the answer is `out_of_date` with the session as it is now in `current`.
- Times sent need an offset from UTC and whole minutes. Sessions last 15 to 180 minutes.

## Errors

Errors use the problem details format (RFC 9457) with a stable `code`.

```json
{
  "type": "about:blank",
  "title": "This seat has just been taken",
  "status": 409,
  "code": "session_full"
}
```

[Every refusal](#every-refusal) is listed below.

`errors` is added for `invalid_input`, with a `field` and a `message` for each mistake. `current` is added for `out_of_date`, and `spaces` for `last_organiser`. The input is never repeated, because it can hold a password.

## All endpoints

109 operations. Paths start with `/api/v1`, and `…` stands for `/spaces/{space_id}`. A private pair is a space too. This list was compared with the [OpenAPI file](api/openapi.json) by a script on 29 December 2026.

| Word | Who |
| --- | --- |
| Anyone | No account needed |
| Signed in | Any account, for its own things only |
| Member, Organiser | An active member of this space, or one with that role. Strangers get `not_found`. |
| Participant | Someone who takes part in this session. Everyone else gets `not_found`. |
| In discovery | Someone who switched on a public profile, on a server that offers discovery |

**Accounts**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `POST /auth/register` | Make an account, and sign in | Anyone |
| `POST /auth/sign-in` | Sign in | Anyone |
| `POST /auth/demo` | Enter the shared sample. Demo mode only. | Anyone |
| `POST /auth/sign-out` | Sign out | Signed in |
| `POST /auth/sign-out-others` | Sign out every other browser | Signed in |
| `GET, PATCH /me` | Own account, with a `csrf_token`. Change name or time zone. | Signed in |
| `POST /me/password` | Change the password | Signed in |
| `POST /me/email` | Change the address for signing in | Signed in |
| `GET /me/deletion-preview` | What deleting the account would end | Signed in |
| `POST /me/delete` | Delete the account | Signed in |
| `GET, PUT /me/learner-profile` | Own studies, languages and portrait | Signed in |
| `GET, POST /institutions` | Find one, or add a missing one | Signed in |
| `GET /lists` | Fixed choices for a profile | Anyone |
| `GET /health` | Whether the service reaches its database | Anyone |

**Guests**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET /demo/scenarios` | The situations that can be tried | Anyone |
| `GET /demo/profile` | A filled-in invented profile | Anyone |
| `POST /auth/guest` | Enter a private copy of the sample | Anyone |
| `POST /demo/reset` | Make the same copy again | Guest |
| `POST /demo/answer` | Let the invented person agree | Guest |

**Communities**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET, POST /spaces` | List own communities, or create one | Signed in |
| `POST /invites/accept` | Join with a code | Signed in |
| `GET …` | Name and time zone | Member |
| `PATCH …` | Change them | Organiser |
| `GET …/members` | List members | Member |
| `GET …/member-skills` | Everyone’s skills, without levels | Member |
| `GET …/members/{membership_id}` | One person and their skills | Member |
| `PATCH …/members/{membership_id}` | Change a role | Organiser |
| `DELETE …/members/{membership_id}` | Leave, or remove someone | Oneself, or organiser |
| `GET …/members/{membership_id}/leaving-preview` | What leaving would end, as counts | Oneself, or organiser |
| `GET, POST …/invites` | List or create invites | Organiser |
| `DELETE …/invites/{invite_id}` | Cancel an invite | Organiser |
| `GET …/skills` | Skills to choose from | Member |
| `POST …/skills` | Add a skill to the list | Organiser |
| `GET …/organiser/gaps` | Skills wanted against offered | Organiser |
| `GET …/organiser/unanswered` | Unanswered requests, counted by skill | Organiser |

**Own profile in a community**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET, PATCH …/me` | Role, weekly limit, preferred kind of partner | Member |
| `GET, POST …/me/skills` | List or add own skills | Member |
| `PATCH, DELETE …/me/skills/{id}` | Change or remove one | Member |
| `GET, POST …/me/goals` | List or add own goals | Member |
| `PATCH, DELETE …/me/goals/{id}` | Change or remove one | Member |
| `GET, PUT …/me/availability` | Own weekly free time | Member |

**Suggestions and the graph**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET …/suggestions` | People in order, with reasons and gaps | Member |
| `GET …/graph` | People and skills around the caller | Member |
| `GET …/graph/path` | Shortest connection to a person or skill | Member |
| `POST …/graph/what-if` | Preview a new skill. Saves nothing. | Member |

**Requests and swaps**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET …/requests` | Own requests, sent and received | Member |
| `POST …/requests` | Ask to be taught, or to learn together | Member |
| `POST …/requests/{request_id}/accept` | Agree. This books both people. | Who was asked |
| `POST …/requests/{request_id}/decline` | Decline | Who was asked |
| `POST …/requests/{request_id}/withdraw` | Take back an own request | Who asked |
| `POST …/requests/{request_id}/counter` | Answer with another time | Who was asked |
| `POST …/swaps` | Propose two sessions, one each way | Member |
| `POST …/swaps/{swap_id}/accept` | Book both, or neither | Who was asked |
| `POST …/swaps/{swap_id}/decline` | Decline | Who was asked |
| `POST …/swaps/{swap_id}/withdraw` | Take back an own proposal | Who asked |
| `GET …/waiting` | Counts of what needs an answer | Member |

**Sessions**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET …/sessions` | Own sessions | Member |
| `GET …/sessions/open` | Sessions with a free seat | Member |
| `POST …/sessions/{session_id}/seats` | Take a free seat | Member |
| `GET, PATCH …/sessions/{session_id}` | Read, or change the plan. Only the teacher changes link and seats. | Participant |
| `GET …/sessions/{session_id}/cancellation-preview` | Who would be affected | Participant |
| `POST …/sessions/{session_id}/cancel` | Cancel, or give up a seat | Participant |
| `POST …/sessions/{session_id}/keep` | Still teach this half of a swap | Its teacher |
| `GET …/sessions/{session_id}/replacements` | Other ways to learn the skill | Affected person |
| `POST …/sessions/{session_id}/reflections` | Say whether it took place | Participant |
| `GET, PUT …/sessions/{session_id}/resources` | Lessons for this session | Participant |
| `GET, PUT …/sessions/{session_id}/videos` | Videos for this session | Participant |

**Discovery between communities**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET, PUT, DELETE /me/discovery` | Own public profile: read, switch on or change, switch off | Signed in |
| `GET /discover` | People in order, with reasons | In discovery |
| `GET /discover/{public_id}` | What one person shows | In discovery |
| `GET /contacts` | Contacts sent and received | Signed in |
| `POST /contacts` | Ask to connect about one skill | In discovery |
| `POST /contacts/{contact_id}/accept` | Agree. This opens a private pair. | Who was asked |
| `POST /contacts/{contact_id}/decline` | Decline | Who was asked |
| `POST /contacts/{contact_id}/withdraw` | Take it back | Who asked |
| `GET /pairs` | Own private pairs. Each is also a space. | Signed in |
| `GET, POST /blocks` | List or add blocks | Signed in |
| `DELETE /blocks/{block_id}` | Unblock | Signed in |
| `POST /reports` | Tell the person who runs the service | Signed in |

**Lessons and videos**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET /resources` | Checked lessons | Signed in |
| `PUT /resources/{resource_id}/mark` | Save, or say that it is finished | Signed in |
| `GET /paths` | Shared learning paths | Signed in |
| `GET /videos/search` | Search YouTube | Signed in |
| `GET /videos/ideas` | Words to search for. Does not ask YouTube. | Signed in |
| `GET /videos/mine` | Saved or finished videos | Signed in |
| `PUT /videos/{video_id}/mark` | Save, or say that it is finished | Signed in |

**Progress and notices**

| Method and path | What it does | Who may |
| --- | --- | --- |
| `GET /me/progress` | Own XP, streak and achievements | Signed in |
| `PUT /me/learning-log/{date}` | What one learned today or yesterday | Signed in |
| `GET /me/notifications` | Own notices | Signed in |
| `POST /me/notifications/read` | Mark them as read | Signed in |
| `GET …/leaderboard` | This week, for those who joined | Member |
| `PUT …/leaderboard/me` | Join or leave the board | Member |

## Endpoints

The rules for each area, by the phase in which it was built. Paths below `/spaces/{space_id}` are shortened to `…`.

### Phase 1

Built. `GET /health` also reports whether the service can reach its database.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /auth/register`, `/auth/sign-in` | Account access | Anyone |
| `POST /auth/sign-out` | End this sign-in | Signed in |
| `POST /auth/demo` | Enter the sample space | Anyone, demo mode only |
| `GET`, `PATCH /me` | Own account | Signed in |
| `GET`, `POST /spaces` | List or create spaces | Signed in |
| `POST /invites/accept` | Join with a code | Signed in |
| `GET`, `PATCH …` | Space details | Member to read, organiser to change |
| `GET …/members` | Member list | Member |
| `GET …/member-skills` | The skills of every member at once, without levels | Member |
| `GET …/members/{id}` | One person and the skills they offer or want | Member |
| `PATCH`, `DELETE …/members/{id}` | Change role, remove or leave | Organiser, or self to leave |
| `GET`, `POST …/invites`, `DELETE …/invites/{id}` | Manage invites | Organiser |
| `GET`, `PATCH …/me` | Own role and weekly limit | Member |
| `GET …/skills`, `POST …/skills` | Skill list, add a skill | Member, organiser |
| `GET`, `POST …/me/skills`, `PATCH`, `DELETE …/me/skills/{id}` | Own skills | Member |
| `GET`, `POST …/me/goals`, `PATCH`, `DELETE …/me/goals/{id}` | Own goals | Member |
| `GET`, `PUT …/me/availability` | Own weekly free time | Member |

### Phase 2

Built. All of them describe the space as it is at that moment.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET …/suggestions?skill_id=&limit=` | Ranked people with reasons, and stated gaps. Without a skill, covers the whole learning list. | Member |
| `GET …/graph?lens=&limit=` | Graph centred on the caller. The lens is `help_me`, `help_others` or `completed`. `connections` says what exists with each person shown: `requested`, `confirmed` or `completed`. | Member |
| `GET …/graph/path?to=` | Shortest connection to a person or skill | Member |
| `POST …/graph/what-if` | Preview a new skill. Saves nothing. | Member |
| `GET …/organiser/gaps` | Skills wanted against offered | Organiser |

### Phase 3

Built. Someone who does not take part in a session or request is told that it does not exist.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET`, `POST …/requests` | Own requests, or a new one | Member |
| `POST …/requests/{id}/accept`, `/decline`, `/withdraw`, `/counter` | Respond | Participant |
| `POST …/swaps`, `…/swaps/{id}/accept`, `/decline`, `/withdraw` | Propose or respond to a swap | Participant |
| `GET …/sessions`, `GET`, `PATCH …/sessions/{id}` | View, and edit agenda, notes, link and seats | Participant |
| `GET …/sessions/open` | Sessions with free seats | Member |
| `POST …/sessions/{id}/seats` | Join | Member |
| `GET …/sessions/{id}/cancellation-preview` | Who would be affected | Participant |
| `POST …/sessions/{id}/cancel` | Cancel, or leave a seat. Refused if anything changed after the preview. | Participant |
| `POST …/sessions/{id}/keep` | Still teach this half after the other half of a swap is cancelled | Its teacher |
| `GET …/sessions/{id}/replacements` | Ranked alternatives | Affected learner |
| `POST …/sessions/{id}/reflections` | Confirm and reflect | Participant |
| `GET …/organiser/unanswered` | Counts for each skill, no contents | Organiser |
| `GET …/members/{id}/leaving-preview` | Counts of what leaving or removal would end | Own, or organiser |

### Phase 4

Built. Account management, and one count for what needs the person.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /me/password` | Change the password. Signs out every other browser. | Signed in, with the current password |
| `POST /me/email` | Change the address used to sign in. Signs out every other browser. | Signed in, with the current password |
| `POST /auth/sign-out-others` | Sign out every other browser | Signed in |
| `GET /me/deletion-preview` | What deleting the account would end, which spaces it would close, and which need another organiser first | Signed in |
| `POST /me/delete` | Delete the account. Cannot be undone. | Signed in, with the current password |
| `GET …/waiting` | Counts: requests to answer, sessions to confirm, halves of swaps to decide, coming sessions that others cancelled | Member |

The first three return a new `csrf_token`, which replaces the old one.

### Guests

A guest is a normal account inside a private copy of the sample, so every other route works as usual. When `guest_mode` is off, the list says `available: false`, and the rest answer 404. `guests_only` says that this server has no accounts at all, so an interface should not offer to sign in.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET /demo/scenarios` | The scenarios that can be tried | Anyone |
| `GET /demo/profile?scenario=&variant=&time_zone=` | A filled-in profile, which can be edited. The same number always gives the same answer, and the next number gives another one. | Anyone |
| `POST /auth/guest` | Make a copy for this profile, and sign in to it. Returns `space_id` and `partner`. | Anyone, but not while signed in to a real account |
| `POST /demo/reset` | Delete the copy and make it again from the profile that was sent first. Returns the same as entering. | Guest |
| `POST /demo/answer` | An invented person agrees: `what` is `request`, `swap`, `contact` or `session` | Guest |

- A copy ends after 2 hours without use, and after 8 hours in any case. From then on, every route answers `not_signed_in`.
- `partner.id` is a membership. In `international` it is a public id, for `GET /discover/{id}`.
- Entering and resetting return a new `csrf_token`.

## Every refusal

Decide by `code`. The `title` is a plain sentence that can be shown as it is. This table is
complete, and a test compares it with the source.

| Status | Code | Meaning, and what the interface should do |
| --- | --- | --- |
| 401 | `not_signed_in` | Go to sign-in, and return to the same page afterwards |
| 401 | `sign_in_failed` | Same answer for a wrong password and an unknown address |
| 403 | `wrong_password` | The current password is not correct. Keep the form. |
| 403 | `csrf_failed` | Read `GET /me` again for a new token, then repeat once |
| 403 | `origin_refused` | The page is served from an address that is not allowed. A setup fault. |
| 403 | `not_allowed` | The person may see this but not do it. Hide the action. |
| 403 | `sample_account` | Not possible with a sample account |
| 404 | `not_found` | Missing, or not visible to this person. Never say which. |
| 404 | `invite_not_valid` | Wrong, used up, expired or cancelled. Never say which. |
| 409 | `try_again` | Someone changed the same thing. Repeat with the same key. |
| 409 | `out_of_date` | Read again and show the new state, then let the person decide |
| 409 | `email_taken` | An account already uses this address |
| 409 | `last_organiser` | A space needs an organiser. When deleting an account, `spaces` names them. |
| 409 | `skill_exists` | Already in the profile, or already on the space's list |
| 409 | `too_many_goals`, `too_many_invites`, `too_many_skills`, `too_many_requests` | A limit is reached. Remove or finish one first. |
| 409 | `not_offered` | The person does not take requests for this skill now |
| 409 | `already_asked` | The same request is still waiting |
| 409 | `already_booked` | You have a session at this time |
| 409 | `not_available` | The other person cannot. Nothing more is said about them. |
| 409 | `week_full` | The teacher's weekly limit is reached |
| 409 | `part_of_swap` | Answer the swap, not its half |
| 409 | `expired`, `already_accepted`, `already_declined`, `already_withdrawn`, `already_expired` | The request was already settled. Read it again. |
| 409 | `already_completed`, `already_cancelled`, `already_not_held`, `already_unconfirmed` | The session is final. Read it again. |
| 409 | `already_started`, `not_finished` | Too late to cancel or change, or too early to confirm |
| 409 | `session_full` | The last seat has gone |
| 409 | `already_joined`, `own_session` | Already in this session, as a learner or as its teacher |
| 409 | `seats_taken` | More seats are in use than the new number |
| 409 | `nothing_to_decide`, `not_affected` | The action does not apply to this session or person |
| 413 | `too_large` | The request is over 100,000 bytes |
| 422 | `invalid_input` | `errors` lists each `field` with a `message`. Show it beside the field. |
| 422 | `weak_password` | The password is the email address |
| 422 | `unknown_skill` | Not on this space's list |
| 422 | `invalid_level`, `invalid_time`, `overlapping_times`, `same_time` | The values do not fit together. The title says how. |
| 422 | `not_yourself` | Choose someone else |
| 422 | `key_reused` | The `Idempotency-Key` was used for something else. A fault in the interface. |
| 422 | `invalid_cursor` | Start again from the first page |
| 429 | `too_many_attempts` | Wait, then try again |
| 500 | `internal_error` | A fault. Offer to try again. |
| 503 | `unavailable`, `sample_not_loaded` | The database cannot be reached, or there is no sample space |
| other | `http_error` | For example 405 for a method that does not exist |

### Refusals for guests

| Status | Code | Meaning, and what the interface should do |
| --- | --- | --- |
| 403 | `not_a_guest` | Only a guest can reset, or ask for an answer |
| 409 | `signed_in` | Someone is signed in to a real account. Offer to sign out first. |
| 409 | `already_answered` | Nobody else has to confirm this session. Read it again. |
| 503 | `demo_full` | Every guest place is taken. Say so, and show the pictures. |
| 403 | `guests_only` | This server is a demonstration without real accounts. Offer to try it as a guest. |

### Resources and activity

| Status | Code | Meaning, and what the interface should do |
| --- | --- | --- |
| 422 | `invalid_day` | A learning log is for today or yesterday only |
| 422 | `unknown_resource` | Not on the list of resources. Read the list again. |

### Profiles, languages and learning together

| Status | Code | Meaning, and what the interface should do |
| --- | --- | --- |
| 409 | `not_together` | They are not both learning this skill with learning together switched on. Also the answer when one of them blocked the other. |
| 422 | `unknown_institution` | Not on the list. Search again, or add it. |
| 422 | `link_not_allowed` | In a private pair, a link must be from Jitsi, Google Meet, Zoom or Microsoft Teams |

Existing codes are used in these new places:

- `week_full` also means that one of the two already has three sessions of learning together in seven days.
- `not_offered` is also the answer when one person blocked the other, including for something that was already waiting.
- `sample_account` is also the answer when a demo account adds an institution.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET /lists` | Fixed choices for a profile | Anyone |
| `GET`, `PUT /me/learner-profile` | Own studies, languages and portrait. `PUT` replaces all of it. | Signed in |
| `GET /institutions?query=`, `POST /institutions` | Find at most ten, or add one. Adding a known one returns it. | Signed in |
| `GET …/members/{id}` | Now has `about`, which is null when the person hides it or entered nothing | Member |
| `GET …/suggestions?relationship=` | `any`, `mentor`, `together` or `exchange`. Without it, the answer is that of version 1, `exchange` is always false and `hidden_by_language` is 0. | Member |
| `POST …/requests` with `kind: together` | `teacher_id` is the person who was asked. They only host: `i_teach` is false for both, both may give `new_level`, and there is one seat. | Member |
| `GET …/sessions/{id}/replacements` | Each result now has a `relationship`, which is the `kind` to ask for | Affected person |

### Discovery, contacts, pairs, blocks and reports

| Status | Code | Meaning, and what the interface should do |
| --- | --- | --- |
| 403 | `discovery_off` | This server does not offer discovery. Hide it. Leaving, blocking and reporting still work. |
| 403 | `discovery_closed` | Switch your own discovery profile on first |
| 403 | `account_too_new` | Contacts can be sent a day after joining |
| 409 | `show_first` | To filter by a field, show your own first. The title names it. |
| 409 | `already_connected` | There is already a private pair with this person |
| 409 | `they_asked_first` | This person has asked you. Offer to answer. |
| 409 | `asked_before` | The same person can be asked again after 90 days |
| 409 | `not_taking_contacts` | Not possible now. No reason is given, and the interface should not guess one. |
| 409 | `too_many_contacts` | Five contacts are waiting. Withdraw one, or wait. |
| 409 | `too_many_pairs` | You have 20 private pairs. End one first. |
| 409 | `already_closed` | The other person is no longer available. Remove the buttons. |

### Videos from YouTube

Separate from the checked lessons, never reviewed, and without XP (D87, D88, D91).

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET /videos/search?q=&level=&kind=&language=` | Search YouTube. Always 200: `state` is `ok`, `off`, `used_up`, `wait` or `unavailable`, and `search_url` always works. Send it when the person presses Search, never while they type. | Signed in |
| `GET /videos/ideas` | Words to search for, from one's own skills and goals. Never asks YouTube. | Signed in |
| `GET /videos/mine` | Saved or finished | Signed in |
| `PUT /videos/{id}/mark` | Save, or say that it is finished | Signed in |
| `GET`, `PUT …/sessions/{id}/videos` | At most 10 for a session | Participant |

- Show the title and the order exactly as they come, apart from the lessons, with YouTube's icon.
- After 28 days without being read again, everything except the address is empty.
- `state` can be `ok` with an older `read_at`: an answer up to 28 days old is shown when YouTube cannot be asked.

### Blocks and names

A block hides two people from each other everywhere, wherever it was made, and ends their pair (D89). Members of a shared community stay in its member list. In a pair, `display_name` is the public name, never the name of the account (D90), `portrait` is shown as in a community, and `about` holds what the partner shows in discovery, and the time zone (D86).

A person who is hidden, blocked, switched off, in another demonstration or unknown always gives
the same 404.

## The committed description

[api/openapi.json](api/openapi.json) is the exact description of every request and answer. A
test fails when it differs from the code, so no change goes unrecorded. To record one, run this
in `backend/`, and add a line to the history below:

```bash
uv run python -m app.cli describe > ../docs/api/openapi.json
```

## Change history

| Phase | Change |
| --- | --- |
| 1 | Added `GET …/members/{id}`, which the permission table needs, `GET` and `PATCH …/me` for the weekly limit, and `GET /health` |
| 2 | Suggestions and the graph take a `limit`, and return the total. Suggestions also return `hints` about missing profile information. No scores are returned. |
| 3 | Added withdrawing a swap, keeping half a swap and previewing a departure (D58). Leaving a space now also ends coming sessions and requests. The graph has a `completed` lens, a `learned` link and `connections`. |
| 4 | Added changing the password and email, signing out other browsers, deleting an account and `GET …/waiting`. Sessions have `answer_by` and can be `unconfirmed`. A `too_large` refusal. Errors are now described in OpenAPI. |
| Final refinements | Added searching YouTube and videos in sessions. A block works for the whole account (D89), and a pair shows chosen names (D90). No field was removed. |
| Before hosting | `GET /demo/scenarios` also says `guests_only`. No field was removed. |
