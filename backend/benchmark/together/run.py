"""Run it with: uv run python -m benchmark.together.run FOLDER

Writes raw.csv, with one row for each space and method, and summary.md. The rules, seeds and
thresholds are in docs/RECOMMENDATION_ENGINE.md, and were fixed before the first official run.
"""

import csv
import random
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from pathlib import Path
from uuid import UUID

from benchmark.together import checker
from benchmark.together.spaces import SEED, Facts, make_awkward_space, make_space
from engine import RULES as HELPER_RULES
from engine.combine import RULES as COMBINE_RULES
from engine.combine import combine
from engine.model import Member, Space
from engine.suggest import suggest, wanted_skills
from engine.together import NOTHING, RULES, are_partners, partners

SPACES = {30: 200, 60: 200, 120: 200}
AWKWARD = 1000
METHODS = ["random", "same level", "proposed"]
NAMES = {"random": "A. Random", "same level": "B. Same level only", "proposed": "Peerloom"}
MEASURES = ["same_level", "time", "no_language", "goal", "target"]
Row = dict[str, str | int]
Pair = tuple[UUID, UUID]  # Person and skill


# --- T1, T2 and T4: rules, in awkward spaces ---------------------------------------------


def check_rules(number: int) -> Counter[str]:
    """Count what was looked at, and every fault found by a checker that has its own rules."""
    space, facts = make_awkward_space(number)
    total = Counter(spaces=1)
    allowed: set[tuple[UUID, UUID, UUID]] = set()
    for me in space.members.values():
        found = partners(space, facts, me)
        expected = checker.expected_order(space, facts, me)
        true = checker.partners(space, facts, me)
        allowed |= {(me.id, *pair) for pair in true}
        total["partners"] += len(found)
        total["not eligible"] += sum((p.member_id, p.wanted) not in true for p in found)
        total["wrong order"] += [(p.member_id, p.wanted) for p in found] != expected
        both = combine(space, facts, me)
        total["shown"] += len(both.items)
        total["exchanges"] += sum(i.exchange for i in both.items)
        total["false statements"] += sum(
            len(checker.false_statements(space, facts, me, i)) for i in both.items
        )
        total["false statements"] += len(checker.false_order(space, facts, me, both.items))
        total["helper order"] += not same_as_version_1(space, facts, me)
        if number % 5 == 0:  # The same rule for both people, asked in each direction
            for other in space.members.values():
                for skill in wanted_skills(me):
                    a, b = facts.get(me.id, NOTHING), facts.get(other.id, NOTHING)
                    total["not symmetric"] += are_partners(me, a, other, b, skill) != are_partners(
                        other, b, me, a, skill
                    )
    # Whoever is shown to one person is allowed to be shown the other way round.
    total["not symmetric"] += sum((b, a, skill) not in allowed for a, b, skill in allowed)
    return total


def same_as_version_1(space: Space, facts: Facts, me: Member) -> bool:
    """T4. Without languages, helpers keep the order of version 1 in every kind of list."""
    silent = {id_: replace(about, languages={}) for id_, about in facts.items()}
    usual = [(s.member_id, s.wanted, s.taught) for s in suggest(space, me).people]
    for known in (silent, {}):
        only = combine(space, known, me, show="mentor").items
        if [(i.person.member_id, i.person.wanted, i.person.taught) for i in only] != usual:
            return False
    mixed = combine(space, silent, me).items
    shown = [i.person.member_id for i in mixed if i.relationship == "mentor"]
    return shown == [person for person, *_ in usual if person in set(shown)]


# --- T5 and T6: who is shown first, in ordinary spaces ------------------------------------


def first_choice(
    method: str, space: Space, facts: Facts, me: Member, rng: random.Random
) -> Pair | None:
    if method == "proposed":
        found = partners(space, facts, me)
        return (found[0].member_id, found[0].wanted) if found else None
    pairs = sorted(checker.partners(space, facts, me))
    if method == "same level":
        level = [(p, s) for p, s in pairs if space.members[p].level(s) == me.level(s)]
        pairs = level or pairs
    if not pairs:
        return None
    person = rng.choice(sorted({p for p, _ in pairs}))  # Not favoured for sharing two skills
    return person, rng.choice([s for p, s in pairs if p == person])


def judge(space: Space, facts: Facts, me: Member, pair: Pair) -> Counter[str]:
    other, skill = space.members[pair[0]], pair[1]
    code, _ = checker.language(facts[me.id], facts[other.id])
    return Counter(
        same_level=int(checker.level(me, skill) == checker.level(other, skill)),
        time=int(bool(checker.shared(me.week, other.week))),
        no_language=int(code == "no_shared_language"),
        goal=int(skill in me.goals),
        target=int(me.learns[skill][1] == other.learns[skill][1]),
    )


