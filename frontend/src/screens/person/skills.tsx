import type { ReactNode } from "react";
import type { SkillRef } from "../../types";
import { LevelMeter, Rows, SkillTag } from "../../ui";

export type Shown = {
  skill: SkillRef;
  direction: "teach" | "learn";
  level: number;
  target_level: number | null;
};

/** What someone teaches and wants to learn, with what can be done about each. */
export function Skills<T extends Shown>(props: {
  skills: T[];
  act?: (one: T) => ReactNode;
  mine?: boolean;
}) {
  const part = (way: "teach" | "learn", title: string, none: string) => {
    const some = props.skills.filter((one) => one.direction === way);
    return (
      <section>
        <h2>{title}</h2>
        {some.length ? (
          <Rows>
            {some.map((one) => (
              <li key={one.skill.id} className="person-skill">
                <SkillTag way={way === "teach" ? (props.mine ? "teach" : "learn") : props.mine ? "learn" : "teach"}>
                  {one.skill.name}
                </SkillTag>
                <LevelMeter level={one.level} target={one.target_level} />
                {props.act && <div>{props.act(one)}</div>}
              </li>
            ))}
          </Rows>
        ) : (
          <p className="soft">{none}</p>
        )}
      </section>
    );
  };
  return (
    <div className="person-skills">
      {part("teach", props.mine ? "You teach" : "Teaches", "Nothing listed.")}
      {part("learn", props.mine ? "You want to learn" : "Wants to learn", "Nothing listed.")}
      <p className="soft">Levels are what people say about themselves.</p>
    </div>
  );
}
