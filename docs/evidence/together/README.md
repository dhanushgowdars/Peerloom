# Learning together: evidence

**Rules, cases, seeds and thresholds:** committed in `57a0255`, before the first official run.
**First official run:** 29 December 2026, once, on exactly that code. The results are in `e7a9e54`.

Every person, space and result here is **synthetic**. The proportions of beginners, languages and free time are invented. **Nothing here shows that real people get on, turn up or learn more.** It shows only that the rules do what they say.

## Repeat it

```bash
cd backend
uv run python -m benchmark.together.run ../docs/evidence/together
git diff --exit-code -- ../docs/evidence/together/raw.csv ../docs/evidence/together/summary.md
```

It took 38 seconds, on four cores that other work was also using. The same seeds give the same bytes.

## Results

| ID | Result | Evidence |
| --- | --- | --- |
| T1 | Passed | 19,390 partners in 1,000 awkward spaces. None was not allowed, and each was allowed for both people. |
| T2 | Passed | Every reason and limit of 45,065 people shown, confirmed by a checker that does not import the engine |
| T3 | Passed | `benchmark-v1` and `sessions-unknown` were run again and `git diff` found no change. `tests/test_workload.py` passes unchanged. |
| T4 | Passed | With languages removed, helpers had the order of version 1 in all 1,000 spaces |
| T5 | Passed | [Summary](summary.md), and below |
| T6 | Passed | With 60 people, the busiest tenth had 24.2% of first places, against 23.9% at random. With 120, 24.1% for both. |
| T7 | Passed | `tests/engine/test_together.py` and `tests/test_together.py` run the 20 cases in the engine and through the API |
| T8 | Passed on a quieter machine, failed on a busy one | See "Speed" |

First partner shown, against a random allowed partner:

| People | No common language | Shared time | Same level |
| --- | --- | --- | --- |
| 60 | 5.6%, against 30.7% | 57.4%, against 44.8% | 80.7%, against 55.2% |
| 120 | 2.1%, against 31.0% | 62.1%, against 44.6% | 88.2%, against 53.9% |

The rules put exactly these things first, so this confirms that they work as written. It does not show that they are the right rules.

## Speed

`tests/test_speed.py`, 500 members who all have a profile, 100 requests for 100 people, PostgreSQL 16, four cores shared with other work. The threshold is 95 of 100 under 300 ms.

| Run | Load of the machine | `relationship=any` | `relationship=together` |
| --- | --- | --- | --- |
| 1 | not recorded | 376 ms. Failed. | 322 ms. Failed. |
| 2, fewer objects built | about 10 | 315 ms. Failed. | 394 ms. Failed. |
| 3, one short statement to store suggestions | about 4 | 265 ms. Passed. | 248 ms. Passed. |
| 4, the same code again | about 3 | 213 ms. Passed. | 250 ms. Passed. |

The code and the load both changed between runs, so this does not say how much each helped. In the last run, half of the requests took under 88 ms. The margin is small. The run in CI should decide.

## Where it is no better

1. **A simpler rule matches levels better.** Choosing anyone at the same level gave 91.1% with 60 people and 96.5% with 120. Peerloom gives some of that up for language, goals and time.
2. **It does not help more people find a partner.** With 60 people, 93.1% of those willing found someone, against 93.3% at random.
3. **Small spaces gain less.** With 30 people, shared time rose only from 45.0% to 50.8%, and 12.3% still had no language in common. The thresholds do not apply to that size.
4. **It does not spread the load.** The busiest tenth receives as much as at random, or slightly more. The limit of three study sessions in seven days is what protects them.

## What the cases do not cover

Case 19 is about two people from different departments or institutions. It checks the facts that are shown. Which people can be found across communities belongs to discovery, and is tested there.

Before the official run, a trial with other seeds (`t1-trial-`) checked that the program runs. It had passed too, so the official result was not a surprise.
