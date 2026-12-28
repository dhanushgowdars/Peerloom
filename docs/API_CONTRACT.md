# API contract

**Status:** the endpoints for Phases 1 and 2 exist. The rest are planned. Frozen in Phase 4. **Update when:** an endpoint is added or changed.

The generated OpenAPI file is the exact contract. Run the [backend](../backend/README.md) and open `/docs` to read it. This document records conventions and endpoints. The original prototype's API is described in the [README](../README.md#api).

## Conventions

- Base path `/api/v1`. JSON in and out. Field names use `snake_case`.
- Times are ISO 8601 in UTC. Weekly hours also carry a time zone name.
- Sign-in uses an HttpOnly cookie. State-changing requests also need the `csrf_token` from sign-in or `GET /me`, sent in the `X-CSRF-Token` header.
- Lists of members and skills use `limit` and `cursor`, and return `next_cursor`. Other lists are short, have a maximum, and return `items` only.
- Unknown fields are refused, so a spelling mistake is never ignored.
- Requests that create a session, swap, seat or cancellation need an `Idempotency-Key` header.
- Updates to a session send the `version` last read.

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

| Status | Used when |
| --- | --- |
| 401 | Not signed in |
| 403 | A member of the space without the required role |
| 404 | Missing, or in a space the caller does not belong to. The two look identical. |
| 409 | Full, already booked, out of date, or not allowed in the current state |
| 422 | Invalid input. Field errors are in `errors`, without repeating what was sent. |
| 429 | Too many attempts |
| 503 | The database cannot be reached, or the sample has not been loaded |

## Planned endpoints

Paths below `/spaces/{space_id}` are shortened to `…`.

### Phase 1

Built. `GET /health` also reports whether the service can reach its database.

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /auth/register`, `/auth/sign-in`, `/auth/sign-out` | Account access | Anyone |
| `POST /auth/demo` | Enter the sample space | Anyone, demo mode only |
| `GET`, `PATCH /me` | Own account | Signed in |
| `GET`, `POST /spaces` | List or create spaces | Signed in |
| `POST /invites/accept` | Join with a code | Signed in |
| `GET`, `PATCH …` | Space details | Member to read, organiser to change |
| `GET …/members` | Member list | Member |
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
| `GET …/graph?lens=&limit=` | Graph centred on the caller. The lens is `help_me` or `help_others`. A third, for completed sessions, comes in Phase 3. | Member |
| `GET …/graph/path?to=` | Shortest connection to a person or skill | Member |
| `POST …/graph/what-if` | Preview a new skill. Saves nothing. | Member |
| `GET …/organiser/gaps` | Skills wanted against offered | Organiser |

### Phase 3

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET`, `POST …/requests` | Own requests, or a new one | Member |
| `POST …/requests/{id}/accept`, `/decline`, `/withdraw`, `/counter` | Respond | Participant |
| `POST …/swaps`, `…/swaps/{id}/accept`, `/decline` | Propose or respond to a swap | Participant |
| `GET …/sessions`, `GET`, `PATCH …/sessions/{id}` | View, and edit agenda, notes, link and seats | Participant |
| `GET …/sessions/open` | Sessions with free seats | Member |
| `POST …/sessions/{id}/seats` | Join | Member |
| `GET …/sessions/{id}/cancellation-preview` | Who would be affected | Participant |
| `POST …/sessions/{id}/cancel` | Cancel, or leave a seat | Participant |
| `GET …/sessions/{id}/replacements` | Ranked alternatives | Affected learner |
| `POST …/sessions/{id}/reflections` | Confirm and reflect | Participant |
| `GET …/organiser/unanswered` | Counts only, no contents | Organiser |

## Change history

| Phase | Change |
| --- | --- |
| 1 | Added `GET …/members/{id}`, which the permission table needs, `GET` and `PATCH …/me` for the weekly limit, and `GET /health` |
| 2 | Suggestions and the graph take a `limit`, and return the total. Suggestions also return `hints` about missing profile information. No scores are returned. |
