# Sessions and scheduling

**Status:** built and tested. **Update when:** a rule about requests, sessions, time or cancellation changes.

This page explains how two people agree a time, how the session is booked, and what happens when something changes. The code is in [`backend/app/sessions/`](../backend/app/sessions/). The approved rules are in the [roadmap](PEERLOOM_ROADMAP.md#7-booking-swap-and-cancellation-rules).

**On this page:** [Requests](#the-life-of-a-request) · [Sessions](#the-life-of-a-session) · [Who may do what](#who-may-do-what) · [Time](#agreeing-a-time) · [Swaps](#swaps) · [Double booking](#no-double-booking) · [Weekly limit](#the-weekly-limit) · [Cancelling](#cancelling-and-replacements) · [Afterwards](#afterwards) · [What goes wrong](#what-goes-wrong-and-what-happens) · [Tests](#the-tests)

**Three kinds of agreement**

| Kind | What it is |
| --- | --- |
| Teaching session (`teach`) | One person teaches, and one to three people learn |
| Learning together (`together`) | Two people learn the same skill, and nobody teaches. The person who was asked is the host. |
| Swap | Two teaching sessions at different times, one in each direction. Both are agreed, or neither. |

## The life of a request

```mermaid
stateDiagram-v2
    [*] --> pending : someone asks
    pending --> accepted : recipient accepts
    pending --> declined : no, or another time
    pending --> withdrawn : sender withdraws
    pending --> expired : nobody answers in time
    accepted --> [*]
    declined --> [*]
    withdrawn --> [*]
    expired --> [*]
```

- **Accepting makes the session.** Both are saved in one transaction.
- **A request lasts 72 hours,** or until the session would start, if that is sooner.
- **Expiry needs no timer.** Whether a request has expired is worked out whenever it is read or answered. The stored status follows when one of the two next opens the list (D55).
- **Suggesting another time** closes the request, and makes a new one in the other direction. The two are linked. In a teaching session the teacher stays the same. In learning together, the person who is now asked becomes the host. The same time again is refused.
- **An answer is final.** A trigger in the database refuses any later change of status.
- One person can have at most 20 requests waiting, and cannot ask the same person for the same thing twice while the first is waiting.

A swap has the same states. Its two halves always change with it, and cannot be answered alone.

## The life of a session

```mermaid
stateDiagram-v2
    [*] --> confirmed : request accepted
    confirmed --> cancelled : ended before it starts
    confirmed --> completed : both sides say it happened
    confirmed --> not_held : both sides say it did not
    confirmed --> unconfirmed : 14 days without agreement
    cancelled --> [*]
    completed --> [*]
    not_held --> [*]
    unconfirmed --> [*]
```

There is no state for "running now". A session that has started is still `confirmed`, and can no longer be cancelled.

## Who may do what

| Action | Who | When |
| --- | --- | --- |
| Accept, decline, suggest another time | The recipient | While it waits |
| Withdraw | The sender | While it waits |
| Set the number of seats, 1 to 3 | The teacher | Before the start, and not below the seats taken. Learning together always has one. |
| Set the meeting link | The teacher or host | Only `https` links. In a private pair, only Jitsi, Google Meet, Zoom or Teams. |
| Edit the agenda and shared notes | Everyone taking part | Also after a completed session |
| Take a free seat | Another member of the community | Before the start |
| Give up a seat | The learner | Before the start |
| End the session for everyone | The teacher or host | Before the start |
| Say whether it happened | Everyone taking part | After the end |
| State a new level | The learner, or both in learning together | With that answer |

**Organisers have no extra power here.** They see counts, and never the content of someone else's session. Anyone else gets the answer "not found".

## Agreeing a time

```mermaid
flowchart TB
    W["Weekly free time<br/>local hours and a time zone"] --> D["Worked out again<br/>for each date"]
    D --> O["Hours that both share"]
    O --> P["A person picks a time"]
    P --> U["Sent with its offset,<br/>stored in UTC"]
    U --> S["Shown to each person<br/>in their own time zone"]
```

- **Free time is a weekly habit in local hours,** such as Monday from 18:00 to 20:00 in Kolkata. It is not stored in UTC, because then it would move when clocks change.
- **It is turned into real moments for each date.** If the clocks change in one country, only the hours that are really shared are offered. A missing hour is left out, and a repeated hour is two different hours.
- **A session is a fixed moment.** It is stored in UTC, so a later clock change does not move it.
- **The interface shows the time in the zone of one's own profile.** It also shows the other person's time when their clock is different.
- **Free time is a guide and not a rule.** Two people may agree a time outside it. What always counts is that neither is booked already.
- A session starts in the future, at most 90 days ahead, and lasts 15 to 180 minutes.

When asking, only one's *own* bookings are checked. Whether the other person is free is checked when they accept. Otherwise anyone could learn when someone is busy by asking many times (D54).

## Swaps

"I teach you Python, and you teach me guitar." One proposal has two sessions, at two times that do not overlap.

1. By proposing, the first person agrees to both halves.
2. The partner accepts or declines both together.
3. Accepting checks both times for both people, and both weekly limits.
4. If one half is impossible, **nothing is booked**.

After that they are two ordinary sessions. If one is cancelled, the other stays. Its teacher is asked whether to keep it or to cancel it too. Without an answer it stays confirmed.

## No double booking

There are two protections. The first gives a clear answer, and the second cannot be passed.

```mermaid
flowchart TB
    A["Accept a request,<br/>or take a seat"] --> L["Lock the accounts of<br/>those to be booked"]
    L --> C{"Is anyone<br/>already booked?"}
    C -->|"yes"| R["Clear refusal,<br/>nothing saved"]
    C -->|"no"| I["Insert the bookings"]
    I --> X{"Exclusion constraint<br/>in PostgreSQL"}
    X -->|"overlap"| R
    X -->|"free"| OK["Saved together"]
```

1. **Locks and a check** give a clear answer in ordinary use. Accounts are always locked in the same order, so two actions do not wait for each other for ever.
2. **An exclusion constraint** in PostgreSQL makes two overlapping active bookings of one person impossible, even if the application has a fault.

- A booking belongs to the account, so the rule holds **across all communities**.
- Two sessions may touch. One can end at 18:00 and the next start at 18:00.
- The last free seat is protected by a lock on the session. The seats are counted while it is held.

**Measured:** 50 people asked for one last seat at the same moment, 100 times. Each time one succeeded and 49 were refused. In another 100 runs the checks of the application were removed, and the constraint alone still allowed only one booking. The [Phase 3 evidence](evidence/phase-3/README.md) has the details.

## The weekly limit

Each member chooses how many sessions they teach in a week, from 1 to 20. It starts at 3.

- It counts confirmed and completed teaching sessions that start in that week. The week starts on Monday, in the time zone of the community.
- It is checked when asking and again when accepting. A second learner in the same session does not count again.
- Learning together has its own limit for both people: three sessions in any seven days.
- All private pairs of one person count together, so a new pair does not give new room.

## Cancelling, and replacements

1. **Preview.** The person sees exactly who is affected.
2. **Confirm.** The version from the preview is sent back. If anything has changed since, it is refused, and the new state is shown.
3. **Everything is freed together.** The seats, everyone's time and the status change in one transaction.

| Who cancels | What happens |
| --- | --- |
| The teacher or host | The session ends for everyone |
| One of several learners | Only that seat is given up. The session continues. |
| The last learner | The session ends |

**Replacements** come from a separate request, made after the cancellation is saved. A problem there can never undo a cancellation. They are offered to a learner whose session was ended by someone else. In learning together, the host gets them too if the other person cancelled.

They look 14 days ahead. The same time comes first, and open seats come before new people. The person who cancelled is not offered. The [recommendation engine](RECOMMENDATION_ENGINE.md#replacements) explains the order.

**Leaving a community** cancels what the person would have taught, gives up their seats and closes their requests. **A block** ends a private pair and stops waiting requests from being accepted. Sessions already agreed in a community stay, and either person can cancel them.

## Afterwards

When the session has ended, each side says whether it happened.

| Teacher or host | Learners | Result |
| --- | --- | --- |
| Yes | At least one says yes | `completed` |
| No | All say no | `not_held` |
| They disagree, or someone has not answered | | Stays `confirmed`, and the answers can be corrected |
| No agreement 14 days after the end | | `unconfirmed`. This is final, and gives no XP and no level (D61). |

- **A new level counts only when the session is completed.** Only the learner can state it, and it never lowers a level.
- When a learner reaches their target level, the wish to learn is finished. The skill becomes one they could teach, but **closed to requests** until they open it.
- If a learner has left the community, the others can still settle the session.
- A private reflection is shown only to the person who wrote it.

## Changes at the same time

Every session has a **version number**. It rises with every change. An edit or a cancellation must name the version that the person was looking at. If it is old, the answer is `409 out_of_date` with the current session, so nobody overwrites what they have not seen.

Every new request, answer and cancellation from the interface carries an **idempotency key**. A repeat gets the first answer and changes nothing. The [architecture page](ARCHITECTURE.md#one-request-from-start-to-finish) shows this step by step.

## What goes wrong, and what happens

| What goes wrong | What happens | Answer |
| --- | --- | --- |
| The connection fails after "Accept", and the browser tries again | The first answer is given again, and one session exists | The first answer |
| Two people take the last seat | One gets it | `session_full` |
| The person asking is already booked | Nothing is saved | `already_booked` |
| The other person is booked, perhaps elsewhere | Nothing is saved, and the reason is not told | `not_available` |
| One half of a swap no longer fits | Neither half is booked | The reason for that half |
| Someone answers a request that is already closed | Nothing changes | A refusal that names the state |
| Two people edit the same session | The second sees the new state first | `out_of_date` |
| Someone joins while the teacher cancels | One of the two comes first, and nobody is left in a cancelled session | A refusal for the other |
| Someone cancels after the start | Nothing changes | `already_started` |
| Two actions block each other in the database | The request is run again, twice at most | `try_again` if that fails |
| One side says that it happened, and the other that it did not | Both are asked to check. After 14 days it ends as `unconfirmed`. | No error |

All codes are in the [API contract](API_CONTRACT.md#every-refusal).

## The tests

These run against a real PostgreSQL. The [testing strategy](TESTING_STRATEGY.md) explains the method.

| Behaviour | Tests |
| --- | --- |
| Every action in every state | [`test_requests.py`](../backend/tests/test_requests.py): `test_every_action_on_a_request_in_every_state`, `test_every_action_on_a_swap_in_every_state`. [`test_sessions.py`](../backend/tests/test_sessions.py): `test_every_action_on_a_session_in_every_state` |
| Final states stay final | `test_requests.py`: `test_the_database_keeps_a_final_state`. [`test_settling.py`](../backend/tests/test_settling.py): `test_it_is_final_in_the_database_too` |
| Expiry and another time | `test_requests.py`: `test_expiry_is_recorded_once_without_an_actor`, `test_another_time_can_go_back_and_forth` |
| Time zones and clock changes | [`test_time.py`](../backend/tests/test_time.py): `test_free_time_keeps_its_local_hour`, `test_the_repeated_hour_is_two_different_hours`, `test_a_session_over_the_missing_hour_has_its_full_length` |
| Swaps, both or neither | `test_requests.py`: `test_half_a_swap_cannot_be_answered_alone`. [`test_booking_safety.py`](../backend/tests/test_booking_safety.py): `test_a_swap_is_refused_if_only_one_half_fits`, `test_a_failure_at_any_step_of_a_swap_leaves_nothing` |
| The last seat, and double booking | `test_booking_safety.py`: `test_fifty_people_and_one_last_seat`, `test_one_person_is_never_booked_twice` |
| Bookings elsewhere stay private | `test_requests.py`: `test_someone_elsewhere_is_only_unavailable` |
| Repeats are safe | `test_booking_safety.py`: `test_ten_simultaneous_repeats_make_one_session`, `test_a_deadlock_is_retried_twice` |
| Weekly limits | `test_booking_safety.py`: `test_a_weekly_limit_holds_at_the_same_moment`. `test_time.py`: `test_a_weekly_limit_follows_the_spaces_week`. [`test_together.py`](../backend/tests/test_together.py): `test_a_fourth_session_in_seven_days_is_refused`, `test_limits_cover_all_pairs_of_one_person` |
| Cancelling | `test_sessions.py`: `test_the_preview_names_exactly_those_affected`, `test_a_preview_that_is_out_of_date_cannot_be_used`, `test_cancelling_frees_everyones_time`. `test_booking_safety.py`: `test_joining_while_the_teacher_cancels` |
| Replacements | [`test_replacements.py`](../backend/tests/test_replacements.py): `test_every_replacement_can_be_booked_as_shown`, `test_the_order_and_the_reasons` |
| Confirmation and levels | `test_sessions.py`: `test_what_the_answers_decide`, `test_a_completed_session_can_raise_a_level`. `test_settling.py`: `test_a_session_nobody_settles_ends_after_14_days` |
| Organisers see only counts | `test_sessions.py`: `test_organisers_see_counts_and_never_contents` |
| The same journeys in a browser | [`scheduling.spec.ts`](../frontend/tests/scheduling.spec.ts) |