def simulate(task: tuple[int, int]) -> list[Row]:
    """Everyone looks once, in random order, and agrees a session with the first person shown."""
    size, number = task
    rows: list[Row] = []
    for method in METHODS:
        space, facts = make_space(size, number)
        rng = random.Random(f"{SEED}-{size}-{number}-turns")
        turns = sorted(space.members)
        rng.shuffle(turns)
        chosen: Counter[UUID] = Counter()
        total = Counter[str]()
        for me in space.members.values():
            helped = {s.wanted for s in suggest(space, me).people if s.direct}
            unmet = {g.skill for g in suggest(space, me).gaps} - helped
            total["without_helper"] += len(unmet)
            total["with_partner"] += len({s for _, s in checker.partners(space, facts, me)} & unmet)
        for turn in turns:
            me = space.members[turn]
            pair = first_choice(method, space, facts, me, rng)
            if pair is None:
                continue
            total["found"] += 1
            total += judge(space, facts, me, pair)
            chosen[pair[0]] += 1
            for id_ in (turn, pair[0]):
                about = facts[id_]
                facts[id_] = replace(about, study_sessions=about.study_sessions + 1)
        willing = [m for m in space.members.values() if facts[m.id].together & {*wanted_skills(m)}]
        busiest = max(1, round(len(willing) / 10))
        rows.append(
            {
                "size": size,
                "number": number,
                "method": method,
                "willing": len(willing),
                "found": total["found"],
                "busiest": sum(n for _, n in chosen.most_common(busiest)),
                **{name: total[name] for name in MEASURES},
                "without_helper": total["without_helper"],
                "with_partner": total["with_partner"],
            }
        )
    return rows


# --- Results ------------------------------------------------------------------------------


def pooled(rows: list[Row], size: int, method: str) -> dict[str, float]:
    chosen = [r for r in rows if (r["size"], r["method"]) == (size, method)]
    total = {k: sum(int(r[k]) for r in chosen) for k in chosen[0] if k != "method"}
    shares = {k: total[k] / total["found"] for k in [*MEASURES, "busiest"]}
    return {
        **shares,
        "found": total["found"] / total["willing"],
        "helped": total["with_partner"] / total["without_helper"],
    }


def verdict(passed: bool) -> str:
    return "Passed" if passed else "**Failed**"


def summarise(rules: Counter[str], rows: list[Row]) -> str:
    lines = [
        f"Rules {RULES} for partners and {COMBINE_RULES} for combined lists, with version "
        f"{HELPER_RULES} for helpers. Every person is invented.",
        "This shows that the rules do what they say. It says nothing about real people.",
        "",
        f"### Rules, in {rules['spaces']:,} awkward spaces",
        "",
        "| Threshold | Looked at | Faults | Result |",
        "| --- | --- | --- | --- |",
    ]
    for name, looked, faults in (
        ("T1. No partner who is not eligible", "partners", ["not eligible"]),
        ("T1. The same answer for both people", "partners", ["not symmetric"]),
        ("T2. Every reason and limit confirmed", "shown", ["false statements"]),
        ("The written order of partners", "partners", ["wrong order"]),
        ("T4. Helpers as in version 1 without languages", "shown", ["helper order"]),
    ):
        wrong = sum(rules[f] for f in faults)
        lines.append(f"| {name} | {rules[looked]:,} | {wrong} | {verdict(not wrong)} |")
    lines += ["", f"True exchanges among those shown: {rules['exchanges']:,}.", ""]
    for size, count in SPACES.items():
        lines += [
            f"### First partner shown, {size} people, {count} spaces",
            "",
            "| Method | Same level | Shared time | No common language | Serves a goal "
            "| Same target | Found someone, of those willing | Share for the busiest tenth |",
            "| --- " * 8 + "|",
        ]
        for method in METHODS:
            p = pooled(rows, size, method)
            shown = [p[k] for k in (*MEASURES, "found", "busiest")]
            lines.append(f"| {NAMES[method]} | " + " | ".join(f"{v:.1%}" for v in shown) + " |")
        helped = pooled(rows, size, "proposed")["helped"]
        lines += [
            "",
            f"Version 1 alone offers nobody for the exact skill in some cases. {helped:.1%} of "
            "those wanted skills had an allowed partner.",
            "",
        ]
    lines += [
        "### T5 and T6: Peerloom against a random allowed partner",
        "",
        "| Size | Measure | Random | Peerloom | Needs | Result |",
        "| --- " * 6 + "|",
    ]
    for size in (60, 120):
        a, ours = (pooled(rows, size, m) for m in ("random", "proposed"))
        for name, key, needs, passed in (
            (
                "No common language",
                "no_language",
                "at most half",
                2 * ours["no_language"] <= a["no_language"],
            ),
            ("Shared time", "time", "5 points more", ours["time"] - a["time"] >= 0.05),
            (
                "Same level",
                "same_level",
                "10 points more",
                ours["same_level"] - a["same_level"] >= 0.1,
            ),
            (
                "Busiest tenth",
                "busiest",
                "at most 2 points more",
                ours["busiest"] - a["busiest"] <= 0.02,
            ),
        ):
            lines.append(
                f"| {size} | {name} | {a[key]:.1%} | {ours[key]:.1%} | {needs} "
                f"| {verdict(passed)} |"
            )
    return "\n".join(lines) + "\n"


def main(folder: Path) -> None:
    tasks = [(size, n) for size, count in SPACES.items() for n in range(count)]
    with ProcessPoolExecutor() as pool:
        rules = sum(pool.map(check_rules, range(AWKWARD), chunksize=20), Counter[str]())
        parts = pool.map(simulate, tasks[::-1], chunksize=4)
        rows = [row for part in parts for row in part]
    rows.sort(key=lambda r: (r["size"], r["number"], METHODS.index(str(r["method"]))))
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "raw.csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    text = summarise(rules, rows)
    (folder / "summary.md").write_text(text, "utf-8")
    print(text)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
