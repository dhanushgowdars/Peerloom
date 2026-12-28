# Database design

**Status:** design only, no tables exist yet. **Update when:** a migration is added.

The [roadmap](PEERLOOM_ROADMAP.md#5-database-proposal) holds the relationship diagram, table list and rules. This document explains how those rules are enforced. Once migrations exist, they are the exact definition and this document explains the reasoning.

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
| Free time does not overlap | Exclusion constraint on member, weekday and minutes | 1 |
| Nobody is booked twice | Exclusion constraint on user and time, below | 3 |
| A session is not oversold | Lock the session row, count active seats, then insert | 3 |
| One active seat per learner | Partial unique index | 3 |
| A swap is both or neither | One transaction, with both request rows locked | 3 |
| Repeating a request has one effect | Unique key per user, stored with the first result | 3 |
| No stale edits | Version number checked in the update | 3 |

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

1. Space
2. Swap
3. Requests
4. Sessions
5. Seats and bookings

## Migrations

- Each migration can run forwards and backwards, and is tested both ways from empty.
- A migration is never edited after it has been merged. Add a new one.
- Sample data is loaded by a separate command, never by a migration.

## Settle during implementation

| Question | Phase |
| --- | --- |
| Whether a space-specific skill can later join the shared list | 1 |
| Which indexes are needed, based on measured queries | 2 |
| How long to keep recommendations and idempotency keys | 2 and 3 |

## Migration history

None yet.
