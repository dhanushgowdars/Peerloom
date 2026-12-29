# Recommendation engine

**Status:** version 1 for helpers is built and measured. Learning together (`t1`) and the combined list (`c1`) are built beside it. **Update when:** a rule, weight or benchmark result changes.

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

## Learning together, version t1

Written down on 29 December 2026, before its benchmark was first run. It is a separate kind of partner (D79). Nothing in version 1 changes.

### Who is a partner

Two people are partners for a skill when all of this is true. The answer is the same for both.

- Both want the skill.
- **Both** switched on "learn together" for it. It is off by default.
- Their levels are at most one apart.
- Neither has three study sessions in the next seven days.

There is no step through related skills. In a private pair both people have already agreed to connect, so the switch is not needed.

### Order of partners

Compared one after another. There are no weights and no score.

1. Language: one in common, then unknown, then none in common
2. The same level, then one apart
3. The skill serves an active goal of the person asking
4. Shared time: two hours or more, then some, then none. Not entered counts as none.
5. The same target
6. Fewer study sessions in the next seven days
7. Shared interests, counted up to three
8. The same neutral hash as in version 1

Each person appears once, for the skill that fits best.

### Languages

Only what someone entered as a spoken language counts. A name, country, browser or language **skill** never does.

| Case | Shown | Order |
| --- | --- | --- |
| At least one language in which both are comfortable or fluent | `shared_language`, a reason | Counts as in common |
| A language in common, but one of them only converses in it | `partly_shared_language`, a limit | Counts as in common |
| Exactly one of them entered no language | `language_not_listed`, a limit | Helpers are not lowered |
| Neither entered any | Nothing | Unchanged |
| Both entered, none in common | `no_shared_language`, a limit | After everyone else |

Someone who switches on "only people who share a language with me" sees only people with a language in common. The answer says how many others it left out. The switch does nothing until they enter a language of their own.

## One list for both kinds, version c1

Scores of different kinds are never compared. Helpers keep the order of version 1, and partners the order above. People with no language in common come after everyone else, and the same pattern is repeated among them.

| Preferred kind | Pattern |
| --- | --- |
| None | Two helpers, then one partner, repeated |
| Mentor | Helpers, then partners |
| Together | Two partners, then one helper, repeated |
| Exchange | True exchanges first, then as with no preference |

- When nobody teaches a wanted skill, partners for it come before helpers for a related skill.
- Someone who could be both appears once: as a helper if they teach the wanted skill itself, and otherwise as a partner.
- A chosen kind shows only that kind.
- **A true exchange** goes both ways on wanted skills themselves, and both people have room in their week. The reason `can_swap` alone promises less, because it also appears for related skills and when the person asking has a full week.

`GET …/suggestions` without `relationship` uses version 1 alone.

## Evaluation of t1 and c1

Committed together with the rules, before the first official run.

- **Spaces.** 1,000 small awkward spaces for the rules, and 200 each of 30, 60 and 120 people for who is shown first. Three in ten people are complete beginners, 70% switched on learning together, and 85% entered languages. These are invented proportions.
- **Seeds.** `t1-official-` with the size and number. A small trial by a reviewer had been seen before the thresholds were chosen, and another trial with the seeds `t1-trial-` checked that the program runs. Neither uses the official seeds.
- **A simulated week.** In random order, each person agrees one session with the first partner shown. Both then have one more study session.
- **Baselines.** A random allowed partner, and a random one at the same level when there is one.
- **The checker** in `benchmark/together/checker.py` works out the rules again and does not import the engine.

| ID | Threshold |
| --- | --- |
| T1 | No partner who is not allowed, and the same answer for both people, in 1,000 spaces |
| T2 | Every reason and limit confirmed by the checker |
| T3 | Both results of version 1 reproduce byte for byte, and `test_workload.py` passes unchanged |
| T4 | With no language entered, helpers keep the order of version 1 in every space |
| T5 | Against random, with 60 and 120 people: "no common language" at most half as often, shared time at least 5 points more often, the same level at least 10 points more often |
| T6 | The busiest tenth receives at most 2 points more of the first places than with random |
| T7 | The 20 cases in `benchmark/together/cases.py` pass in the engine and through the API |
| T8 | With 500 members, 95 of 100 suggestions take under 300 ms |

The results are in [Learning together](evidence/together/README.md).

Discovery between communities uses the same rule and order for partners. It gives the engine only what a person shows there, so goals, interests and study sessions are not used.

It is never called accuracy. It cannot show that people get on, turn up or learn.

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

With a `relationship`, these can appear as well:

| Code | Example |
| --- | --- |
| `both_learning` | You are both learning Python |
| `same_level`, `near_level` | You are both new to it. They are one level apart from you. |
| `same_target` | You want to reach the same level |
| `shared_language` | You both speak Kannada |
| `partly_shared_language` (limit) | You could both manage in Hindi. For one of you it is conversational. |
| `language_not_listed`, `no_shared_language` (limits) | Language not listed. No language in common. |
| `shared_interest`, `same_department`, `same_institution` | Things in common. Only interests can change an order, and only between partners. |

A reason never reveals private data beyond what the [permission table](PRODUCT_SPECIFICATION.md#permissions) allows.

## Replacements

After a cancellation, a learner sees people and open seats for the same skill. People come from the usual ranking, without related skills and without the teacher who cancelled. Each is shown at the closest time to the original that both have free, when neither is booked in any space and the teacher's week has room. Those that keep the original time come first (D56). The search covers 14 days after the original time.

## Rule versions

Any change to eligibility, factors, weights, tie-breaking or spreading creates a new version. Stored suggestions keep the version that produced them.

| Version | Date | Change | Benchmark evidence |
| --- | --- | --- | --- |
| 1 | 2026-12-28 | First version | [Phase 2 evidence](evidence/phase-2/README.md). Passed criterion 2.7. |
| t1 and c1 | 2026-12-29 | Learning together, and one list for both kinds. Version 1 is unchanged. | [Learning together](evidence/together/README.md) |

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
