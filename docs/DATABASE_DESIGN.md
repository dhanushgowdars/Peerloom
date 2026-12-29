# Database design

**Status:** all 40 tables exist, built by migrations `0001` to `0016`. **Update when:** a migration is added.

This document shows the tables as they are now, and explains how their rules are enforced. The [roadmap](PEERLOOM_ROADMAP.md#5-database-proposal) holds the first proposal, which has fewer tables. The [migrations](../backend/migrations/versions/0001_foundation.py) are the exact definition, and this document explains the reasoning. PostgreSQL 15 or later is needed.

**On this page:** [Tables](#the-tables) · [Conventions](#conventions) · [Guarantees](#how-each-guarantee-is-enforced) · [Locking order](#locking-order) · [Migrations](#migrations) · [History of migrations](#migration-history)

## The tables

The diagrams show each area with its main columns. Times of creation and change are left out. A table can appear in several diagrams, and has its columns only in the first.

`||` means exactly one, `o|` none or one, and `o{` any number.

| Area | Tables |
| --- | --- |
| [People and communities](#people-and-communities) | `users`, `user_sessions`, `known_devices`, `learner_profiles`, `institutions`, `spaces`, `memberships`, `invites` |
| [Skills, goals and time](#skills-goals-and-time) | `skills`, `skill_links`, `member_skills`, `goals`, `availability`, `recommendations` |
| [Requests and swaps](#requests-and-swaps) | `requests`, `swaps` |
| [Sessions](#sessions) | `sessions`, `seats`, `bookings`, `reflections` |
| [Discovery and private pairs](#discovery-and-private-pairs) | `discovery_profiles`, `discovery_skills`, `contacts`, `blocks`, `reports` |
| [Lessons and videos](#lessons-and-videos) | `resources`, `resource_marks`, `session_resources`, `path_steps`, `videos`, `video_marks`, `session_videos`, `video_searches` |
| [Activity and history](#activity-and-history) | `learning_log`, `xp_events`, `notifications`, `events` |
| [Guests and service tables](#guests-and-service-tables) | `sandboxes`, `idempotency_keys`, `rate_limits` |

### People and communities

Accounts, and what people say about themselves:

```mermaid
erDiagram
    direction LR
    users ||--o{ user_sessions : "is signed in with"
    users ||--o{ known_devices : "has used"
    users ||--o| learner_profiles : "describes in"
    institutions |o--o{ learner_profiles : "is chosen in"
    users {
        uuid id PK
        text display_name
        text email
        text password_hash
        text time_zone
        text portrait
        boolean is_sample
        timestamp suspended_at
        timestamp deleted_at
        uuid sandbox_id FK
    }
    user_sessions {
        uuid id PK
        uuid user_id FK
        bytes token_hash UK
        timestamp expires_at
        timestamp revoked_at
    }
    known_devices {
        uuid id PK
        uuid user_id FK
        bytes token_hash UK
        timestamp expires_at
    }
    learner_profiles {
        uuid user_id PK, FK
        uuid institution_id FK
        text department
        text country_code
        text city
        json languages
        boolean show_in_communities
    }
    institutions {
        uuid id PK
        text name
        text country_code
    }
```

Communities and their members:

```mermaid
erDiagram
    users ||--o{ memberships : "has"
    spaces ||--o{ memberships : "contains"
    spaces ||--o{ invites : "offers"
    users ||--o{ invites : "creates"
    spaces {
        uuid id PK
        text name
        text time_zone
        text kind
        boolean is_sample
        uuid sandbox_id FK
    }
    memberships {
        uuid id PK
        uuid user_id FK
        uuid space_id FK
        text role
        text status
        integer weekly_limit
        text shown_name
        boolean on_leaderboard
    }
    invites {
        uuid id PK
        uuid space_id FK
        uuid created_by FK
        bytes code_hash UK
        timestamp expires_at
        integer max_uses
        integer use_count
    }
```

- A `space` is a community (`group`) or a private pair (`pair`). A pair has two people and no organiser, and [a trigger](#how-each-guarantee-is-enforced) keeps it so.
- Almost everything that a person does in a community points to the membership, not to the account. The same person in two communities is kept apart.

### Skills, goals and time

The skills, and what each member says about them:

```mermaid
erDiagram
    spaces |o--o{ skills : "may add its own"
    skills ||--o{ skill_links : "first skill"
    skills ||--o{ skill_links : "second skill"
    memberships ||--o{ member_skills : "teaches or learns"
    skills ||--o{ member_skills : "is listed in"
    memberships ||--o{ goals : "sets"
    skills ||--o{ goals : "is about"
    memberships ||--o{ availability : "is free at"
    skills {
        uuid id PK
        uuid space_id FK
        text name
        text area
    }
    skill_links {
        uuid id PK
        uuid skill_a_id FK
        uuid skill_b_id FK
        text kind
    }
    member_skills {
        uuid id PK
        uuid membership_id FK
        uuid skill_id FK
        text direction
        integer level
        integer target_level
        boolean open_to_requests
        boolean study_together
    }
    goals {
        uuid id PK
        uuid membership_id FK
        uuid skill_id FK
        text text
        date target_date
        text status
    }
    availability {
        uuid id PK
        uuid membership_id FK
        integer weekday
        integer start_minute
        integer end_minute
        text time_zone
    }
```

The latest suggestions:

```mermaid
erDiagram
    memberships ||--o{ recommendations : "is shown"
    memberships ||--o{ recommendations : "is suggested in"
    skills ||--o{ recommendations : "is wanted in"
    skills ||--o{ recommendations : "is taught in"
    recommendations {
        uuid id PK
        uuid membership_id FK
        uuid suggested_id FK
        uuid wanted_skill_id FK
        uuid taught_skill_id FK
        text kind
        json reasons
        text rule_version
        bytes input_hash
    }
```

- A skill without a space is in the shared list. The graph of skills is `skill_links`, and is ordinary rows, not a graph database.
- `recommendations` remembers the latest suggestion, so that it can be traced to its rules and input. Suggestions are always worked out again.

### Requests and swaps

```mermaid
erDiagram
    spaces ||--o{ requests : "holds"
    spaces ||--o{ swaps : "holds"
    memberships ||--o{ requests : "sends"
    memberships ||--o{ requests : "receives"
    memberships ||--o{ requests : "would teach or host"
    skills ||--o{ requests : "is asked for in"
    requests |o--o| requests : "suggests another time for"
    requests ||--o| swaps : "is the first half of"
    requests ||--o| swaps : "is the second half of"
    memberships ||--o{ swaps : "proposes"
    memberships ||--o{ swaps : "is asked in"
    requests {
        uuid id PK
        uuid space_id FK
        uuid sender_id FK
        uuid recipient_id FK
        uuid teacher_id FK
        uuid skill_id FK
        uuid previous_id FK, UK
        text kind
        timestamp starts_at
        timestamp ends_at
        timestamp expires_at
        text message
        text status
    }
    swaps {
        uuid id PK
        uuid space_id FK
        uuid proposer_id FK
        uuid partner_id FK
        uuid first_request_id FK, UK
        uuid second_request_id FK, UK
        timestamp expires_at
        text status
        timestamp proposer_accepted_at
        timestamp partner_accepted_at
    }
```

### Sessions

The session, and where it comes from:

```mermaid
erDiagram
    direction LR
    spaces ||--o{ sessions : "holds"
    requests ||--o| sessions : "becomes"
    swaps |o--o{ sessions : "makes two"
    skills ||--o{ sessions : "is learned in"
    memberships ||--o{ sessions : "teaches or hosts"
    sessions {
        uuid id PK
        uuid space_id FK
        uuid teacher_id FK
        uuid skill_id FK
        uuid request_id FK, UK
        uuid swap_id FK
        text kind
        timestamp starts_at
        timestamp ends_at
        integer seat_count
        text status
        integer version
        text agenda
        text notes
        text meeting_link
        timestamp kept_at
    }
```

The people in it, their time and their answers:

```mermaid
erDiagram
    sessions ||--o{ seats : "has"
    memberships ||--o{ seats : "takes"
    sessions ||--o{ bookings : "takes time as"
    users ||--o{ bookings : "gives time in"
    sessions ||--o{ reflections : "is answered in"
    memberships ||--o{ reflections : "writes"
    seats {
        uuid id PK
        uuid session_id FK
        uuid learner_id FK
        text status
    }
    bookings {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        timerange during
        text status
    }
    reflections {
        uuid id PK
        uuid session_id FK
        uuid author_id FK
        boolean happened
        text note
        integer new_level
    }
```

- **A booking points to the account, and not to the membership.** That is how one person cannot be booked twice, whichever communities the two sessions are in.
- In a session of the kind `together` nobody teaches. `teacher_id` is then the person who was asked.

The rules are explained in [Sessions and scheduling](SESSIONS.md).

### Discovery and private pairs

What someone chooses to show:

```mermaid
erDiagram
    direction LR
    users ||--o| discovery_profiles : "may switch on"
    discovery_profiles ||--o{ discovery_skills : "publishes"
    skills ||--o{ discovery_skills : "is listed in"
    discovery_profiles {
        uuid user_id PK, FK
        uuid public_id UK
        text public_name
        boolean show_languages
        boolean show_country
        boolean show_city
        boolean show_institution
        boolean show_department
        list usual_times
    }
    discovery_skills {
        uuid id PK
        uuid user_id FK
        uuid skill_id FK
        text direction
        integer level
        integer target_level
        boolean study_together
    }
```

Contacts:

```mermaid
erDiagram
    users ||--o{ contacts : "sends"
    users ||--o{ contacts : "receives"
    skills ||--o{ contacts : "is about"
    spaces |o--o{ contacts : "is the pair made by"
    contacts {
        uuid id PK
        uuid sender_id FK
        uuid recipient_id FK
        uuid skill_id FK
        uuid space_id FK
        text kind
        text status
        timestamp expires_at
        timestamp answered_at
    }
```

Blocks and reports:

```mermaid
erDiagram
    users ||--o{ blocks : "blocks"
    users ||--o{ blocks : "is blocked in"
    users |o--o{ reports : "reports"
    users ||--o{ reports : "is reported in"
    blocks {
        uuid id PK
        uuid blocker_id FK
        uuid blocked_id FK
        text seen_name
    }
    reports {
        uuid id PK
        uuid reporter_id FK
        uuid reported_id FK
        text reason
        text detail
        json evidence
        text status
        timestamp resolved_at
    }
```

- No row in `discovery_profiles` means that nobody can find this person. The public id is new each time someone switches discovery on.
- When a contact is accepted, it points to the new pair. The two people then have ordinary memberships there, with the name each chose for discovery.

### Lessons and videos

Checked lessons and learning paths:

```mermaid
erDiagram
    direction LR
    skills ||--o{ resources : "is taught by"
    users ||--o{ resource_marks : "saves or finishes"
    resources ||--o{ resource_marks : "is marked in"
    sessions ||--o{ session_resources : "uses"
    resources ||--o{ session_resources : "is used in"
    skills ||--o{ path_steps : "is followed in"
    resources ||--o{ path_steps : "is a step in"
    resources {
        uuid id PK
        uuid skill_id FK
        text title
        text publisher
        text url UK
        text kind
        integer level_from
        integer level_to
        text language
        date checked_on
        boolean retired
    }
    resource_marks {
        uuid user_id PK, FK
        uuid resource_id PK, FK
        timestamp saved_at
        timestamp finished_at
    }
    session_resources {
        uuid session_id PK, FK
        uuid resource_id PK, FK
        integer position
    }
    path_steps {
        uuid id PK
        text path
        integer position
        uuid skill_id FK
        uuid resource_id FK
        text title
        text do_together
    }
```

What YouTube found:

```mermaid
erDiagram
    users ||--o{ video_marks : "saves or finishes"
    videos ||--o{ video_marks : "is marked in"
    sessions ||--o{ session_videos : "uses"
    videos ||--o{ session_videos : "is used in"
    videos {
        uuid id PK
        text kind
        text youtube_id
        text title
        text channel
        integer seconds
        timestamp read_at
    }
    video_marks {
        uuid user_id PK, FK
        uuid video_id PK, FK
        timestamp saved_at
        timestamp finished_at
    }
    session_videos {
        uuid session_id PK, FK
        uuid video_id PK, FK
        integer position
    }
```

- Checked lessons (`resources`) and what YouTube found (`videos`) are kept apart on purpose (D87).
- `video_searches` stands alone: a hash of the search, the ids of the videos that were found, and when. The words are not kept.

### Activity and history

What a person learned and earned:

```mermaid
erDiagram
    users ||--o{ learning_log : "writes"
    skills |o--o{ learning_log : "is about"
    users ||--o{ xp_events : "earns"
    users |o--o{ xp_events : "is the partner in"
    spaces |o--o{ xp_events : "is where"
    skills |o--o{ xp_events : "is for"
    learning_log {
        uuid id PK
        uuid user_id FK
        date day
        integer minutes
        uuid skill_id FK
        text note
    }
    xp_events {
        uuid id PK
        uuid user_id FK
        text kind
        text source
        integer points
        date day
        uuid space_id FK
        uuid skill_id FK
        uuid partner_id FK
    }
```

Notices, and the history of everything:

```mermaid
erDiagram
    users ||--o{ notifications : "receives"
    spaces |o--o{ notifications : "is where"
    spaces |o--o{ events : "is where"
    users |o--o{ events : "did"
    notifications {
        uuid id PK
        uuid user_id FK
        text kind
        uuid space_id FK
        uuid subject_id
        timestamp read_at
    }
    events {
        uuid id PK
        uuid space_id FK
        uuid actor_id FK
        text type
        uuid subject_id
    }
```

- `events` is the history: who did what, to what, and when. It never holds what someone wrote. `subject_id` can point to different tables, so it has no foreign key.
- XP is written once for each `kind` and `source`, and matching never reads it (D78).

### Guests and service tables

```mermaid
erDiagram
    sandboxes |o--o{ users : "owns the people of"
    sandboxes |o--o{ spaces : "owns the communities of"
    users ||--o{ idempotency_keys : "sent"
    spaces ||--o{ idempotency_keys : "is where"
    sandboxes {
        uuid id PK
        text scenario
        integer variant
        json profile
        uuid guest_id
        timestamp last_used_at
        timestamp expires_at
    }
    idempotency_keys {
        uuid id PK
        uuid user_id FK
        uuid space_id FK
        text key
        bytes request_hash
        json response
    }
    rate_limits {
        bytes key_hash PK
        timestamp window_start
        integer count
    }
```

- A real account has no `sandbox_id`. Deleting a sandbox deletes its people and communities, and everything that belongs to them. [Security](SECURITY.md#guests-are-kept-apart) shows how guests are kept apart.
- `guest_id` is the guest's own account. It has no foreign key, because the account already points here.

## Conventions

- Identifiers are UUIDs, so they do not reveal how many records exist. Tables that only join two others use both identifiers as their key.
- Every table with an identifier of its own has `created_at`. Many that change also have `updated_at`.
- Moments in time are `timestamptz`. Weekly hours are minutes from midnight in local time, with a named time zone.
- Statuses are text with a check constraint, which is simpler to change than a PostgreSQL enum.
- Everything that belongs to a space leads to it, by its own `space_id` or through its membership or session.
- Records with history are cancelled or closed, not deleted.

## How each guarantee is enforced

| Guarantee | Mechanism | Phase |
| --- | --- | --- |
| One account per email | Unique index on the lower-case email | 1 |
| One membership per user and space | Unique constraint | 1 |
| A space always has an organiser | Lock the space row, count, then change | 1 |
| An invite is not used too often | Conditional update that succeeds only below its limit | 1 |
| Levels make sense for teaching or learning | Check constraint | 1 |
| A pair of skills is linked once, in either order | Unique index on the ordered pair | 1 |
| History cannot be edited or deleted | Trigger that refuses it. Only the history of a sample space, or of a guest's copy, can be deleted. | 1 |
| Free time does not overlap | Exclusion constraint on member, weekday and minutes | 1 |
| Nobody is suggested to themselves | Check constraint | 2 |
| One stored suggestion per viewer, person and skill | Unique constraint | 2 |
| Nobody is booked twice | Lock each person, check, then insert. An exclusion constraint on user and time is the final guarantee, below. | 3 |
| A session is not oversold | Lock the session row, count active seats, then insert | 3 |
| One active seat per learner | Partial unique index | 3 |
| A swap is both or neither | One transaction, with both request rows locked | 3 |
| Repeating a request has one effect | Unique key per user, stored with the first result | 3 |
| No stale edits | Lock the session row, then compare its version number | 3 |
| A finished request, swap or session is never reopened | Trigger that refuses a change from a final status | 3 |
| The same thing is not asked twice while waiting | Partial unique index | 3 |
| Weekly teaching limit | Lock the teacher's membership, count, then insert. In a private pair the account is locked too, because all pairs count together. | 3 |
| A pair has two people and no organiser, also after one has left | Trigger on `memberships` | Complete scope |
| A guest's copy never touches another copy or a real account | Triggers on `memberships`, `contacts`, `blocks` and `reports` | Complete scope |
| Two people have one waiting contact, whoever asked | Partial unique index on the ordered pair | Complete scope |
| XP is counted once for each thing | Unique constraint on person, kind and source | Complete scope |

### Booking constraint

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE bookings
  ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (user_id WITH =, during WITH &&)
  WHERE (status = 'active');
```

`during` includes its start and excludes its end, so back-to-back sessions are allowed. Teachers and learners both have bookings. The constraint covers every space a person belongs to.

If a booking fails because of another space, the message says only that the person is unavailable. It does not name the other space.

## Locking order

Always lock in this order, and by ascending identifier within each type, to avoid deadlocks:

1. Idempotency key, for a request that has one
2. Space
3. Membership
4. Swap
5. Requests
6. Sessions
7. Users, before accepting, taking a seat or adding bookings, to block someone, or to change or delete an account
8. Seats and bookings, contacts and blocks

Step 7 exists because two people booking each other in different spaces hold different memberships. Without it, PostgreSQL could stop one of them for a deadlock while checking for overlap. Someone who blocks locks both users too, so an answer at the same moment comes either before the block or is refused.

## Migrations

- Each migration can run forwards and backwards, and is tested both ways from empty.
- A migration is never edited after it has been merged. Add a new one.
- Sample data is loaded by a separate command, never by a migration.

## Upgrade, backup and recovery

The commands are in the [backend instructions](../backend/README.md#back-up-and-restore).

- Back up before every upgrade. Then run `setup`, and then `check`.
- If an upgrade fails, nothing changes, because each migration is one transaction.
- To undo a successful upgrade, restore the backup. Going backwards by migration is for development.
- CI restores a backup after damaging the data, and compares every row of every table.
- A backup contains accounts that were deleted after it was made. After restoring one, delete them again. Keep backups for a limited time.

## Deleted accounts

The row in `users` stays, with `deleted_at`, because past sessions and history point to it. It holds no name, address or password. A test searches every table for what was erased.

## Requests, swaps and sessions

- A request records who teaches, because after another time is suggested the person asking can be the teacher.
- A swap points to its two requests, and both of its sessions point back to it. Each acceptance has a time.
- A seat is `left` when the learner gave it up, and `released` when the session was cancelled. The learner of a `released` seat sees replacements. In a session of learning together, the host sees them too when the other person gave up the seat.
- Time given up is kept as a `released` booking, which the constraint ignores.
- An expired request has an event without an actor, because nobody did it. Going back to migration `0002` stops if any exist, because history cannot be edited.
- Idempotency keys are kept for 24 hours (D50).
- `unconfirmed` is a final state (D61). Like expiry, it is stored when someone involved looks, with an event that has no actor. Until then the application already treats the session as unconfirmed.

## Migration history

| Migration | Phase | Adds |
| --- | --- | --- |
| `0001` | 1 | `users`, `user_sessions`, `spaces`, `memberships`, `invites`, `skills`, `skill_links`, `member_skills`, `goals`, `availability`, `events`, `rate_limits` |
| `0002` | 2 | `recommendations` |
| `0003` | 3 | `requests`, `swaps`, `sessions`, `seats`, `bookings`, `reflections`, `idempotency_keys`, and the trigger that keeps final statuses |
| `0004` | 4 | `known_devices`, `users.deleted_at`, and the session status `unconfirmed` |
| `0005` | Complete scope | `institutions`, `learner_profiles`, portraits, and who would learn together |
| `0006` | Complete scope | `kind` on requests, sessions and suggestions |
| `0007` | Complete scope | `discovery_profiles`, `discovery_skills`, `contacts`, `blocks`, `reports`, private pairs |
| `0008` | Complete scope | `resources`, `resource_marks`, `session_resources`, `path_steps` |
| `0009` | Complete scope | `learning_log`, `xp_events`, `notifications` |
| `0010` | Complete scope | `sandboxes`, and triggers that keep guest copies apart |
| `0011` | Complete scope | `blocks.seen_name`, so that a person can recognise whom they blocked |
| `0012` | Complete scope | Indexes that make deleting a guest copy fast |
| `0013` | Complete scope | `blocks.place`: where someone was blocked (D85) |
| `0014` | Final refinements | `videos`, `video_searches`, `video_marks`, `session_videos`. Everything that came from YouTube can be empty, because it is cleared before 30 days (D88). |
| `0015` | Final refinements | One block for two people, without a place (D89). `memberships.shown_name`: the name that someone has in a private pair (D90) |
| `0016` | Before hosting | No account name in private pairs that are older than D90 (D92) |

Going back to `0003` stops if an `unconfirmed` session exists, because the earlier version cannot store it. Going back to `0005` stops if someone has asked to learn together, and going back to `0006` stops if a private pair exists. Restore a backup instead.

Phase 2 needed no further indexes. A space of 500 people is read well within the time limit.

The database owner can bypass the history trigger, for example with `TRUNCATE`. It guards against mistakes in the application, not against an administrator.
