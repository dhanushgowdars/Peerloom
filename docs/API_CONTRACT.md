# API contract

**Status:** draft, no endpoints exist yet. Frozen in Phase 4. **Update when:** an endpoint is added or changed.

Once the service exists, its generated OpenAPI file is the exact contract. This document records conventions and the planned endpoints. The original prototype's API is described in the [README](../README.md#api).

## Conventions

- Base path `/api/v1`. JSON in and out. Field names use `snake_case`.
- Times are ISO 8601 in UTC. Weekly hours also carry a time zone name.
- Sign-in uses an HttpOnly cookie. State-changing requests also need a matching anti-forgery header.
- Lists use `limit` and `cursor`, and return `next_cursor`.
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
| 422 | Invalid input |
| 429 | Too many attempts |

## Planned endpoints

Paths below `/spaces/{space_id}` are shortened to `…`.

### Phase 1

| Method and path | Purpose | Who |
| --- | --- | --- |
| `POST /auth/register`, `/auth/sign-in`, `/auth/sign-out` | Account access | Anyone |
| `POST /auth/demo` | Enter the sample space | Anyone, demo mode only |
| `GET`, `PATCH /me` | Own account | Signed in |
| `GET`, `POST /spaces` | List or create spaces | Signed in |
| `POST /invites/accept` | Join with a code | Signed in |
| `GET`, `PATCH …` | Space details | Member, organiser |
| `GET …/members` | Member list | Member |
| `PATCH`, `DELETE …/members/{id}` | Change role, remove or leave | Organiser, or self to leave |
| `GET`, `POST …/invites`, `DELETE …/invites/{id}` | Manage invites | Organiser |
| `GET …/skills`, `POST …/skills` | Skill list, add a skill | Member, organiser |
| `GET`, `POST …/me/skills`, `PATCH`, `DELETE …/me/skills/{id}` | Own skills | Member |
| `GET`, `POST …/me/goals`, `PATCH`, `DELETE …/me/goals/{id}` | Own goals | Member |
| `GET`, `PUT …/me/availability` | Own weekly free time | Member |

### Phase 2

| Method and path | Purpose | Who |
| --- | --- | --- |
| `GET …/suggestions?skill_id=` | Ranked people with reasons, or a stated gap | Member |
| `GET …/graph?lens=` | Graph centred on the caller | Member |
| `GET …/graph/path?to=` | Shortest connection | Member |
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

None yet.
