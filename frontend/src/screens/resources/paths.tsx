// The two paths for two people who both begin. Each step is one lesson and one thing to do.
import { useEffect, useId, useRef } from "react";
import { useMe } from "../../app/session";
import { setQuery, useRoute } from "../../app/routes";
import { useLinks, useSpaces } from "../../app/space";
import type { LearningPath } from "../../contracts";
import { useData } from "../../lib/data";
import { firstName, LEVELS } from "../../lib/names";
import type { Suggestion } from "../../types";
import { Badge, Buttons, Icon, LinkButton, Panel, Portrait, Segmented } from "../../ui";
import { useFinding } from "./facts";
import { Facts, Marks, Outside } from "./lesson";

export function Paths({ items, chosen }: { items: LearningPath[]; chosen: string | null }) {
  const path = items.find((one) => one.path === chosen) ?? items[0];
  // A link to a path leads to it, and not to the top of the page.
  const { query } = useRoute();
  const part = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!query.has("path")) return;
    part.current?.closest("section")?.scrollIntoView();
    part.current?.focus({ preventScroll: true });
  }, []);
  if (!path) return null;
  return (
    <div className="resources-paths" ref={part} tabIndex={-1}>
      {items.length > 1 && (
        <Segmented
          label="Which path"
          value={path.path}
          onChange={(value) => setQuery({ path: value })}
          options={items.map((one) => ({ value: one.path, label: one.skill.name }))}
        />
      )}
      <Path key={path.path} path={path} />
    </div>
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
  const next = path.steps.find((step) => !step.resource.finished);
  const bar = useId();
  return (
    <>
      <Panel tone="sky" label={path.title} className="resources-path">
        <div>
          <h3>{path.title.replace(/, together$/, "")}, for two</h3>
          <p>{length} steps that two people do together. Nobody has to know anything first.</p>
          <div className="resources-done">
            <b id={bar}>
              {done} of {length} steps finished
            </b>
            <progress aria-labelledby={bar} max={length} value={done} />
          </div>
          <Buttons>
            <LinkButton look="main" href={finding}>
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
        {path.steps.map((step) => {
          const { finished } = step.resource;
          return (
            <li
              key={step.position}
              className={finished ? "is-finished" : step === next ? "is-next" : undefined}
              aria-current={step === next ? "step" : undefined}
            >
              <span className="resources-number" aria-hidden="true">
                {finished ? <Icon name="check" size={26} /> : step.position}
              </span>
              <div>
                <p className="resources-where">
                  Step {step.position}
                  {finished && <Badge tone="mint">Finished</Badge>}
                  {step === next && (
                    <Badge tone="butter">{done ? "Your next step" : "Begin here"}</Badge>
                  )}
                </p>
                <h4>{step.title}</h4>
                <p>{step.do_together}</p>
              </div>
              <div className="resources-with">
                <p>Read or watch first</p>
                <Outside of={step.resource} />
                <Facts of={step.resource} short />
                <Marks of={step.resource} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="soft">
        The path goes from “{LEVELS[path.steps[0]?.resource.level_from ?? 0]}” to “
        {LEVELS[path.steps.at(-1)?.resource.level_to ?? 0]}”. There is no test. You two decide when
        a step is done.
      </p>
    </>
  );
}
