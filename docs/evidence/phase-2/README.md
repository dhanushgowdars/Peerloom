# Phase 2 evidence

**Code tested:** `bcc3257951fed1687e01b9784b2c1686c9e8f761`, on 28 December 2026.
**CI:** [run 52325040540](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/actions/runs/52325040540). Later commits change documents and move the speed check out of the coverage step.

Every person, space and result here is invented. **Nothing here shows that real people learn more, or that suggestions suit them.**

## Results

| Check | Result |
| --- | --- |
| Tests in CI, PostgreSQL 16, Python 3.12 and 3.13 | 448 passed, none failed or skipped. This includes every Phase 1 test. |
| Generated spaces, checked separately | 1,200 |
| Branch coverage of the backend and engine | 99% |
| Lint, format, types and package audit | Passed |
| Benchmark repeated in CI | Exactly the committed results |
| Docker demo from a fresh clone | Passed, now including suggestions |

## Acceptance criteria

| ID | Result | Evidence |
| --- | --- | --- |
| 2.1 | Passed | `tests/engine/test_generated.py`. 1,200 awkward spaces, with every member asking about their list and about single skills. |
| 2.2 | Passed | The same test. `checker.py` works out every reason and the whole order again, in a different way, without calling the engine. |
| 2.3 | Passed | Every path length and swap agrees with NetworkX, and every step of each path is a real link. |
| 2.4 | Passed | Loading each space in a shuffled order gives the same answer. |
| 2.5 | Passed | `tests/test_discovery.py` checks all three outcomes for a Java learner. In the sample space, Java learners are shown Dina, who teaches Kotlin, labelled as related, and the Java gap is stated. |
| 2.6 | Passed | Each preview equals the difference between two complete calculations. |
| 2.7 | **Passed in the benchmark. Not yet true in the product.** | See below |
| 2.8 | Passed | See "Speed" |
| 2.9 | Passed | [Summary](benchmark-v1/summary.md) and [raw results](benchmark-v1/raw.csv), with less favourable cases below |
| 2.10 | Does not apply | Random-walk ranking was not tried |

Permission rows for skill gaps and shared free time apply from this phase and are tested. The three rows about sessions and requests belong to Phase 3.

## Benchmark

The rules were committed in `e3fcacf`, before the engine existed. The generator and seeds were committed in `e5dce61`, before the first run. Nothing was changed afterwards to improve the result.

### Criterion 2.7

First-place suggestions to the busiest tenth of helpers, against baseline B, in balanced spaces:

| People | Fall in load. Needs 20%. | Change in level fit. May fall 5%. | Spaces where load was lower, the same, higher |
| --- | --- | --- | --- |
| 60 | 27.0% | 1.5% better | 195, 3, 2 |
| 120 | 32.0% | 1.4% better | 200, 0, 0 |

### Where Peerloom is no better

1. **Before sessions are counted, it does not spread load.** In the product today every count is zero. With counts hidden, load falls by only 1.9% with 60 people and *rises* by 0.7% with 120. [These results](sessions-unknown/summary.md) come from an extra run, added after the first. The benefit depends on Phase 3.
2. **A simpler rule spreads load better.** Baseline C picks the least busy person first. In every group of spaces, its busiest helpers had less to do than Peerloom's. With 60 balanced people, Peerloom gave them 12% more.
3. **Small or mismatched spaces gain less.** Load fell by 17.5% in balanced spaces of 30, and by 8% to 12% in mismatched ones. These would not meet the 20% target, which applies only to balanced spaces of 60 and 120.
4. **It rarely helps more people find someone.** The share who found anyone differed by less than 2 percentage points between methods.

### Where it is better

With 60 balanced people, first suggestions had shared time in 69% of cases, against 45% for baselines B and C. A swap was possible in 33%, against 14%. The rules reward exactly these things, so this confirms that they work as written. It is not proof that the rules are the right ones.

## Speed

500 members, 100 different people asking, through the API with PostgreSQL. Times are in milliseconds.

| Question | Half finished within | 95% finished within | Limit |
| --- | --- | --- | --- |
| Suggestions | 41 | 97 | 300 |
| Suggestions, 100 people | 49 | 103 | 300 |
| Graph, who can help me | 29 | 36 | 500 |
| Graph, whom I can help | 29 | 84 | 500 |

**Hardware:** a cloud machine with 4 Intel Xeon processors at 2.30 GHz and 15 GB of memory, with the database on the same machine. One request ran at a time, without network delay.

In the CI run above, measuring coverage slowed this check, and one result was 299 ms. The check now runs without it.

## Do the tests notice mistakes?

Fifteen safeguards were broken on purpose, one at a time, in temporary copies. The tests caught all fifteen:

closed offers, full weeks, level above, direct before related, a changed weight, ties, short windows, ended swaps, one kind of link, former members, stored suggestions after leaving, writing about someone who is leaving, time zones, organiser counts shown to members, and skills from another space.

## Repeat it

Follow the [backend README](../../../backend/README.md), then run these from `backend/`:

```bash
uv run pytest
```

```bash
uv run python -m benchmark.run ../docs/evidence/phase-2/benchmark-v1
```

```bash
uv run python -m benchmark.run ../docs/evidence/phase-2/sessions-unknown --sessions-unknown
```

If the results are the same, `git status` shows no changes.

## Not verified

- Anything about real people, including whether the suggestions are useful
- Many people asking at the same time
- Windows and macOS
- An independent security review
