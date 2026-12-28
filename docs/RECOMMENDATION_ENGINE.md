# Recommendation engine

**Status:** design only, nothing built yet. **Update when:** a rule, weight or benchmark result changes.

The [roadmap](PEERLOOM_ROADMAP.md#6-recommendation-and-graph-methodology) holds the method, graph features, baselines and limits on what may be claimed. This document adds the engine's inputs and outputs, working definitions, and the benchmark procedure.

## Interface

`engine` is a plain Python library with no database or web code.

- **Input:** a snapshot of one space (members, skills, skill links, free time, remaining weekly capacity, completed sessions), the member asking, the skill wanted, and the rule version.
- **Output:** an ordered list of people, or a stated gap. Each person has reasons, warnings, the value of each ranking factor, and whether the match is direct or related.

The same input and rule version always give the same output. Remaining ties are broken by member identifier.

## Working definitions

These are starting proposals. Phase 2 fixes them in this document **before** the benchmark is run.

| Factor | Proposed value |
| --- | --- |
| Goal fit | 1 if the skill serves an active goal, 0.5 if it is only on the learning list |
| Level fit | 1 for one or two levels above, 0.7 for three |
| Time fit | Shared weekly hours divided by 2, up to 1 |
| Mutual benefit | 1 if the member can teach something the other wants at a high enough level, otherwise 0 |

- Direct matches always come before related ones.
- Weights are not chosen yet.
- When everyone teaching a skill is ineligible, the response says why. "Two people teach this, and both have a full week" is different from a gap.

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
| `no_shared_time` (warning) | You have no free hours in common |

A reason never reveals private data beyond what the [permission table](PRODUCT_SPECIFICATION.md#permissions) allows.

## Rule versions

Any change to eligibility, factors, weights, tie-breaking or spreading creates a new version. Stored suggestions keep the version that produced them.

| Version | Date | Change | Benchmark evidence |
| --- | --- | --- | --- |
| None yet | | | |

## Benchmark procedure

1. Commit the definitions, weights, generator and seeds.
2. Record that commit in the evidence folder.
3. Run Baseline A, Baseline B and Peerloom on the same generated spaces.
4. Save raw results and a summary, including where Peerloom is no better.
5. Compare with criteria 2.7 and 2.8.
6. If a weight is changed after seeing results, create a new rule version, use new seeds, and keep the earlier results.

Step 6 prevents tuning the ranking until it passes on the same data.
