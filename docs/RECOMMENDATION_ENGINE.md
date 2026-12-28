# Recommendation engine

**Status:** version 1 is built and measured. **Update when:** a rule, weight or benchmark result changes.

The [roadmap](PEERLOOM_ROADMAP.md#6-recommendation-and-graph-methodology) holds the method, graph features, baselines and limits on what may be claimed. This document adds the engine's inputs and outputs, working definitions, and the benchmark procedure.

## Interface

[`engine`](../backend/engine/) is a plain Python library with no database or web code.

- **Input:** a snapshot of one space (members, skills, skill links, free time, remaining weekly capacity, sessions this week), the member asking, and optionally one skill. Without a skill, it covers everything they want.
- **Output:** an ordered list of people, or a stated gap. Each person has reasons, warnings, and whether the match is direct or related. Scores stay inside the server.

The same input and rule version always give the same output.

## Rules, version 1

Written down on 28 December 2026, before the benchmark was first run.

### Terms

- **Level.** The higher of the levels a person gives for a skill, whether teaching or learning. A skill they do not list is level 0.
- **Want.** A skill on the learning list whose target is above the person's level. A target already reached is not a want.
- **Shared time.** Free time that both people have in the current week, in windows of at least 30 minutes. Time zones are converted for that week.

### Who is eligible

Someone in the same space who is open to requests for the skill, is at least one level above the learner in it, and is below their weekly limit.

A related match is used only when a wanted skill has no eligible direct match. It follows one `related` link, and the same rules apply to the related skill. Direct matches always come before related ones.

### Order

| Factor | Weight, out of 100 | Value |
| --- | --- | --- |
| Goal fit | 35 | 1 if the wanted skill serves an active goal, 0.5 if it is only a want, otherwise 0 |
| Level fit | 25 | 1 for one or two levels above, 0.7 for three |
| Time fit | 25 | Shared hours divided by 2, up to 1. If either person has not entered free time, a quarter. |
| Mutual benefit | 15 | 1 if the learner can teach something the helper wants, otherwise 0 |

The final pass subtracts 50 × (sessions this week ÷ weekly limit), so people move down as their week fills. "This week" means sessions they have agreed to teach in the next seven days (D48). Someone at their limit is left out.

Each person appears once, for the wanted skill that scores best. Equal scores are ordered by a hash of the two people. The order is therefore fixed for one learner, but differs between learners, so ties do not send everyone to the same helper.

### Why these weights

They are judgements, not measurements. What the learner is working towards matters most. A suitable level and a time to meet matter equally. Helping in return is a bonus and must stay the smallest, because exchange is optional. The final pass is strong enough that a helper with half a week filled falls behind a similar one who is free.

## Reasons

Each reason is a code with data. The interface turns it into a sentence. A separate checker confirms every one against the snapshot.

| Code | Example |
| --- | --- |
| `teaches_skill` | Teaches Figma |
| `level_above` | Two levels above you |
| `serves_goal` | Helps with "design my portfolio" |
| `shared_time` | You are both free on Tuesday and Thursday evening |
| `can_swap` | Wants SQL, which you teach |
| `related_skill` | Teaches Sketch, related to Figma |
| `no_shared_time` (warning) | No free time in common is listed. Also used when someone has not entered any. |

A reason never reveals private data beyond what the [permission table](PRODUCT_SPECIFICATION.md#permissions) allows.

## Replacements

After a cancellation, a learner sees people and open seats for the same skill. People come from the usual ranking, without related skills and without the teacher who cancelled. Each is shown at the closest time to the original that both have free, when neither is booked in any space and the teacher's week has room. Those that keep the original time come first (D56). The search covers 14 days after the original time.

## Rule versions

Any change to eligibility, factors, weights, tie-breaking or spreading creates a new version. Stored suggestions keep the version that produced them.

| Version | Date | Change | Benchmark evidence |
| --- | --- | --- | --- |
| 1 | 2026-12-28 | First version | [Phase 2 evidence](evidence/phase-2/README.md). Passed criterion 2.7. |

## What the first benchmark showed

- The ranking met its target without any tuning.
- It is **not** the best at spreading load. Simply choosing the least busy person, baseline C, does that better in every case.
- Its advantage is in choosing people with shared time, a possible swap or a link to a goal. Its rules reward exactly those things, so this shows that they work as written. It does not show that people learn more.
- **Spreading works only when sessions are counted.** With counts hidden, the busiest helpers get about as many first places as with baseline B. Since Phase 3 the product counts them, and makes the same choices as the benchmark. See [workload in the product](evidence/phase-3/README.md#workload-in-the-real-application).

The [evidence](evidence/phase-2/README.md) has the figures.

## Benchmark protocol

Fixed together with the rules, before the first run.

**Spaces.** Generated spaces of 30, 60, 120 and 500 people. In balanced spaces, teaching and learning follow the same popularity. In mismatched spaces, the most wanted skills are the least taught.

**What the generator assumes.** 24 skills in three groups by popularity. People teach one to three skills and want one to three others. Levels and weekly limits from 1 to 5 are evenly spread. One offer in ten is closed, 85% of people have entered free time, and 70% have a goal. These are invented proportions, not observations of real groups.

**Seeds.** 200 spaces each of 30, 60 and 120 people, and 20 of 500, for each condition. Seeds are `v1-` followed by the condition, size and number.

**A simulated week.** Everyone starts with no sessions. In random order, each person opens their suggestions once and asks the first person shown. That helper then has one more session. Every method sees the same people in the same order, and uses the same eligibility rules, including the weekly limit. Every method shows direct matches before related ones.

| Method | Order |
| --- | --- |
| Baseline A | Random |
| Baseline B | Most matching skills first |
| Baseline C | Fewest sessions first, then most matching skills. Not required by the roadmap. It tests whether avoiding busy helpers is enough by itself. |
| Peerloom | The rules above |

Ties in B and C use the same hash as Peerloom, which is the fairest version of each.

**Measures**

- **Load on the busiest helpers:** first-place suggestions received by the busiest tenth of helpers, chosen separately for each method, and added up over all spaces. A helper is anyone open to requests for a skill. Used by criterion 2.7.
- **Level fit:** the average level fit of first-place suggestions. Used by criterion 2.7. The baselines do not choose a skill, so they are given the best level fit that the person offers.
- **Also reported:** people who received a suggestion, and first-place suggestions with shared time, with a possible swap, and that serve a goal.

## Benchmark procedure

1. Commit the definitions, weights, generator and seeds.
2. Record that commit in the evidence folder.
3. Run Baseline A, Baseline B and Peerloom on the same generated spaces.
4. Save raw results and a summary, including where Peerloom is no better.
5. Compare with criteria 2.7 and 2.8.
6. If a weight is changed after seeing results, create a new rule version, use new seeds, and keep the earlier results.

Step 6 prevents tuning the ranking until it passes on the same data.
