# Phase 3 evidence

**Code tested:** `e4b5ff2bb4cb1e54562415682a377a517f2914c0`, on 28 December 2026.
**CI:** [run 52334822101](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/runs/52334822101). Later commits change documents only.

Every person, space and result here is invented. **Nothing here shows that real people learn more, or that spreading requests helps them.**

## Results

| Check | Result |
| --- | --- |
| Tests in CI, PostgreSQL 16, Python 3.12 and 3.13 | 1,009 passed, none failed or skipped |
| Tests from Phases 1 and 2 | All 508 still present and passing. A few were extended for the new tables, module and permissions, and none was weakened. |
| Generated spaces, part of the above | 1,200 |
| Branch coverage of the backend and engine | 98% |
| Lint, format, types and package audit | Passed |
| Benchmark repeated in CI | Exactly the committed results |
| Docker demo from a fresh clone | Passed, now including a session booked and cancelled |
| Deliberate faults added to the code | 29 of 31 were caught by the tests. The other two each remove one of two protections, and the second still held. |

## Acceptance criteria

Files are in `backend/tests/`.

| ID | Result | Evidence |
| --- | --- | --- |
| 3.1 | Passed | `test_requests.py` and `test_sessions.py` try every action, by every kind of person, in every state: 40 cases for requests, 30 for swaps and 105 for sessions. Refused actions leave every stored row unchanged. A further test shows that the database itself refuses to reopen anything finished. |
| 3.2 | Passed | `test_booking_safety.py`. 100 runs of 50 simultaneous transactions, each with its own connection: always 1 success and 49 clear refusals. |
| 3.3 | Passed | 100 runs of six simultaneous attempts for one person in two spaces, joining and accepting: always one booking. Another 100 runs remove the application's own checks, and the database constraint alone gives the same result. |
| 3.4 | Passed | A failure is forced after each of the writes in turn, and at the commit, first as an error and then as a lost connection. Nothing remained each time. The next attempt made two sessions. |
| 3.5 | Passed | Ten repeats in a row, and ten at the same moment, for accepting. Every other step was repeated ten times in a row. One result, and ten identical answers. |
| 3.6 | Passed | Every cancellation in the session tests, including 20 random groups, compares the preview with the stored bookings before and after. A preview that is out of date is refused. |
| 3.7 | Passed | `test_replacements.py`. In 12 random groups, every replacement was then really booked at the time shown. |
| 3.8 | Passed | Whoever cancels, not one stored value of the other half changes until its teacher decides. |
| 3.9 | Passed | `test_time.py`. Both clock changes in New York and London, and the same weeks in Kolkata, including the hour that comes twice and the one that is skipped. |
| 3.10 | Passed | The tests for 3.1 compare the exact events added by each action. |
| 3.11 | Passed | Hidden text is placed in a request, agenda, notes and reflections. An organiser then reads every address in the space and never receives it. The two summaries have no field that could hold it. |

The permission table is unchanged. Its last three rows now have endpoints and are tested.

## Workload in the real application

Criterion 2.7 passed in Phase 2 only in the benchmark, because the product had no sessions to count. Two different questions are kept apart here.

### Is the product connected? Yes.

`test_workload.py` plays the benchmark's invented week through the API. Each person signs in, reads their suggestions and asks the first person, who accepts. Every session is really booked in PostgreSQL.

In **40 spaces, with 1,800 people**, every list was in the order that the engine gives with sessions counted. The number of people suggested and the load on the busiest tenth were the same as those [published in Phase 2](../phase-2/benchmark-v1/raw.csv) for each space. The [results by space](workload.csv) are kept here.

| Spaces | People in each | First places to the busiest tenth, product | Baseline B, same spaces | Fall in load |
| --- | --- | --- | --- | --- |
| Balanced, 10 | 30 | 26.3% | 33.1% | 20.5% |
| Balanced, 10 | 60 | 24.4% | 33.6% | 27.3% |
| Mismatched, 10 | 30 | 33.3% | 34.3% | 3.0% |
| Mismatched, 10 | 60 | 34.2% | 38.5% | 11.1% |

This is a small part of the full benchmark, chosen because it can be played in about a minute. Use the full benchmark for conclusions about size. CI plays 8 of these spaces each time.

Other tests show single effects: one booking moves a helper down, cancelling moves them back up, and a full helper disappears with the reason stated.

### How well does the ranking do? The same as before.

The full benchmark was run again. No weight, rule, seed or criterion changed, and the output is **identical** to Phase 2:

| Balanced spaces | Peerloom against baseline B | Change in level fit | With session counts hidden, as before Phase 3 |
| --- | --- | --- | --- |
| 60 people | 27.0% less load | 1.5% better | 1.9% less load |
| 120 people | 32.0% less load | 1.4% better | 0.7% more load |

The earlier limits still apply. Baseline C, which simply picks the least busy person, still spreads load better in every case. Small and mismatched spaces gain less. The benchmark assumes that everyone asks the first person shown and that they accept, which real people will not always do.

## Speed

500 members, 1,000 coming sessions, 100 different people asking. Times are in milliseconds, on the development machine.

| Question | Half finished within | 95% finished within | Limit |
| --- | --- | --- | --- |
| Suggestions | 47 | 128 | 300 |
| Graph | 40 | 57 | 500 |
| Replacements | 74 | 162 | 500 |

CI was within the limits too. Its slowest 95% figure for replacements was 198 ms.

Replacements have no limit in the roadmap. The one used for the graph was applied.

## Problems found and fixed

- **A clash caught only by the database gave a general error.** It now gives the same clear refusal. Found by removing the application's own checks.
- **Replacements left out people whose next seven days were full**, even for a later week with room. Found by the clock tests.
- **Finding replacements took 342 ms** because PostgreSQL chose a slow plan for a new table. Two simpler queries took 74 ms.
- **Reading a session could unload the reader's own space**, which stopped replacements from loading. Found by the permission tests.

## Limits

- Nobody is told about a request or cancellation until they look. There is no email or interface.
- Someone who sees replacement times may infer when a helper is busy. This is recorded for the approved [Phase 6 security review](../../SECURITY.md), with the related limit from Phase 2.
- If a teacher leaves before saying that a session happened, it stays confirmed.
- Not tested: Windows, macOS, real people, and an independent security review.

## Repeat it

From `backend/`, after its [set-up](../../../backend/README.md):

```bash
uv run pytest
```

To play all 40 spaces through the API:

```bash
PEERLOOM_WORKLOAD_SPACES=10 uv run pytest tests/test_workload.py
```

To repeat the full benchmark in a new folder:

```bash
uv run python -m benchmark.run results
```
