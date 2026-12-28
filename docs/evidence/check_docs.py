"""Check the project's Markdown: links, headings, tables, criteria and decisions."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILES = [ROOT / "README.md", *sorted((ROOT / "docs").rglob("*.md"))]
ROADMAP = ROOT / "docs" / "PEERLOOM_ROADMAP.md"
DECISIONS = ROOT / "docs" / "DECISION_LOG.md"


def without_code(text):
    return re.sub(r"^```.*?^```", "", text, flags=re.S | re.M)


def anchors(path):
    found = set()
    for title in re.findall(r"^#+ (.+)$", without_code(path.read_text("utf-8")), re.M):
        slug = re.sub(r"[^\w\- ]", "", title.lower()).strip().replace(" ", "-")
        found.add(slug)
    return found


def main():
    problems = []
    links = 0
    criteria = set(re.findall(r"^\| (\d\.\d+) \|", ROADMAP.read_text("utf-8"), re.M))
    decisions = set()
    for path in (ROADMAP, DECISIONS):
        decisions |= set(re.findall(r"^\| (D\d+) \|", path.read_text("utf-8"), re.M))

    for path in FILES:
        name = path.relative_to(ROOT)
        text = without_code(path.read_text("utf-8"))

        for target in re.findall(r"\]\(([^)\s]+)\)", text):
            if re.match(r"https?:", target):
                continue
            links += 1
            file_part, _, anchor = target.partition("#")
            linked = (path.parent / file_part).resolve() if file_part else path
            if not linked.exists():
                problems.append(f"{name}: missing file {target}")
            elif anchor and anchor not in anchors(linked):
                problems.append(f"{name}: missing heading {target}")

        width = 0
        for line in text.splitlines():
            if line.lstrip().startswith("|"):
                cells = line.replace("\\|", "").count("|")
                if width and cells != width:
                    problems.append(f"{name}: uneven table row: {line[:60]}")
                width = cells
            else:
                width = 0

        prose = re.sub(r"\]\([^)]*\)", "", text)
        # Criteria appear as whole table cells, or after the word "criterion" or "criteria".
        number = r"[0-7]\.\d+"
        group = rf"{number}(?:(?:, | to | and |, and ){number})*"
        cited = re.findall(rf"criteri(?:on|a) ({group})", prose)
        cited += re.findall(rf"(?<=\|) (?:[^|\n]*, )?({group}) (?=\|)", prose)
        for item in re.findall(number, " ".join(cited)):
            if item not in criteria:
                problems.append(f"{name}: unknown criterion {item}")
        for item in re.findall(r"\bD\d+\b", prose):
            if item not in decisions:
                problems.append(f"{name}: unknown decision {item}")

    print(f"{len(FILES)} files, {links} internal links, {len(criteria)} criteria, {len(decisions)} decisions")
    print("\n".join(problems) if problems else "No problems found")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
