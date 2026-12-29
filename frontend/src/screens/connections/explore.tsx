// Two questions to the graph: how someone is reached, and what one more skill would change.
import { useState } from "react";
import type { Place } from "../../app/space";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { count, LEVELS } from "../../lib/names";
import type { Member, Path, Ref, SkillRef, WhatIf } from "../../types";
import {
  Button,
  Combobox,
  Crowd,
  type Option,
  Refused,
  Section,
  Segmented,
  Show,
} from "../../ui";
import { Trace } from "../person/trace";

export function Explore({ space }: { space: Place }) {
  const people = useAll<Member>(`${space.api}/members`);
  const skills = useAll<SkillRef>(`${space.api}/skills`);
  return (
    <div className="connections-explore">
      <Chain space={space} people={people.data} skills={skills.data} />
      <Preview space={space} skills={skills.data} />
    </div>
  );
}

function Chain(props: { space: Place; people?: Member[]; skills?: SkillRef[] }) {
  const { space, people, skills } = props;
  const [to, setTo] = useState<Option | null>(null);
  const path = useData<Path>(to ? `${space.api}/graph/path?to=${to.value}` : null);
  const options = people &&
    skills && [
      ...people
        .filter((one) => one.id !== space.my_membership_id)
        .map((one) => ({ value: one.id, label: one.display_name, group: "People" })),
      ...skills.map((one) => ({ value: one.id, label: one.name, group: "Skills" })),
    ];
  return (
    <Section title="How am I connected to…">
      <Combobox
        label="Person or skill"
        placeholder="Choose someone, or a skill"
        options={options}
        value={to}
        onChange={setTo}
      />
      <div role="status" className="connections-answer">
        {to && (
          <Show of={path} small>
            {(found) =>
              found.connected && found.nodes.length > 1 ? (
                <Trace path={found} />
              ) : (
                <p>There is no chain of skills between you and {to.label} yet.</p>
              )
            }
          </Show>
        )}
      </div>
    </Section>
  );
}

const REACH = [1, 2, 3].map((level) => ({ value: String(level), label: LEVELS[level]! }));

function Preview({ space, skills }: { space: Place; skills?: SkillRef[] }) {
  const [skill, setSkill] = useState<Option | null>(null);
  const [level, setLevel] = useState("2");
  const [result, setResult] = useState<WhatIf | null>(null);
  const { busy, error, run, clear } = useAction();
  const change = (set: () => void) => {
    set();
    setResult(null);
    clear();
  };
  const show = () =>
    run(async () => {
      setResult(
        await post<WhatIf>(`${space.api}/graph/what-if`, {
          skill_id: skill?.value,
          level: Number(level),
        }),
      );
    });
  const who = (people: Ref[], one: string, many: string, none: string) => (
    <li>
      {people.length > 0 && <Crowd people={people} max={5} />}
      <span>{people.length ? count(people.length, one, many) : none}</span>
    </li>
  );
  return (
    <Section title="What if I learned…">
      <Combobox
        label="Skill"
        placeholder="Choose a skill"
        options={skills?.map((one) => ({ value: one.id, label: one.name }))}
        value={skill}
        onChange={(next) => change(() => setSkill(next))}
      />
      <div className="connections-level">
        <span className="ui-label" aria-hidden="true">
          Up to
        </span>
        <Segmented
          label="Up to this level"
          value={level}
          options={REACH}
          onChange={(next) => change(() => setLevel(next))}
        />
      </div>
      <Button look="ink" busy={busy} disabled={!skill} onClick={() => void show()}>
        Show what would change
      </Button>
      <p className="soft">Only a preview. Nothing is saved.</p>
      <Refused error={error} />
      <div role="status" className="connections-answer">
        {result && (
          <ul className="connections-changes">
            {who(
              result.can_help,
              "person you could help",
              "people you could help",
              "Nobody new that you could help",
            )}
            {who(result.new_swaps, "new swap", "new swaps", "No new swaps")}
            {result.ended_swaps.length > 0 &&
              who(
                result.ended_swaps,
                "swap would no longer fit",
                "swaps would no longer fit",
                "",
              )}
          </ul>
        )}
      </div>
    </Section>
  );
}
