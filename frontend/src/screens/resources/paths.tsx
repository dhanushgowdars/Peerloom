// The two paths for two people who both begin. Each step is one lesson and one thing to do.
import { useMe } from "../../app/session";
import { setQuery } from "../../app/routes";
import { useLinks, useSpaces } from "../../app/space";
import type { LearningPath } from "../../contracts";
import { useData } from "../../lib/data";
import { firstName, LEVELS } from "../../lib/names";
import type { Suggestion } from "../../types";
import { Buttons, LinkButton, Panel, Portrait, Segmented } from "../../ui";
import { useFinding } from "./facts";
import { Facts, Marks, Outside } from "./lesson";

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

export function Paths({ items, chosen }: { items: LearningPath[]; chosen: string | null }) {
  const path = items.find((one) => one.path === chosen) ?? items[0];
  if (!path) return null;
  return (
    <section className="resources-paths" aria-label="Paths for two">
      {items.length > 1 && (
        <Segmented
          label="Which path"
          value={path.path}
          onChange={(value) => setQuery({ path: value })}
          options={items.map((one) => ({ value: one.path, label: one.skill.name }))}
        />
      )}
      <Path key={path.path} path={path} />
    </section>
  );
}

export function Path({ path }: { path: LearningPath }) {
  const { user } = useMe();
  const { space } = useSpaces();
  const links = useLinks();
  const finding = useFinding(path.skill);
  const inside = space && !space.isPair ? space : null;
  // Someone who could do it with me. Nobody is an answer too, so a refusal shows nothing.
  const fits = useData<{ items: Suggestion[] }>(
    inside && `${inside.api}/suggestions?relationship=together&skill_id=${path.skill.id}&limit=5`,
  );
  const partner = fits.data?.items.find((one) => one.relationship === "together")?.person;
  const done = path.steps.filter((step) => step.resource.finished).length;
  const { length } = path.steps;
  return (
    <>
      <Panel tone="cobalt" label={path.title} className="resources-path">
        <div>
          <h2>{path.title.replace(/, together$/, "")}, for two</h2>
          <p>
            {NUMBERS[length] ?? length} steps that two people do together. Nobody has to know
            anything first.
            {done > 0 && ` You finished ${done} of the ${length} lessons.`}
          </p>
          <Buttons>
            <LinkButton look="butter" href={finding}>
              Find someone to learn this with
            </LinkButton>
            {partner && (
              <LinkButton
                look="clear"
                href={links.ask(partner.id, { skill: path.skill.id, kind: "together" })}
              >
                Agree a time with {firstName(partner.display_name)}
              </LinkButton>
            )}
          </Buttons>
        </div>
        <div className="resources-two">
          <Portrait of={user} size="fill" shape="bare" />
          {partner ? (
            <Portrait of={partner} size="fill" shape="bare" />
          ) : (
            <span className="resources-nobody" aria-hidden="true">
              ?
            </span>
          )}
        </div>
      </Panel>
      <ol className="resources-steps">
        {path.steps.map((step) => (
          <li key={step.position} className={step.resource.finished ? "is-finished" : undefined}>
            <span className="resources-number" aria-hidden="true">
              {step.position}
            </span>
            <div>
              <h3>{step.title}</h3>
              <p className="resources-do">{step.do_together}</p>
            </div>
            <div className="resources-with">
              <p>Read or watch first</p>
              <Outside of={step.resource} />
              <Facts of={step.resource} />
              <Marks of={step.resource} />
            </div>
          </li>
        ))}
      </ol>
      <p className="soft">
        The path goes from “{LEVELS[path.steps[0]?.resource.level_from ?? 0]}” to “
        {LEVELS[path.steps.at(-1)?.resource.level_to ?? 0]}”. There is no test. You two decide when
        a step is done.
      </p>
    </>
  );
}
