// The picture on the first page. It is also a true table: every fact is in the sample space.
import { useState } from "react";

type Teacher = { name: string; teaches: string };
type Learner = { name: string; wants: string[] };
const TEACHERS: Teacher[] = [
  { name: "Asha", teaches: "SQL" },
  { name: "Ben", teaches: "Figma" },
  { name: "Chen", teaches: "Python" },
  { name: "Dina", teaches: "Kotlin" },
  { name: "Olu", teaches: "Presenting" },
  { name: "Sara", teaches: "Data visualisation" },
];
const LEARNERS: Learner[] = [
  { name: "Asha", wants: ["Figma", "Python"] },
  { name: "Ben", wants: ["SQL"] },
  { name: "Anders", wants: ["Presenting", "Python"] },
  { name: "Amara", wants: ["Java"] },
  { name: "Daniel", wants: ["Data visualisation", "Python"] },
];
const RELATED: Record<string, string> = { Java: "Kotlin" };

function crossing(learner: Learner, teacher: Teacher): "meets" | "related" | undefined {
  if (learner.wants.includes(teacher.teaches)) return "meets";
  if (learner.wants.some((skill) => RELATED[skill] === teacher.teaches)) return "related";
}

/** The same rules as the product, in words: a direct match, a swap, or an honest gap. */
function explain(learner: Learner): string {
  return learner.wants
    .map((skill) => {
      const teacher = TEACHERS.find((one) => one.teaches === skill);
      if (teacher) {
        const back = TEACHERS.find((one) => one.name === learner.name)?.teaches;
        const swap =
          back && LEARNERS.find((one) => one.name === teacher.name)?.wants.includes(back);
        return swap
          ? `${teacher.name} teaches ${skill}, and wants the ${back} that ${learner.name} teaches. They could swap.`
          : `${teacher.name} teaches ${skill}.`;
      }
      const other = TEACHERS.find((one) => one.teaches === RELATED[skill]);
      return `Nobody teaches ${skill} yet, and Peerloom says so. ${other?.name} teaches ${other?.teaches}, which is related.`;
    })
    .join(" ");
}

/** A column is narrow. The full name is in the row label and in the explanation. */
const brief = (skill: string) => (skill === "Data visualisation" ? "Data vis." : skill);

export function Loom() {
  const [chosen, setChosen] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const shown = LEARNERS.find((one) => one.name === (hovered ?? chosen));
  return (
    <figure className="loom" data-chosen={shown ? "" : undefined}>
      <div className="loom-cloth">
        <div className="warps" aria-hidden="true">
          {TEACHERS.map((teacher) => (
            <div
              key={teacher.name}
              className="warp"
              data-lit={shown && crossing(shown, teacher) ? "" : undefined}
            >
              <span>
                <b>{teacher.name}</b>
                {brief(teacher.teaches)}
              </span>
            </div>
          ))}
        </div>
        {LEARNERS.map((learner, row) => (
          <button
            key={learner.name}
            type="button"
            className="weft"
            aria-pressed={chosen === learner.name}
            data-lit={shown === learner ? "" : undefined}
            onClick={() => setChosen(chosen === learner.name ? undefined : learner.name)}
            onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(learner.name)}
            onPointerLeave={() => setHovered(undefined)}
          >
            <span className="weft-label">
              <b>{learner.name}</b> <span className="unseen">wants</span>
              <span>{learner.wants.join(", ")}</span>
            </span>
            <span className="band" aria-hidden="true">
              {TEACHERS.map((teacher, column) => {
                const kind = crossing(learner, teacher);
                return (
                  <i
                    key={teacher.name}
                    className={kind ?? ((row + column) % 2 ? "under" : "over")}
                    data-lit={shown && crossing(shown, teacher) ? "" : undefined}
                  >
                    {kind === "meets" && brief(teacher.teaches)}
                    {kind === "related" && "Related"}
                  </i>
                );
              })}
            </span>
          </button>
        ))}
      </div>
      <figcaption aria-live="polite">
        {shown
          ? explain(shown)
          : "Down is what people teach. Across is what people want. Where they cross, someone can help. Choose a person to see why."}
      </figcaption>
    </figure>
  );
}
