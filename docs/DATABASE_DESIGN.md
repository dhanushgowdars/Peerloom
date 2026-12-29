# Database design

**Status:** the tables for Phases 1 to 4 exist. **Update when:** a migration is added.

The [roadmap](PEERLOOM_ROADMAP.md#5-database-proposal) holds the relationship diagram, table list and rules. This document explains how those rules are enforced. The [migrations](../backend/migrations/versions/0001_foundation.py) are the exact definition, and this document explains the reasoning. PostgreSQL 15 or later is needed.

## Conventions

- Identifiers are UUIDs, so they do not reveal how many records exist.
- Every table has `created_at`. Tables that change also have `updated_at`.
- Moments in time are `timestamptz`. Weekly hours are minutes from midnight in local time, with a named time zone.
- Statuses are text with a check constraint, which is simpler to change than a PostgreSQL enum.
- Every space-owned table has a `space_id`, directly or through its membership.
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
| History cannot be edited or deleted | Trigger that refuses it, except for the sample space | 1 |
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
| Weekly teaching limit | Lock the teacher's membership, count, then insert | 3 |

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
8. Seats and bookings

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
- A seat is `left` when the learner gave it up, and `released` when the session was cancelled. Only the second kind shows replacements.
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

Going back to `0003` stops if an `unconfirmed` session exists, because the earlier version cannot store it. Restore a backup instead.

Phase 2 needed no further indexes. A space of 500 people is read well within the time limit.

The database owner can bypass the history trigger, for example with `TRUNCATE`. It guards against mistakes in the application, not against an administrator.
