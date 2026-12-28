"""Run it with: uv run python -m benchmark.run FOLDER [--sessions-unknown]

Writes raw.csv, with one row for each space and method, and summary.md.

--sessions-unknown keeps every session count at zero, as in the product before Phase 3. It was
added after the first run, and is not part of the fixed method.
"""

import csv
import random
import sys
from collections import Counter, defaultdict
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from functools import partial
from pathlib import Path
from uuid import UUID

from benchmark.spaces import make_space
from engine import RULES
from engine.model import Member, Space, tie_break
from engine.suggest import Match, find, suggest, wanted_skills

CONDITIONS = ["balanced", "mismatched"]
SPACES = {30: 200, 60: 200, 120: 200, 500: 20}
METHODS = ["random", "most skills", "least busy", "peerloom"]
NAMES = {
    "random": "A. Random",
    "most skills": "B. Most skills",
    "least busy": "C. Least busy",
    "peerloom": "Peerloom",
}
Row = dict[str, str | int | float]


def fit(match: Match) -> float:
    return 1.0 if match.levels <= 2 else 0.7


def first_choice(
    method: str, space: Space, me: Member, matches: list[Match], rng: random.Random
) -> list[Match]:
    """The matches of the person shown first."""
    if not matches:
        return []
    if method == "peerloom":
        top = suggest(space, me).people[0]
        return [
            m
            for m in matches
            if m.member.id == top.member_id and m.wanted == top.wanted and m.taught == top.taught
        ]
    people: dict[UUID, list[Match]] = defaultdict(list)
    for match in matches:
        people[match.member.id].append(match)
    skills = {p: len({m.wanted for m in ms if m.direct}) for p, ms in people.items()}
    order: dict[str, Callable[[UUID], object]] = {
        "random": lambda p: (skills[p] == 0, shuffled[p]),
        "most skills": lambda p: (skills[p] == 0, -skills[p], tie_break(me.id, p)),
        "least busy": lambda p: (
            skills[p] == 0,
            space.members[p].sessions,
            -skills[p],
            tie_break(me.id, p),
        ),
    }
    shuffled = {p: rng.random() for p in sorted(people)}
    return people[min(people, key=order[method])]  # type: ignore[arg-type]


def with_session(space: Space, helper: Member) -> None:
    """Add one session to a helper, everywhere that the space refers to them."""
    busier = replace(helper, sessions=helper.sessions + 1)
    space.members[helper.id] = busier
    for index in (space.teachers, space.learners):
        for people in index.values():
            people[:] = [busier if m.id == helper.id else m for m in people]


def simulate(task: tuple[str, int, int], counted: bool = True) -> list[Row]:
    condition, size, number = task
    rows: list[Row] = []
    for method in METHODS:
        space = make_space(condition, size, number)
        rng = random.Random(f"{condition}-{size}-{number}")
        turns = sorted(space.members)
        rng.shuffle(turns)
        chosen: Counter[UUID] = Counter()
        found = asked = 0
        total = Counter[str]()
        for turn in turns:
            me = space.members[turn]
            matches, _ = find(space, me, wanted_skills(me))
            asked += 1
            top = first_choice(method, space, me, matches, rng)
            if not top:
                continue
            helper = top[0].member
            found += 1
            said = {
                r.code
                for s in suggest(space, me).people
                if s.member_id == helper.id
                for r in s.reasons
            }
            total["fit"] += max(fit(m) for m in top)  # type: ignore[assignment]
            total["direct"] += any(m.direct for m in top)
            total["time"] += "shared_time" in said
            total["swap"] += "can_swap" in said
            total["goal"] += any(m.wanted in me.goals for m in top)
            chosen[helper.id] += 1
            if counted:
                with_session(space, helper)
        helpers = [m for m in space.members.values() if set(m.teaches) - m.closed]
        busiest = max(1, round(len(helpers) / 10))
        rows.append(
            {
                "condition": condition,
                "size": size,
                "number": number,
                "method": method,
                "people": asked,
                "found": found,
                "busiest": sum(n for _, n in chosen.most_common(busiest)),
                "used": len(chosen),
                "helpers": len(helpers),
                **{k: round(total[k], 1) for k in ("fit", "direct", "time", "swap", "goal")},
            }
        )
    return rows


def pooled(rows: list[Row], condition: str, size: int, method: str) -> dict[str, float]:
    chosen = [
        r for r in rows if (r["condition"], r["size"], r["method"]) == (condition, size, method)
    ]
    total = {
        k: sum(float(r[k]) for r in chosen) for k in chosen[0] if k not in {"condition", "method"}
    }
    found = total["found"]
    return {
        "busiest": total["busiest"],
        "busiest share": total["busiest"] / found,
        "found": found / total["people"],
        "used": total["used"] / total["helpers"],
        **{k: total[k] / found for k in ("fit", "direct", "time", "swap", "goal")},
    }


def summarise(rows: list[Row]) -> str:
    lines = [f"Rule version {RULES}. All spaces are invented.", ""]
    for condition in CONDITIONS:
        for size, count in SPACES.items():
            lines += [
                f"### {condition.capitalize()}, {size} people, {count} spaces",
                "",
                "| Method | Load on busiest tenth | Share of all first places | Level fit, of 100 "
                "| Found someone | Shared time | Possible swap | Serves a goal | Helpers used |",
                "| --- " * 9 + "|",
            ]
            for method in METHODS:
                p = pooled(rows, condition, size, method)
                shares = [f"{p[k]:.1%}" for k in ("found", "time", "swap", "goal", "used")]
                lines.append(
                    f"| {NAMES[method]} | {p['busiest']:.0f} | {p['busiest share']:.1%} "
                    f"| {100 * p['fit']:.1f} | " + " | ".join(shares) + " |"
                )
            lines.append("")
    lines += [
        "### Criterion 2.7: Peerloom against baseline B in balanced spaces",
        "",
        "| Size | Fall in load on the busiest tenth (needs 20%) "
        "| Fall in level fit (at most 5%) | Result |",
        "| --- | --- | --- | --- |",
    ]
    for size in (60, 120):
        b, ours = (pooled(rows, "balanced", size, m) for m in ("most skills", "peerloom"))
        load, level = 1 - ours["busiest"] / b["busiest"], 1 - ours["fit"] / b["fit"]
        passed = load >= 0.2 and level <= 0.05
        lines.append(f"| {size} | {load:.1%} | {level:.1%} | {'Passed' if passed else 'Failed'} |")
    return "\n".join(lines) + "\n"


def main(folder: Path, counted: bool) -> None:
    tasks = [
        (c, size, n) for c in CONDITIONS for size, count in SPACES.items() for n in range(count)
    ]
    with ProcessPoolExecutor() as pool:
        rows = [
            row
            for part in pool.map(partial(simulate, counted=counted), tasks[::-1], chunksize=4)
            for row in part
        ]
    rows.sort(
        key=lambda r: (r["condition"], r["size"], r["number"], METHODS.index(str(r["method"])))
    )
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "raw.csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    text = summarise(rows)
    if not counted:
        note = "Session counts stay at zero, as in the product before Phase 3.\n\n"
        text = note + text.replace("### Criterion 2.7", "### The test in criterion 2.7, repeated")
    (folder / "summary.md").write_text(text, "utf-8")
    print(text)


if __name__ == "__main__":
    main(Path(sys.argv[1]), "--sessions-unknown" not in sys.argv)
